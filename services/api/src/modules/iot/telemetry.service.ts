import { Logger } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PrismaClient } from '@prisma/client';
import { SAFE_LOCK_SPEED_KMH } from '../../common/enums';
import { EV, IotConnectivityEvent, IotDeviceEvent, IotReportedEvent, IotTelemetryEvent } from '../../common/events';
import { distanceM } from '../../common/util';
import type { BaseIotGateway } from './base-iot-gateway';
import type { Clock } from './clock';
import type { PositionInput, RentalLookup } from './geofence/geofence.service';
import type { ZoneSpeedMonitor } from './geofence/zone-speed-monitor';
import { DEFAULT_QUEUE_LAG_MS, DEFAULT_RECONNECT_GAP_MS, MAX_CLOCK_SKEW_MS } from './live-state.store';
import { isConsoleEventType, isWeakFix, parseConsoleEvent, parseDeviceEvent, parseTelemetry } from './mqtt-contract';
import type { InboundHandler, ReportedMeta, ReportedState } from './shadow-transport';
import { isStockThingName, type StockTrackerHeartbeat } from './stock-tracker-heartbeat';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Moto parada (< 3 km/h): no máximo um ponto de trajeto neste intervalo (o rastreador manda a cada 5 s). */
export const STILL_TRACK_INTERVAL_MS = 60_000;
/** Deslocamento que grava um ponto mesmo abaixo de 3 km/h (moto empurrada). */
export const STILL_TRACK_DISTANCE_M = 25;

interface SavedTrackPoint {
  rentalId: string;
  lat: number;
  lng: number;
  moving: boolean;
  at: number;
}
/** Intervalo mínimo entre dois logs `telemetry_unknown_thing` do mesmo thingName. */
const UNKNOWN_THING_LOG_INTERVAL_MS = 5 * 60_000;
/** Teto de thingNames lembrados para o limite do log (o mapa é podado ao chegar aqui). */
const UNKNOWN_THING_MAP_MAX = 1000;

export interface TelemetryOptions {
  trackRetentionDays: number;
  /** Lacuna entre mensagens do rastreador que conta como reconexão (`IOT_RECONNECT_GAP_MS`; padrão 15 s). */
  reconnectGapMs?: number;
  /** Atraso de telemetria (relativo à anterior) que indica fila offline = reconexão (`IOT_QUEUE_LAG_MS`; padrão 5 s). */
  queueLagMs?: number;
}

/**
 * Ingestão das mensagens dos rastreadores (MQTT local ou fila SQS `telemetria` no modo aws):
 * valida contra o contrato, emite `iot.telemetry`/`iot.device-event`/`iot.connectivity`, alimenta a rampa do bloqueio seguro,
 * os comandos aguardando `reported` e o motor de cercas, e grava o trajeto (`TrackPoint`) só durante aluguel (LGPD),
 * com `expiresAt = recordedAt + TRACK_RETENTION_DAYS`. Mensagens de uma mesma moto são processadas em ordem.
 * Logs sem coordenadas (dado pessoal durante o aluguel).
 */
export class TelemetryService implements InboundHandler {
  private readonly logger = new Logger('TelemetryService');
  private readonly vehicleIds = new Map<string, string | null>();
  private readonly chains = new Map<string, Promise<void>>();
  /** Último ponto de trajeto gravado por moto (só com aluguel aberto). Em memória: depois de um reinício grava um a mais. */
  private readonly lastTrack = new Map<string, SavedTrackPoint>();
  /** Última vez que `telemetry_unknown_thing` foi registrado por thingName (rastreador não cadastrado chama a cada ~5 s). */
  private readonly unknownLoggedAt = new Map<string, number>();

  constructor(
    private readonly gateway: BaseIotGateway,
    private readonly geofence: { onPosition(p: PositionInput): Promise<void> },
    private readonly rentals: RentalLookup,
    private readonly prisma: Pick<PrismaClient, 'vehicle' | 'trackPoint'>,
    private readonly events: EventEmitter2,
    private readonly clock: Clock,
    private readonly opts: TelemetryOptions,
    /** Alerta `zone_speed_exceeded` de rastreador só relé (spec GT06 §10). */
    private readonly zoneSpeed?: Pick<ZoneSpeedMonitor, 'onSample'>,
    /** Último sinal do rastreador em estoque (`gt06-<IMEI>`, sem moto): só grava `Tracker.lastSeenAt`. */
    private readonly stockHeartbeat?: Pick<StockTrackerHeartbeat, 'touch'>,
  ) {}

  /**
   * Rastreador do estoque (thingName `gt06-…` sem moto): registra só o último sinal, sem nenhum outro efeito (estado ao vivo,
   * trava, cerca, trajeto). Devolve true se o thingName é de estoque (a mensagem deve parar aqui). Falha nunca derruba a mensagem.
   */
  private async stockSignal(thingName: string): Promise<boolean> {
    if (!isStockThingName(thingName)) return false;
    await this.stockHeartbeat?.touch(thingName, this.clock.now()).catch(() => this.logger.error({ msg: 'stock_heartbeat_failed' }));
    return true;
  }

  /** Identificação do thing no log: o `gt06-<IMEI>` do estoque nunca sai (LGPD; só a marca `stockThing`). */
  private thingLog(thingName: string): { thingName: string } | { stockThing: true } {
    return isStockThingName(thingName) ? { stockThing: true } : { thingName };
  }

  /**
   * O ponto acrescenta algo ao trajeto? Andando, sempre; parada, só a primeira posição, uma por minuto ou um deslocamento real.
   * Só decide a gravação do trajeto: trava, cercas e mapa ao vivo recebem todas as posições.
   */
  private worthTracking(last: SavedTrackPoint | undefined, p: SavedTrackPoint): boolean {
    if (!last || last.rentalId !== p.rentalId || p.moving || last.moving) return true;
    return Math.abs(p.at - last.at) >= STILL_TRACK_INTERVAL_MS || distanceM(last, p) > STILL_TRACK_DISTANCE_M;
  }

  /** Serializa o processamento por moto (diff de cercas e rampa dependem da ordem). */
  private serial(thingName: string, fn: () => Promise<void>): Promise<void> {
    const prev = this.chains.get(thingName) ?? Promise.resolve();
    const next = prev.then(fn).catch((err) => this.logger.error({ msg: 'iot_inbound_failed', ...this.thingLog(thingName), error: (err as Error).message }));
    this.chains.set(thingName, next);
    void next.then(() => {
      if (this.chains.get(thingName) === next) this.chains.delete(thingName);
    });
    return next;
  }

  private async vehicleIdOf(thingName: string): Promise<string | null> {
    if (this.vehicleIds.has(thingName)) return this.vehicleIds.get(thingName)!;
    const v = await this.prisma.vehicle.findUnique({ where: { thingName }, select: { id: true } });
    const id = v?.id ?? null;
    // Desconhecido não fica em cache para sempre: uma moto cadastrada depois passa a ser reconhecida.
    if (id) this.vehicleIds.set(thingName, id);
    return id;
  }

  /**
   * Toda mensagem do rastreador (telemetria, evento, reported via MQTT, presença `connected`; no polling, a metadata do shadow)
   * passa por aqui. Lacuna maior que o limite desde a anterior = reconexão, com ou sem evento de presença: no modo aws não há
   * presença na API e uma queda menor que a vigia (180 s) não seria percebida, então a graça pós-reconexão não abriria.
   */
  private heard(thingName: string, at: number): boolean {
    const gap = this.gateway.live.noteHeard(thingName, at, this.opts.reconnectGapMs ?? DEFAULT_RECONNECT_GAP_MS);
    if (gap === null) return false;
    this.logger.log({ msg: 'iot_reconnect_gap', thingName, gapMs: gap });
    return true;
  }

  /** Telemetria que saiu da fila offline (atraso relativo à anterior, independente da cadência e do relógio do rastreador). */
  private drained(thingName: string, arrival: number, deviceTs: number): boolean {
    const lag = this.gateway.live.noteTelemetry(thingName, arrival, deviceTs, this.opts.queueLagMs ?? DEFAULT_QUEUE_LAG_MS);
    if (lag === null) return false;
    this.logger.log({ msg: 'iot_reconnect_queue_lag', thingName, lagMs: lag });
    return true;
  }

  /** Reconexão: a velocidade e a ordem recomeçam no estado ao vivo e a sequência parada da trava só-relé também. */
  private async reconnect(thingName: string, opts?: { keepDisplayOrder?: boolean }): Promise<void> {
    if (opts) await this.gateway.live.markReconnected(thingName, opts);
    else await this.gateway.live.markReconnected(thingName);
    await this.gateway.onReconnected(thingName).catch((err: Error) => this.logger.error({ msg: 'relay_lock_reconnect_failed', thingName, error: err.message }));
  }

  /** A mensagem é sempre descartada; só o log é limitado a 1 por thingName a cada 5 min. */
  private logUnknownThing(thingName: string): void {
    const now = this.clock.now();
    const last = this.unknownLoggedAt.get(thingName);
    if (last !== undefined && now - last < UNKNOWN_THING_LOG_INTERVAL_MS) return;
    if (this.unknownLoggedAt.size >= UNKNOWN_THING_MAP_MAX) {
      // Poda: vencidas primeiro; se ainda estourar, as mais antigas (o Map guarda na ordem de inserção = ordem do tempo).
      for (const [k, at] of this.unknownLoggedAt) if (now - at >= UNKNOWN_THING_LOG_INTERVAL_MS) this.unknownLoggedAt.delete(k);
      for (const k of this.unknownLoggedAt.keys()) {
        if (this.unknownLoggedAt.size < UNKNOWN_THING_MAP_MAX) break;
        this.unknownLoggedAt.delete(k);
      }
    }
    this.unknownLoggedAt.delete(thingName);
    this.unknownLoggedAt.set(thingName, now);
    this.logger.warn({ msg: 'telemetry_unknown_thing', thingName });
  }

  private nowIso(): string {
    return new Date(this.clock.now()).toISOString();
  }

  telemetry(thingName: string, raw: unknown): Promise<void> {
    return this.serial(thingName, async () => {
      const msg = parseTelemetry(raw);
      if (!msg) {
        this.logger.warn({ msg: 'telemetry_invalid', ...this.thingLog(thingName) });
        return;
      }
      const vehicleId = await this.vehicleIdOf(thingName);
      if (!vehicleId) {
        if (!(await this.stockSignal(thingName))) this.logUnknownThing(thingName);
        return;
      }
      const now = this.clock.now();
      const deviceTs = Date.parse(msg.timestamp);
      // Relógio do rastreador mais que MAX_CLOCK_SKEW_MS fora do servidor → o trajeto usa a hora do servidor.
      const recordedAt = new Date(Math.abs(deviceTs - now) > MAX_CLOCK_SKEW_MS ? now : deviceTs);
      const ts = recordedAt.toISOString();

      const wasOnline = this.gateway.live.isOnline(thingName);
      // Reconexão percebida pela própria mensagem (sem evento de presença): estava offline, ficou calada além do limite ou a
      // amostra saiu da fila offline (atraso). Nos dois últimos casos a própria amostra cai na graça.
      const gap = this.heard(thingName, now);
      const drained = this.drained(thingName, now, deviceTs);
      if (!wasOnline || gap || drained) await this.reconnect(thingName, { keepDisplayOrder: wasOnline });
      const applied = await this.gateway.live.applyTelemetry(thingName, msg);
      if (!wasOnline) await this.connectivity(thingName, vehicleId, true);

      const ev: IotTelemetryEvent = {
        thingName,
        vehicleId,
        lat: msg.lat,
        lng: msg.lng,
        speedKmh: msg.velocidade_kmh,
        batteryPct: msg.bateria_pct,
        batteryKnown: msg.bateria_conhecida !== false,
        locked: msg.travada,
        ignition: msg.ignicao,
        signal: msg.sinal,
        ts,
        receivedAt: new Date(now).toISOString(),
      };
      // Fora de ordem (mais velha que a última recebida): fica só no trajeto, não volta a moto no mapa/frota.
      if (applied.newest) this.events.emit(EV.IOT_TELEMETRY, ev);
      // A rampa só vê amostra fresca, pós-reconexão e mais nova (telemetria velha da fila offline nunca trava).
      // Erro aqui (Redis fora do ar) não pode abortar o resto: trajeto e cercas (limites de zona) seguem. A rampa sem a amostra
      // nunca trava (falha segura).
      if (applied.speedAccepted) {
        await this.gateway.onSpeed(thingName, msg.velocidade_kmh).catch((err: Error) => this.logger.error({ msg: 'safe_lock_speed_failed', thingName, error: err.message }));
      }
      // Posição fraca (bancada 2026-11-04): satélites conhecidos < 5. Fica no mapa e no trajeto; não confirma parada nem muda cerca.
      const weak = isWeakFix(msg);
      // Rastreador só relé (spec GT06 §5): toda telemetria vai para a trava; só a aceita (fresca, em ordem, fora da graça) e não
      // fraca conta parada.
      await this.gateway
        .onTelemetrySample(thingName, { kmh: msg.velocidade_kmh, deviceTs, measuredAt: Math.min(deviceTs, now), accepted: applied.speedAccepted, weak })
        .catch((err: Error) => this.logger.error({ msg: 'relay_lock_sample_failed', thingName, error: err.message }));

      // LGPD (QA-09): trajeto só com aluguel e consentimento de localização vigente; revogado no meio do aluguel, a posição
      // da moto continua no estado da frota (segurança), mas nada mais é ligado ao cliente.
      const rentalId = await this.rentals.trackingRentalId(vehicleId);
      const point: SavedTrackPoint | undefined = rentalId
        ? { rentalId, lat: msg.lat, lng: msg.lng, moving: msg.velocidade_kmh >= SAFE_LOCK_SPEED_KMH, at: recordedAt.getTime() }
        : undefined;
      if (!point) this.lastTrack.delete(thingName);
      else if (this.worthTracking(this.lastTrack.get(thingName), point)) {
        await this.prisma.trackPoint.create({
          data: {
            rentalId,
            vehicleId,
            lat: msg.lat,
            lng: msg.lng,
            speedKmh: msg.velocidade_kmh,
            recordedAt,
            expiresAt: new Date(recordedAt.getTime() + this.opts.trackRetentionDays * DAY_MS),
          },
        });
        this.lastTrack.set(thingName, point);
      }
      // Posição fraca: o motor de cercas só pode baixar o limite (ENTER/permanência em zona reduzida); o resto mantém o último estado.
      await this.geofence.onPosition({ vehicleId, thingName, lat: msg.lat, lng: msg.lng, ts, ...(weak ? { weak } : {}) });
      if (this.zoneSpeed && applied.newest) {
        await this.zoneSpeed
          .onSample({ vehicleId, thingName, speedKmh: msg.velocidade_kmh, measuredAt: Math.min(deviceTs, now), locked: msg.travada })
          .catch((err: Error) => this.logger.error({ msg: 'zone_speed_check_failed', thingName, error: err.message }));
      }
    });
  }

  deviceEvent(thingName: string, raw: unknown): Promise<void> {
    return this.serial(thingName, async () => {
      // Console do rastreador: evento interno próprio, nunca alerta (nada do texto vai para o log).
      if (isConsoleEventType((raw as { tipo?: unknown } | null)?.tipo)) {
        const consoleEv = parseConsoleEvent(raw);
        if (!consoleEv) {
          this.logger.warn({ msg: 'console_event_invalid', ...this.thingLog(thingName) });
          return;
        }
        if (!(await this.vehicleIdOf(thingName))) {
          // Só a resposta do aparelho é sinal de vida (console_falha vem da ponte).
          if (consoleEv.kind === 'resposta') await this.stockSignal(thingName);
          return;
        }
        // I3: `console_falha` é produzido pela ponte (timeout/offline/erro), não pelo aparelho: não é sinal de vida.
        if (consoleEv.kind === 'resposta') {
          await this.gateway.live.load(thingName);
          if (this.heard(thingName, this.clock.now())) await this.reconnect(thingName);
        }
        this.logger.log({ msg: 'console_event', thingName, kind: consoleEv.kind });
        this.events.emit(EV.TRACKER_CONSOLE_EVENT, { thingName, ...consoleEv });
        return;
      }
      const msg = parseDeviceEvent(raw);
      if (!msg) {
        this.logger.warn({ msg: 'device_event_invalid', ...this.thingLog(thingName) });
        return;
      }
      const vehicleId = await this.vehicleIdOf(thingName);
      if (!vehicleId) return;
      await this.gateway.live.load(thingName);
      if (this.heard(thingName, this.clock.now())) await this.reconnect(thingName);
      const ev: IotDeviceEvent = { thingName, vehicleId, type: msg.tipo, ts: msg.timestamp };
      this.logger.log({ msg: 'device_event', thingName, type: msg.tipo });
      this.events.emit(EV.IOT_DEVICE_EVENT, ev);
    });
  }

  reported(thingName: string, reported: ReportedState, meta: ReportedMeta = {}): Promise<void> {
    return this.serial(thingName, async () => {
      // Lido pelo servidor (polling aws): não é sinal de vida — nunca muda a conectividade.
      if (meta.fromPoll) {
        // Mas a metadata diz quando o rastreador escreveu: campo novo depois de uma lacuna = ele reconectou (o shadow pode chegar
        // antes da telemetria). Limitada a agora.
        const written = Object.values(meta.timestamps ?? {}).filter((v): v is number => typeof v === 'number');
        if (written.length) {
          await this.gateway.live.load(thingName);
          if (this.heard(thingName, Math.min(Math.max(...written), this.clock.now()))) await this.reconnect(thingName);
        }
        await this.gateway.onReported(thingName, reported, meta);
        // Trava lida do shadow (com horário): o banco/painel acompanham; não é sinal de vida (sem lastSeenAt).
        if (typeof reported.travada === 'boolean' && meta.timestamps?.travada !== undefined) {
          const vehicleId = await this.vehicleIdOf(thingName);
          if (vehicleId) this.emitReported(thingName, vehicleId, reported, false, Math.min(meta.timestamps.travada, this.clock.now()));
        }
        return;
      }
      const vehicleId = await this.vehicleIdOf(thingName);
      if (!vehicleId && (await this.stockSignal(thingName))) return;
      const wasOnline = this.gateway.live.isOnline(thingName);
      const gap = this.heard(thingName, this.clock.now());
      if (!wasOnline || gap) await this.reconnect(thingName);
      await this.gateway.onReported(thingName, reported, meta);
      if (!wasOnline && vehicleId) await this.connectivity(thingName, vehicleId, true);
      // Status/heartbeat do rastreador (ponte GT06: bit de corte a cada 60 s e resposta ao comando): trava e último sinal no banco.
      if (vehicleId) this.emitReported(thingName, vehicleId, reported, true);
    });
  }

  private emitReported(thingName: string, vehicleId: string, reported: ReportedState, heard: boolean, at = this.clock.now()): void {
    const ev: IotReportedEvent = { thingName, vehicleId, ...(typeof reported.travada === 'boolean' ? { locked: reported.travada } : {}), heard, ts: new Date(at).toISOString() };
    this.events.emit(EV.IOT_REPORTED, ev);
  }

  presence(thingName: string, online: boolean, at?: number): Promise<void> {
    return this.serial(thingName, async () => {
      const vehicleId = await this.vehicleIdOf(thingName);
      // Rastreador do estoque: a conexão é só sinal de vida (nada de estado ao vivo nem log com o IMEI).
      if (!vehicleId && isStockThingName(thingName)) {
        if (online) await this.stockSignal(thingName);
        return;
      }
      const current = await this.gateway.live.load(thingName);
      // Fila sem ordem (SQS padrão): presença mais velha que a última notícia da moto é atrasada — um `disconnected` velho não
      // derruba uma moto que já mandou mensagens depois dele (revisão M2).
      if (at !== undefined && current && at < Date.parse(current.lastSeenAt)) {
        this.logger.log({ msg: 'presence_stale_ignored', thingName, online });
        return;
      }
      const wasOnline = this.gateway.live.isOnline(thingName);
      // Conexão nova: a velocidade de antes não vale (a moto pode ter sido levada); espera amostra fresca.
      if (online) {
        this.heard(thingName, this.clock.now());
        await this.reconnect(thingName);
      }
      if (online === wasOnline) {
        if (online) await this.gateway.live.setOnline(thingName, true);
        return;
      }
      if (!online) await this.gateway.live.setOnline(thingName, false);
      if (vehicleId) await this.connectivity(thingName, vehicleId, online);
      else if (online) await this.gateway.onConnectivity(thingName, true);
    });
  }

  /** Vigia de inatividade: sem notícia há mais que o limite → offline. */
  async sweepStale(): Promise<void> {
    for (const thingName of this.gateway.live.stale()) {
      await this.serial(thingName, async () => {
        // Várias instâncias: outra pode ter recebido mensagens desta moto há pouco (relê o Redis antes de marcar offline).
        await this.gateway.live.refresh(thingName);
        if (!this.gateway.live.stale().includes(thingName)) return;
        await this.gateway.live.setOnline(thingName, false);
        const vehicleId = await this.vehicleIdOf(thingName);
        if (vehicleId) await this.connectivity(thingName, vehicleId, false);
      });
    }
  }

  private async connectivity(thingName: string, vehicleId: string, online: boolean): Promise<void> {
    await this.gateway.onConnectivity(thingName, online);
    const ev: IotConnectivityEvent = { thingName, vehicleId, online, ts: this.nowIso() };
    this.logger.log({ msg: 'iot_connectivity', thingName, online });
    this.events.emit(EV.IOT_CONNECTIVITY, ev);
  }
}
