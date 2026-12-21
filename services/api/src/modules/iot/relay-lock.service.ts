import { randomUUID } from 'node:crypto';
import { SAFE_LOCK_SPEED_KMH } from '../../common/enums';
import type { CommandOutcome, CommandRequest } from '../../ports/iot-gateway.port';
import type { Clock, TimerHandle } from './clock';
import { MAX_CLOCK_SKEW_MS, SPEED_FRESH_MS } from './live-state.store';
import { MemoryRelayLockStore, outsideLock, type OrphanRelayLock, type RelayLockState, type RelayLockStore, type RelayPreRun, type RelayStillRun } from './relay-lock.store';
import type { OutcomeSink, ReportedTimestamps } from './safe-lock.service';
import type { DesiredState, ReportedState } from './shadow-transport';

/** Prazo para a moto parar (desde o início da espera). */
export const RELAY_STOP_TIMEOUT_MS = 120_000;
/** Prazo para o rastreador confirmar o corte (desde a gravação de `travada: true`). */
export const RELAY_CONFIRM_TIMEOUT_MS = 120_000;
/**
 * Prazo do unlock só relé (`reported.travada: false` posterior ao release). O normal é confirmar pela resposta do J16 ao comando
 * (~1 s, ponte); o prazo é o backstop e cobre o heartbeat de 60 s do J16 (bancada 2026-11-03: com 30 s o painel mostrava
 * "sem resposta" de um destravar que funcionou). Expirar só reporta `failed`/`timeout`: nada é gravado no shadow.
 */
export const RELAY_UNLOCK_TIMEOUT_MS = 90_000;
/**
 * Parada confirmada (spec GT06 §5.1, revista na bancada do J16 — docs/decisoes.md 2026-11-03): o firmware do J16 não manda
 * posição a menos de 10 s (TIMER mínimo), então a regra antiga (2 amostras em 10 s, no máximo 10 s entre elas) quase nunca
 * fechava com o atraso do GPS (1–3 s). Agora: 3 amostras paradas consecutivas cobrindo ≥ 20 s, no máximo 12 s entre duas
 * seguidas. O frescor da última (`SPEED_FRESH_MS`, 10 s) e a guarda da ponte (`CUT_FRESH_MS`, 7 s) não mudaram.
 */
export const RELAY_STILL_MIN_SAMPLES = 3;
export const RELAY_STILL_MIN_SPAN_MS = 20_000;
/** Maior intervalo (hora da medição) entre duas amostras paradas para contarem como consecutivas. */
export const RELAY_MAX_SAMPLE_GAP_MS = 12_000;
/**
 * Frescor da amostra que dispara o corte (hora do GPS → agora). Fica abaixo da guarda da ponte (`CUT_FRESH_MS`, 7 s), que mede
 * a mesma idade um instante depois: com a amostra entre 7 e 10 s a API gravava `travada: true`, a ponte recusava (`stale`) e
 * nada tentava de novo — a trava terminava `timeout` com a moto andando (bancada 2026-12-02: J16 + Traccar entregam a posição
 * 3–9 s depois da hora do GPS). Com amostra mais velha que isto, a trava espera a próxima (a sequência continua valendo).
 * Bancada 2026-12-21 (decisão do dono): o J16 entrega a posição já ~4,5 s atrás e o Traccar soma ~3 s — toda amostra chega com
 * 7–8 s e 6 s nunca cortava (`did_not_stop` com a moto parada). 10 s (= `SPEED_FRESH_MS`), com a ponte em 11 s.
 */
export const RELAY_CUT_FRESH_MS = 10_000;

/** Telemetria vista pelo `TelemetryService`: `accepted` = o `LiveStateStore` aceitou a velocidade (fresca, em ordem, fora da graça). */
export interface RelaySample {
  kmh: number;
  /** `timestamp` bruto do rastreador (ms). */
  deviceTs: number;
  /** Hora da medição limitada a agora (ms). */
  measuredAt: number;
  accepted: boolean;
  /** Posição fraca (`satelites` < `MIN_GPS_SATELLITES`): parada não conta (a sequência recomeça; só dificulta o corte). */
  weak?: boolean;
}

/** Só a conectividade: o estado ao vivo da trava (`locked`) pode ser o padrão de uma moto ainda sem dados — nunca confirma. */
export interface RelayLockVehicleState {
  online: boolean;
}

export interface RelayLockOptions {
  /** Velocidade fresca do `LiveStateStore` (`null` = desconhecida): última conferência antes de gravar o corte. */
  knownSpeed: (thingName: string) => number | null;
  /**
   * Trava confirmada pelo rastreador agora (`LiveStateStore.lockConfirmed`, depois da graça da reconexão; `null`/ausente =
   * desconhecida). Moto já travada termina `confirmed` sem gravar nada — nunca `travada: false` (Task 4 fix 2, A). Pode ser
   * assíncrona: o gateway relê o estado ao vivo do Redis antes (varreduras de outra instância — Task 4 fix 4, N4).
   */
  knownLocked?: (thingName: string) => boolean | null | Promise<boolean | null>;
  store?: RelayLockStore;
  stopTimeoutMs?: number;
  confirmTimeoutMs?: number;
  /** Estado relido (Redis) pela varredura: começa a espera de uma trava `waiting_online` cuja reconexão outra instância viu. */
  probe?: (thingName: string) => Promise<RelayLockVehicleState | null>;
  /** N1: a moto tem aluguel aberto ou reserva em uso agora? (só para travas com `freeVehicleId`; erro = não corta nesta vez). */
  vehicleInUse?: (vehicleId: string) => Promise<boolean>;
  onLocalActivity?: (thingName: string) => void;
  onError?: (entry: Record<string, unknown>) => void;
}

/** Parada de verdade: número finito, não negativo e < 3 km/h. NaN/negativo = velocidade desconhecida = em movimento. */
function isStill(kmh: number): boolean {
  return Number.isFinite(kmh) && kmh >= 0 && kmh < SAFE_LOCK_SPEED_KMH;
}

/**
 * Uma amostra na sequência parada (`seq` é mutado). As MESMAS regras valem para a sequência da trava e para a pré-sequência
 * mantida sem trava (é dela que a trava semeia): em movimento/velocidade desconhecida zera (e avança a ordem se o relógio é
 * confiável); parada mais velha ou repetida é ignorada; parada rejeitada, de relógio no futuro ou de posição fraca zera;
 * intervalo > `RELAY_MAX_SAMPLE_GAP_MS` recomeça. `counted` = a amostra entrou na sequência (vale tentar o corte).
 */
function advanceStillRun(seq: RelayPreRun, s: RelaySample, now: number): 'ignored' | 'reset' | 'counted' {
  // Relógio do rastreador no futuro além da tolerância não é confiável: não fixa a ordem (senão as amostras reais seguintes seriam "velhas").
  const trustedTs = s.deviceTs <= now + MAX_CLOCK_SKEW_MS;
  if (!isStill(s.kmh)) {
    // Em movimento ou velocidade desconhecida (NaN/negativa) — inclusive fora de ordem: a sequência parada recomeça.
    seq.run = undefined;
    if (trustedTs && (seq.newestDeviceTs === undefined || s.deviceTs > seq.newestDeviceTs)) seq.newestDeviceTs = s.deviceTs;
    return 'reset';
  }
  if (seq.newestDeviceTs !== undefined && s.deviceTs <= seq.newestDeviceTs) return 'ignored'; // parada mais velha ou repetida
  if (trustedTs) seq.newestDeviceTs = s.deviceTs;
  if (!s.accepted || !trustedTs || s.weak) {
    // Parada mas rejeitada (na graça, velha, relógio no futuro) ou de posição fraca = em movimento para a trava: a sequência recomeça.
    seq.run = undefined;
    return 'reset';
  }
  // Intervalo entre paradas maior que RELAY_MAX_SAMPLE_GAP_MS: não são "consecutivas" (trackers mais lentos falham seguro: did_not_stop).
  if (seq.run && s.measuredAt - seq.run.lastAt > RELAY_MAX_SAMPLE_GAP_MS) seq.run = undefined;
  seq.run = seq.run ? { firstAt: seq.run.firstAt, lastAt: s.measuredAt, count: seq.run.count + 1 } : { firstAt: s.measuredAt, lastAt: s.measuredAt, count: 1 };
  return 'counted';
}

/** Parada confirmada (spec §5.1): ≥ 3 amostras paradas consecutivas, ≥ 20 s entre a primeira e a última, a última fresca. */
export function stillConfirmed(run: RelayStillRun | undefined, now: number): boolean {
  if (!run || run.count < RELAY_STILL_MIN_SAMPLES) return false;
  if (run.lastAt - run.firstAt < RELAY_STILL_MIN_SPAN_MS) return false;
  return now - run.lastAt <= SPEED_FRESH_MS;
}

/**
 * Bloqueio de rastreador só relé (spec GT06 §5): não existe rampa. Enquanto a moto não estiver parada de forma confirmada, o
 * comando fica `in_progress` e nada é enviado; confirmada a parada, grava `desired.travada = true` uma única vez (a ponte manda
 * `engineStop`) e espera `reported.travada = true`. 120 s sem parar → `did_not_stop` sem corte; corte sem confirmação em 120 s →
 * `timeout` e o corte pendente apagado (`desired.travada = null`; nunca `false`). Offline → `pending`; ao reconectar, recomeça (amostras novas, fora da graça).
 *
 * Trava rápida (pré-sequência): toda telemetria de toda moto também avança uma pré-sequência parada no store (Redis
 * `iot:relay-lock:prerun:{thing}`, TTL 60 s), mesmo sem trava, com as mesmas regras (`advanceStillRun`). Movimento (amostra ou
 * reported), amostra rejeitada/fraca zeram a sequência; reconexão e queda/volta apagam tudo (sequência e ordem). Ao começar a
 * espera (`begin`, inclusive no `resume` da reconexão) a trava só SEMEIA `run`/`newestDeviceTs` dela — nunca corta no pedido (a
 * última amostra da semente pode ter até 10 s). O corte continua saindo só em `onSample`, na chegada de uma amostra parada
 * fresca: moto parada há ≥ 20 s corta na próxima posição, em até ~10 s, em vez de esperar mais 20–30 s de amostras novas.
 * Erro no store da pré-sequência = não semeia (marca a moto nesta instância e tenta apagar a pré-sequência); nunca derruba a trava.
 * Vale para todas as motos (não só `relay_only`): o tipo do rastreador não está no caminho da telemetria sem uma consulta a
 * mais, e a pré-sequência só é lida por uma trava só relé — nas outras ela custa 1 escrita a mais por amostra.
 *
 * Invariante (testes fixos e de propriedade): `travada: true` só é gravado com a sequência parada confirmada e a velocidade
 * fresca conhecida < 3 km/h no instante da gravação — semeada ou não, a sequência passa pelo mesmo `stillConfirmed` e pela
 * mesma conferência da velocidade ao vivo em `tryCut`.
 */
export class RelayLockService {
  private readonly store: RelayLockStore;
  private readonly local = new Set<string>();
  private readonly timers = new Map<string, TimerHandle>();
  /** Pré-sequência cuja escrita falhou nesta instância: o store pode não ter visto um reset — não semeia dela até regravar. */
  private readonly preRunTainted = new Set<string>();

  constructor(
    private readonly clock: Clock,
    private readonly transport: { updateDesired(thingName: string, desired: DesiredState): Promise<void> },
    private readonly sink: OutcomeSink,
    private readonly opts: RelayLockOptions,
  ) {
    this.store = opts.store ?? new MemoryRelayLockStore();
  }

  /** Trava conhecida por esta instância (síncrono; o gateway liga o polling do shadow no modo aws). */
  isActive(thingName: string): boolean {
    return this.local.has(thingName);
  }

  private async exists(thingName: string): Promise<boolean> {
    return this.local.has(thingName) || (await this.store.get(thingName)) !== null;
  }

  async start(req: CommandRequest, state: RelayLockVehicleState): Promise<CommandOutcome> {
    return this.store.withLock(req.thingName, async () => {
      let existing = await this.store.get(req.thingName);
      if (existing && existing.deadlineAt !== undefined && existing.deadlineAt <= this.clock.now()) {
        // Trava vencida que ninguém encerrou ainda (timer perdido, ou `travada: null` do prazo que falhou ao publicar): nunca
        // entra nela. Encerra/retenta o `travada: null` agora; se ainda não saiu, o comando novo falha (conservador — jamais
        // `travada: true` a partir de uma trava vencida) e a varredura continua tentando.
        await this.onDeadline(existing);
        existing = await this.store.get(req.thingName);
        if (existing) return { commandId: req.commandId, status: 'failed', reason: 'timeout' };
      }
      if (existing) {
        existing.commandIds.push(req.commandId);
        // Um lock comum na mesma trava (ex.: equipe) vale para todos: o corte não depende mais de a moto estar livre.
        if (!req.freeVehicleId) delete existing.freeVehicleId;
        await this.save(existing);
        return existing.phase === 'waiting_online'
          ? { commandId: req.commandId, status: 'pending', reason: 'offline' }
          : { commandId: req.commandId, status: 'in_progress' };
      }
      const lock: RelayLockState = { id: randomUUID(), thingName: req.thingName, commandIds: [req.commandId], phase: 'waiting_online' };
      if (req.freeVehicleId) lock.freeVehicleId = req.freeVehicleId;
      if (!state.online) {
        await this.save(lock);
        return { commandId: req.commandId, status: 'pending', reason: 'offline' };
      }
      await this.begin(lock);
      return { commandId: req.commandId, status: 'in_progress' };
    });
  }

  /** Fase da trava em curso desta moto (estado compartilhado), ou `null` sem trava. */
  async activePhase(thingName: string): Promise<RelayLockState['phase'] | null> {
    return (await this.store.get(thingName))?.phase ?? null;
  }

  /**
   * Toda telemetria da moto (aceita ou não). Sempre avança a pré-sequência (com ou sem trava, sob o lock da moto: o `begin` lê
   * um estado coerente); a sequência da própria trava só na fase `waiting_stop`.
   */
  async onSample(thingName: string, s: RelaySample): Promise<void> {
    if (!Number.isFinite(s.deviceTs) || !Number.isFinite(s.measuredAt)) return;
    await this.store.withLock(thingName, async () => {
      await this.advancePreRun(thingName, s);
      const lock = await this.store.get(thingName);
      if (!lock || lock.phase !== 'waiting_stop') return;
      const now = this.clock.now();
      if (lock.deadlineAt !== undefined && lock.deadlineAt <= now) {
        // Prazo vencido e o timer/varredura ainda não rodou: nunca corta depois do prazo.
        await this.onDeadline(lock);
        return;
      }
      const step = advanceStillRun(lock, s, now);
      if (step === 'ignored') return;
      await this.save(lock);
      if (step === 'counted') await this.tryCut(lock);
    });
  }

  /** `reported` (velocidade já filtrada pelo gateway): ≥ 3 km/h zera a sequência e a pré-sequência; `travada: true` confirma. */
  async onReported(thingName: string, reported: ReportedState, at: ReportedTimestamps = {}): Promise<void> {
    if (reported.velocidade_kmh !== undefined && !isStill(reported.velocidade_kmh)) await this.resetPreRun(thingName, { keepOrder: true });
    if (!(await this.exists(thingName))) return;
    await this.store.withLock(thingName, async () => {
      const lock = await this.store.get(thingName);
      if (!lock || lock.phase === 'waiting_online') return;
      if (reported.travada === true) {
        // Só a trava confirmada pelo estado ao vivo (depois da graça) confirma — o reported do tick da reconexão vem da memória da
        // ponte e pode estar velho (fix 4, N1). Com o corte enviado, o reported também precisa ser posterior a ele (fix 5): uma
        // moto que caiu e reiniciou com o relé aberto não confirma pelo reported velho; o prazo reconfere e solta com `timeout`.
        const since = Math.floor((lock.cutAt ?? 0) / 1000) * 1000;
        const afterCut = lock.phase !== 'cutting' || (at.travada ?? this.clock.now()) >= since;
        const confirmed = afterCut && (await this.isKnownLocked(thingName));
        if (confirmed) {
          await this.finish(lock, { status: 'confirmed' });
          return;
        }
      }
      if (lock.phase === 'waiting_stop' && reported.velocidade_kmh !== undefined && !isStill(reported.velocidade_kmh) && lock.run) {
        lock.run = undefined;
        await this.save(lock);
      }
    });
  }

  /** Reconexão percebida (presença, lacuna, atraso de fila, volta de offline): a sequência parada, a pré-sequência e a ordem recomeçam. */
  async onReconnected(thingName: string): Promise<void> {
    await this.resetPreRun(thingName);
    if (!(await this.exists(thingName))) return;
    await this.store.withLock(thingName, async () => {
      const lock = await this.store.get(thingName);
      if (!lock || (lock.run === undefined && lock.newestDeviceTs === undefined)) return;
      lock.run = undefined;
      lock.newestDeviceTs = undefined;
      await this.save(lock);
    });
  }

  async onConnectivity(thingName: string, online: boolean, state: RelayLockVehicleState): Promise<void> {
    // Queda ou volta percebida aqui: a pré-sequência recomeça (a volta já chega depois de `onReconnected` pelo `TelemetryService`;
    // zerar de novo deixa a regra "ao reconectar, só amostras novas" independente dessa ordem). O `resume` pela varredura
    // (outra instância viu a volta e as amostras pós-graça) ainda semeia.
    await this.resetPreRun(thingName);
    if (!(await this.exists(thingName))) return;
    await this.store.withLock(thingName, async () => {
      const lock = await this.store.get(thingName);
      if (!lock) return;
      if (!online) {
        if (lock.deadlineAt !== undefined && lock.deadlineAt <= this.clock.now()) {
          // Prazo já vencido (timer perdido): não ganha janela nova por ter caído.
          await this.onDeadline(lock);
          return;
        }
        if (lock.phase === 'waiting_stop') {
          // Moto caiu esperando parar: volta a esperar a reconexão (sem prazo; janela de 120 s nova ao voltar), como no start offline.
          lock.phase = 'waiting_online';
          lock.run = undefined;
          lock.newestDeviceTs = undefined;
          lock.startedAt = undefined;
          lock.deadlineAt = undefined;
          this.cancelTimer(thingName);
          await this.save(lock);
          this.emit(lock.commandIds, { status: 'pending', reason: 'offline' });
        }
        return;
      }
      if (lock.phase !== 'waiting_online' || !state.online) return;
      await this.resume(lock);
    });
  }

  /** Destravar/comando conflitante: encerra a trava; os locks em curso terminam `failed`/`superseded`. Nada é publicado aqui. */
  async cancel(thingName: string): Promise<void> {
    await this.store.withLock(thingName, async () => {
      const lock = await this.store.get(thingName);
      if (lock) await this.finish(lock, { status: 'failed', reason: 'superseded' });
    });
  }

  /** Varredura (a cada ~1 s, todas as instâncias): prazos vencidos, esperas `waiting_online` reconectadas em outra instância, órfãs. */
  async sweep(): Promise<void> {
    const { active, orphans } = await this.store.scan();
    const set = new Set(active);
    const guard = async (thingName: string, fn: () => Promise<void>) => {
      try {
        await fn();
      } catch (err) {
        this.opts.onError?.({ msg: 'relay_lock_sweep_failed', thingName, error: (err as Error).message });
      }
    };
    for (const thingName of [...this.local]) {
      if (set.has(thingName)) continue;
      // Releitura sob o lock da moto: uma trava criada/atualizada depois do scan não se esquece.
      await guard(thingName, () =>
        this.store.withLock(thingName, async () => {
          if ((await this.store.get(thingName)) === null) this.forget(thingName);
        }),
      );
    }
    for (const thingName of active) {
      await guard(thingName, async () => {
        if (!this.local.has(thingName)) {
          this.local.add(thingName);
          this.opts.onLocalActivity?.(thingName);
        }
        await this.tick(thingName, true);
      });
    }
    for (const orphan of orphans) await guard(orphan.thingName, () => this.recoverOrphan(orphan));
  }

  private async tick(thingName: string, fromSweep = false): Promise<void> {
    await this.store.withLock(thingName, async () => {
      const lock = await this.store.get(thingName);
      if (!lock) return;
      if (lock.deadlineAt !== undefined && lock.deadlineAt <= this.clock.now()) {
        await this.onDeadline(lock);
        return;
      }
      if (fromSweep && lock.phase === 'waiting_online' && this.opts.probe) {
        const state = await this.opts.probe(thingName);
        if (state?.online) await this.resume(lock);
      }
    });
  }

  /**
   * Começa a espera `waiting_stop` semeando a sequência da trava com a pré-sequência (sob o lock da moto, já tomado). Nunca corta
   * aqui: a última amostra da semente pode ter até 10 s (a moto pode ter arrancado sem telemetria nova, e a ponte recusa corte com
   * dado > 7 s). O corte sai só em `onSample`, na chegada de uma amostra parada fresca — com a semente, a próxima já pode fechar.
   */
  private async begin(lock: RelayLockState): Promise<void> {
    const now = this.clock.now();
    lock.phase = 'waiting_stop';
    lock.startedAt = now;
    lock.run = undefined;
    lock.newestDeviceTs = undefined;
    lock.deadlineAt = now + (this.opts.stopTimeoutMs ?? RELAY_STOP_TIMEOUT_MS);
    const pre = await this.readPreRun(lock.thingName);
    if (pre?.run) lock.run = { firstAt: pre.run.firstAt, lastAt: pre.run.lastAt, count: pre.run.count };
    if (pre?.newestDeviceTs !== undefined) lock.newestDeviceTs = pre.newestDeviceTs;
    await this.save(lock);
    this.schedule(lock);
  }

  /** Pré-sequência para semear: erro, formato inválido ou escrita perdida nesta instância = nenhuma (falha segura). */
  private async readPreRun(thingName: string): Promise<RelayPreRun | null> {
    if (this.preRunTainted.has(thingName)) return null;
    try {
      const pre = await this.store.getPreRun(thingName);
      if (!pre || typeof pre !== 'object') return null;
      const { run, newestDeviceTs } = pre;
      const validRun =
        run === undefined || (Number.isFinite(run.firstAt) && Number.isFinite(run.lastAt) && Number.isInteger(run.count) && run.count >= 1 && run.lastAt >= run.firstAt);
      const validTs = newestDeviceTs === undefined || Number.isFinite(newestDeviceTs);
      return validRun && validTs ? pre : null;
    } catch (err) {
      this.opts.onError?.({ msg: 'relay_lock_prerun_read_failed', thingName, error: (err as Error).message });
      return null;
    }
  }

  /** Sob o lock da moto (de `onSample`). Nunca lança: erro marca a pré-sequência desta moto como não confiável nesta instância. */
  private async advancePreRun(thingName: string, s: RelaySample): Promise<void> {
    try {
      // Depois de uma escrita perdida, recomeça do zero (o store pode não ter visto um reset).
      const pre = (this.preRunTainted.has(thingName) ? null : await this.store.getPreRun(thingName)) ?? {};
      if (advanceStillRun(pre, s, this.clock.now()) === 'ignored') return;
      await this.store.putPreRun(thingName, pre);
      this.preRunTainted.delete(thingName);
    } catch (err) {
      await this.preRunFailed(thingName, err as Error);
    }
  }

  /**
   * Reconexão ou queda/volta: apaga a pré-sequência inteira (sequência e ordem). Movimento no reported (`keepOrder`): zera só a
   * sequência e mantém `newestDeviceTs`, como a trava faz. Sob o lock da moto. Nunca lança.
   */
  private async resetPreRun(thingName: string, opts: { keepOrder?: boolean } = {}): Promise<void> {
    try {
      await this.store.withLock(thingName, async () => {
        if (!opts.keepOrder) {
          await this.store.clearPreRun(thingName);
          return;
        }
        const pre = await this.store.getPreRun(thingName);
        if (!pre?.run) return;
        if (pre.newestDeviceTs === undefined) await this.store.clearPreRun(thingName);
        else await this.store.putPreRun(thingName, { newestDeviceTs: pre.newestDeviceTs });
      });
      this.preRunTainted.delete(thingName);
    } catch (err) {
      await this.preRunFailed(thingName, err as Error);
    }
  }

  /** Escrita/reset da pré-sequência falhou: não semeia dela nesta instância e tenta apagá-la (best-effort, sem lock). */
  private async preRunFailed(thingName: string, err: Error): Promise<void> {
    this.preRunTainted.add(thingName);
    this.opts.onError?.({ msg: 'relay_lock_prerun_failed', thingName, error: err.message });
    await this.store.clearPreRun(thingName).catch(() => undefined);
  }

  /** `waiting_online` → `waiting_stop` na reconexão: os comandos que ouviram `pending`/`offline` voltam a `in_progress` (L1). */
  private async resume(lock: RelayLockState): Promise<void> {
    if (await this.isKnownLocked(lock.thingName)) {
      // Reconectou já travada (Task 4 fix 2, A): nada a cortar.
      await this.finish(lock, { status: 'confirmed' });
      return;
    }
    await this.begin(lock);
    this.emit(lock.commandIds, { status: 'in_progress' });
  }

  /** Grava o estado `cutting` **antes** de publicar: nenhuma outra instância grava o corte de novo. */
  private async tryCut(lock: RelayLockState): Promise<void> {
    const now = this.clock.now();
    if (!stillConfirmed(lock.run, now)) return;
    // Só corta com a amostra que a ponte ainda aceita (≤ 6 s; a ponte recusa acima de 7 s): senão espera a próxima.
    if (!lock.run || now - lock.run.lastAt > RELAY_CUT_FRESH_MS) return;
    const speed = this.opts.knownSpeed(lock.thingName);
    if (speed === null || !isStill(speed)) return;
    if (lock.deadlineAt !== undefined && lock.deadlineAt <= now) return;
    if (await this.isKnownLocked(lock.thingName)) {
      // Já travada (Task 4 fix 3): `travada: true` igual ao reported não gera delta — nada a gravar, termina confirmado.
      await this.finish(lock, { status: 'confirmed' });
      return;
    }
    if (lock.freeVehicleId && this.opts.vehicleInUse) {
      // N1: a moto deixou de estar livre (aluguel/reserva abriu durante a espera): cancela sem travar.
      let inUse: boolean;
      try {
        inUse = await this.opts.vehicleInUse(lock.freeVehicleId);
      } catch (err) {
        this.opts.onError?.({ msg: 'relay_lock_free_check_failed', thingName: lock.thingName, error: (err as Error).message });
        return;
      }
      if (inUse) {
        await this.finish(lock, { status: 'failed', reason: 'superseded' });
        return;
      }
    }
    lock.phase = 'cutting';
    lock.cutAt = now;
    lock.run = undefined;
    lock.deadlineAt = now + (this.opts.confirmTimeoutMs ?? RELAY_CONFIRM_TIMEOUT_MS);
    await this.save(lock);
    this.schedule(lock);
    await this.transport.updateDesired(lock.thingName, { travada: true });
  }

  private async onDeadline(lock: RelayLockState): Promise<void> {
    if ((lock.phase === 'waiting_stop' || lock.phase === 'cutting') && (await this.isKnownLocked(lock.thingName))) {
      // Moto travada (o corte aconteceu, ou já estava): `travada: true` igual ao reported não gera delta e a ponte não reporta
      // de novo — gravar `travada: false` aqui soltaria a moto. Termina confirmado, sem escrever nada.
      await this.finish(lock, { status: 'confirmed' });
      return;
    }
    if (lock.phase === 'waiting_stop') {
      await this.finish(lock, { status: 'failed', reason: 'did_not_stop' });
      return;
    }
    if (lock.phase !== 'cutting') return;
    // Corte enviado e não confirmado: o desired pendente é apagado (`travada: null`) — a ponte não reenvia o corte ao reconectar
    // e nada é solto. Nunca `travada: false`: se o corte aconteceu e o status só atrasou, `false` desfaria o corte de uma moto que
    // ninguém pediu para destravar (desvio da spec §5.6, ver docs/decisoes.md). Se a publicação falhar, o estado fica e a
    // próxima varredura tenta de novo (o desfecho sai uma vez só).
    const commands = lock.commandIds;
    lock.commandIds = [];
    try {
      await this.transport.updateDesired(lock.thingName, { travada: null });
    } catch (err) {
      this.opts.onError?.({ msg: 'relay_lock_uncut_failed', thingName: lock.thingName, error: (err as Error).message });
      await this.save(lock);
      this.emit(commands, { status: 'failed', reason: 'timeout' });
      return;
    }
    await this.store.remove(lock.thingName, lock.id);
    this.forget(lock.thingName);
    this.emit(commands, { status: 'failed', reason: 'timeout' });
  }

  private async recoverOrphan(orphan: OrphanRelayLock): Promise<void> {
    await this.store.withLock(orphan.thingName, async () => {
      // Sob o lock da moto (como a rampa, fix 2 N2): o scan pode ter visto o índice antes de a trava terminar. Só segue se o estado
      // continua ausente E o índice ainda guarda esta trava; senão nada é escrito nem emitido (nunca desfaz uma trava confirmada).
      if ((await this.store.get(orphan.thingName)) !== null) return;
      if (!(await this.store.isOrphan(orphan.thingName, orphan.lockId))) return;
      this.opts.onError?.({ msg: 'relay_lock_state_lost', thingName: orphan.thingName, phase: orphan.phase, commands: orphan.commandIds.length });
      if (orphan.phase === 'cutting' && (await this.isKnownLocked(orphan.thingName))) {
        // Corte perdido mas a moto está travada (Task 4 fix 3): nada a apagar; os comandos confirmam.
        await this.store.clearOrphan(orphan.thingName, orphan.lockId);
        this.forget(orphan.thingName);
        this.emit(orphan.commandIds, { status: 'confirmed' });
        return;
      }
      if (orphan.phase === 'cutting') {
        // Apaga o corte pendente (`travada: null`), nunca `travada: false`: não solta uma moto que pode ter sido cortada.
        try {
          await this.transport.updateDesired(orphan.thingName, { travada: null });
        } catch (err) {
          this.opts.onError?.({ msg: 'relay_lock_uncut_failed', thingName: orphan.thingName, error: (err as Error).message });
          return; // fica no índice: a próxima varredura tenta de novo
        }
      }
      await this.store.clearOrphan(orphan.thingName, orphan.lockId);
      this.forget(orphan.thingName);
      this.emit(orphan.commandIds, { status: 'failed', reason: 'timeout' });
    });
  }

  /** Só `true` vale: `null`/`false`/ausente seguem o fluxo normal (parar-e-cortar, ou o desfecho de falha). */
  private async isKnownLocked(thingName: string): Promise<boolean> {
    return (await this.opts.knownLocked?.(thingName)) === true;
  }

  private schedule(lock: RelayLockState): void {
    if (lock.deadlineAt === undefined) return;
    this.cancelTimer(lock.thingName);
    const thingName = lock.thingName;
    const handle = this.clock.setTimeout(() => outsideLock(() => this.tick(thingName).catch(() => undefined)), Math.max(0, lock.deadlineAt - this.clock.now()));
    this.timers.set(thingName, handle);
  }

  private async save(lock: RelayLockState): Promise<void> {
    await this.store.put(lock);
    if (!this.local.has(lock.thingName)) {
      this.local.add(lock.thingName);
      this.opts.onLocalActivity?.(lock.thingName);
    }
  }

  private cancelTimer(thingName: string): void {
    const t = this.timers.get(thingName);
    if (t) this.clock.clearTimeout(t);
    this.timers.delete(thingName);
  }

  private forget(thingName: string): void {
    this.cancelTimer(thingName);
    if (this.local.delete(thingName)) this.opts.onLocalActivity?.(thingName);
  }

  private async finish(lock: RelayLockState, outcome: Omit<CommandOutcome, 'commandId'>): Promise<void> {
    await this.store.remove(lock.thingName, lock.id);
    this.forget(lock.thingName);
    this.emit(lock.commandIds, outcome);
  }

  /** Fora da reentrância do lock: quem recebe o desfecho pode mandar outro comando para a mesma moto. */
  private emit(commandIds: string[], outcome: Omit<CommandOutcome, 'commandId'>): void {
    if (!commandIds.length) return;
    outsideLock(() => {
      for (const commandId of commandIds) this.sink({ commandId, ...outcome });
    });
  }
}
