import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EV } from '../../common/events';
import { MemoryRedisStore } from '../../redis/redis-store';
import { BaseIotGateway } from './base-iot-gateway';
import { FakeClock } from './clock';
import { LiveStateStore } from './live-state.store';
import type { DesiredState, IotTransport } from './shadow-transport';
import { TelemetryService } from './telemetry.service';

class FakeTransport implements IotTransport {
  desired: Array<{ thingName: string; desired: DesiredState }> = [];
  async updateDesired(thingName: string, desired: DesiredState) {
    this.desired.push({ thingName, desired });
  }
  async publishCommand() {}
  async start() {}
  async stop() {}
}
class TestGateway extends BaseIotGateway {}

const T = 'moto-0001';
const VEHICLE_ID = '11111111-1111-4111-8111-111111111111';
const RENTAL_ID = '22222222-2222-4222-8222-222222222222';
const msg = (over: Record<string, unknown> = {}) => ({
  lat: -23.5614, lng: -46.6914, velocidade_kmh: 12.5, bateria_pct: 81, travada: false, ignicao: true, sinal: 4, timestamp: '2026-10-21T15:00:00.000Z', ...over,
});

function setup(opts: { rentalId?: string; consent?: boolean } = {}) {
  const clock = new FakeClock(Date.parse('2026-10-21T15:00:00Z'));
  const events = new EventEmitter2();
  const emitted: Record<string, any[]> = {};
  for (const name of [EV.IOT_TELEMETRY, EV.IOT_DEVICE_EVENT, EV.IOT_CONNECTIVITY, EV.IOT_REPORTED, EV.TRACKER_CONSOLE_EVENT]) {
    emitted[name] = [];
    events.on(name, (e: unknown) => emitted[name].push(e));
  }
  const transport = new FakeTransport();
  const live = new LiveStateStore(new MemoryRedisStore(), clock, 180_000);
  const gateway = new TestGateway(transport, live, clock, events, { confirmWaitMs: 1000, commandTimeoutMs: 30_000 });
  const geofence = { onPosition: jest.fn().mockResolvedValue(undefined) };
  const rentals = {
    openRentalId: jest.fn().mockResolvedValue(opts.rentalId),
    trackingRentalId: jest.fn().mockResolvedValue(opts.consent === false ? undefined : opts.rentalId),
    invalidate: jest.fn(),
  };
  const prisma = {
    vehicle: { findUnique: jest.fn(async ({ where }: any) => (where.thingName === T ? { id: VEHICLE_ID } : null)) },
    trackPoint: { create: jest.fn().mockResolvedValue({}) },
  };
  const svc = new TelemetryService(gateway, geofence, rentals, prisma as any, events, clock, { trackRetentionDays: 90 });
  return { clock, events, emitted, transport, live, gateway, geofence, rentals, prisma, svc };
}

describe('TelemetryService', () => {
  it('telemetria válida → iot.telemetry com vehicleId e cercas avaliadas', async () => {
    const { svc, emitted, geofence } = setup();
    await svc.telemetry(T, msg());
    expect(emitted[EV.IOT_TELEMETRY]).toEqual([
      {
        thingName: T, vehicleId: VEHICLE_ID, lat: -23.5614, lng: -46.6914, speedKmh: 12.5, batteryPct: 81, batteryKnown: true, locked: false, ignition: true, signal: 4,
        ts: '2026-10-21T15:00:00.000Z', receivedAt: '2026-10-21T15:00:00.000Z',
      },
    ]);
    expect(geofence.onPosition).toHaveBeenCalledWith({ vehicleId: VEHICLE_ID, thingName: T, lat: -23.5614, lng: -46.6914, ts: '2026-10-21T15:00:00.000Z' });
  });

  it('posição fraca (satelites < 5): trava só relé e motor de cercas recebem weak (cercas: só pode baixar o limite)', async () => {
    const { svc, gateway, geofence, clock } = setup();
    const samples = jest.spyOn(gateway, 'onTelemetrySample');
    await svc.telemetry(T, msg({ satelites: 4 }));
    expect(geofence.onPosition).toHaveBeenLastCalledWith(expect.objectContaining({ weak: true }));
    expect(samples.mock.calls.at(-1)?.[1]).toMatchObject({ weak: true });
    await clock.advance(1_000);
    await svc.telemetry(T, msg({ satelites: 5, timestamp: '2026-10-21T15:00:01.000Z' }));
    expect(geofence.onPosition).toHaveBeenLastCalledWith(expect.not.objectContaining({ weak: true }));
    expect(samples.mock.calls.at(-1)?.[1]).toMatchObject({ weak: false });
    await clock.advance(1_000);
    await svc.telemetry(T, msg({ timestamp: '2026-10-21T15:00:02.000Z' })); // sem o campo: como antes
    expect(geofence.onPosition).toHaveBeenLastCalledWith({ vehicleId: VEHICLE_ID, thingName: T, lat: -23.5614, lng: -46.6914, ts: '2026-10-21T15:00:02.000Z' });
    expect(samples.mock.calls.at(-1)?.[1]).toMatchObject({ weak: false });
  });

  it('bancada do J16: bateria_conhecida false → iot.telemetry com batteryKnown false; ausente → true; não booleana → descartada', async () => {
    const { svc, emitted, clock } = setup();
    await svc.telemetry(T, msg({ bateria_pct: 0, bateria_conhecida: false }));
    expect(emitted[EV.IOT_TELEMETRY].at(-1)).toMatchObject({ batteryPct: 0, batteryKnown: false });
    await clock.advance(5_000);
    await svc.telemetry(T, msg({ timestamp: '2026-10-21T15:00:05.000Z', bateria_conhecida: true }));
    expect(emitted[EV.IOT_TELEMETRY].at(-1)).toMatchObject({ batteryPct: 81, batteryKnown: true });
    await clock.advance(5_000);
    await svc.telemetry(T, msg({ timestamp: '2026-10-21T15:00:10.000Z', bateria_conhecida: 'nao' }));
    expect(emitted[EV.IOT_TELEMETRY]).toHaveLength(2);
  });

  it('bancada do J16: reported do rastreador (status/heartbeat) → iot.reported com a trava e a hora do servidor; polling sem travada não emite', async () => {
    const { svc, emitted, clock } = setup();
    await svc.telemetry(T, msg());
    await clock.advance(30_000);
    await svc.reported(T, { travada: true });
    expect(emitted[EV.IOT_REPORTED]).toEqual([{ thingName: T, vehicleId: VEHICLE_ID, locked: true, heard: true, ts: '2026-10-21T15:00:30.000Z' }]);
    await svc.reported(T, { velocidade_kmh: 0 });
    expect(emitted[EV.IOT_REPORTED].at(-1)).toEqual({ thingName: T, vehicleId: VEHICLE_ID, heard: true, ts: '2026-10-21T15:00:30.000Z' });
    await svc.reported(T, { velocidade_kmh: 0 }, { fromPoll: true });
    expect(emitted[EV.IOT_REPORTED]).toHaveLength(2);
    await svc.reported(T, { travada: false }, { fromPoll: true, timestamps: { travada: clock.now() - 2_000 } }); // ts = hora da metadata do shadow
    expect(emitted[EV.IOT_REPORTED].at(-1)).toEqual({ thingName: T, vehicleId: VEHICLE_ID, locked: false, heard: false, ts: '2026-10-21T15:00:28.000Z' });
  });

  it('payload inválido ou rastreador desconhecido → descartado', async () => {
    const { svc, emitted, prisma } = setup();
    await svc.telemetry(T, msg({ sinal: 9 }));
    await svc.telemetry('moto-9999', msg());
    expect(emitted[EV.IOT_TELEMETRY]).toEqual([]);
    expect(prisma.trackPoint.create).not.toHaveBeenCalled();
  });

  it('com aluguel em andamento grava TrackPoint com expiresAt = recordedAt + 90 dias', async () => {
    const { svc, prisma } = setup({ rentalId: RENTAL_ID });
    await svc.telemetry(T, msg());
    expect(prisma.trackPoint.create).toHaveBeenCalledWith({
      data: {
        rentalId: RENTAL_ID, vehicleId: VEHICLE_ID, lat: -23.5614, lng: -46.6914, speedKmh: 12.5,
        recordedAt: new Date('2026-10-21T15:00:00.000Z'),
        expiresAt: new Date('2027-01-19T15:00:00.000Z'),
      },
    });
  });

  describe('moto parada: um ponto por minuto no trajeto (a trava e as cercas continuam vendo tudo)', () => {
    const at = (s: number) => new Date(Date.parse('2026-10-21T15:00:00Z') + s * 1000).toISOString();
    async function feed(s: ReturnType<typeof setup>, samples: Array<[number, number, Record<string, unknown>?]>) {
      let last = 0;
      for (const [sec, kmh, over] of samples) {
        if (sec > last) await s.clock.advance((sec - last) * 1000);
        last = sec;
        await s.svc.telemetry(T, msg({ velocidade_kmh: kmh, timestamp: at(sec), ...over }));
      }
      return s.prisma.trackPoint.create.mock.calls.map(([a]: any) => (a.data.recordedAt.getTime() - Date.parse(at(0))) / 1000);
    }

    it('parada: grava a primeira e depois uma a cada 60 s; trava e cercas recebem todas', async () => {
      const s = setup({ rentalId: RENTAL_ID });
      const samples = jest.spyOn(s.gateway, 'onTelemetrySample');
      const ticks = Array.from({ length: 25 }, (_, i): [number, number] => [i * 5, 0]);
      expect(await feed(s, ticks)).toEqual([0, 60, 120]);
      expect(samples).toHaveBeenCalledTimes(25);
      expect(s.geofence.onPosition).toHaveBeenCalledTimes(25);
      expect(s.emitted[EV.IOT_TELEMETRY]).toHaveLength(25);
    });

    it('andando (≥ 3 km/h): grava todas, e também a primeira parada', async () => {
      const s = setup({ rentalId: RENTAL_ID });
      expect(await feed(s, [[0, 0], [5, 12], [10, 3], [15, 0], [20, 0], [25, 9]])).toEqual([0, 5, 10, 15, 25]);
    });

    it('empurrada devagar (< 3 km/h) por mais de 25 m: grava a posição nova', async () => {
      const s = setup({ rentalId: RENTAL_ID });
      expect(await feed(s, [[0, 0], [5, 2, { lat: -23.5613 }], [10, 2, { lat: -23.561 }]])).toEqual([0, 10]);
    });

    it('outro aluguel na mesma moto: grava o primeiro ponto dele', async () => {
      const s = setup({ rentalId: RENTAL_ID });
      await feed(s, [[0, 0], [5, 0]]);
      s.rentals.trackingRentalId.mockResolvedValue('33333333-3333-4333-8333-333333333333');
      await s.clock.advance(5_000);
      await s.svc.telemetry(T, msg({ velocidade_kmh: 0, timestamp: at(10) }));
      expect(s.prisma.trackPoint.create).toHaveBeenCalledTimes(2);
    });

    it('gravação que falhou não conta: tenta de novo na próxima posição', async () => {
      const s = setup({ rentalId: RENTAL_ID });
      s.prisma.trackPoint.create.mockRejectedValueOnce(new Error('db'));
      expect(await feed(s, [[0, 0], [5, 0], [10, 0]])).toEqual([0, 5]);
    });
  });

  it('sem aluguel (LGPD) não grava trajeto — só o estado da frota (iot.telemetry → Redis)', async () => {
    const { svc, prisma, emitted } = setup({ rentalId: undefined });
    await svc.telemetry(T, msg());
    expect(prisma.trackPoint.create).not.toHaveBeenCalled();
    expect(emitted[EV.IOT_TELEMETRY]).toHaveLength(1);
  });

  it('QA-09: consentimento de localização revogado durante o aluguel → para de gravar o trajeto (a frota ao vivo continua)', async () => {
    const { svc, prisma, emitted, geofence } = setup({ rentalId: RENTAL_ID, consent: false });
    await svc.telemetry(T, msg());
    expect(prisma.trackPoint.create).not.toHaveBeenCalled();
    expect(emitted[EV.IOT_TELEMETRY]).toHaveLength(1);
    expect(geofence.onPosition).toHaveBeenCalled();
  });

  it('timestamp do rastreador muito fora do relógio do servidor → usa a hora do servidor', async () => {
    const { svc, prisma } = setup({ rentalId: RENTAL_ID });
    await svc.telemetry(T, msg({ timestamp: '2030-01-01T00:00:00.000Z' }));
    const data = prisma.trackPoint.create.mock.calls[0][0].data;
    expect(data.recordedAt).toEqual(new Date('2026-10-21T15:00:00.000Z'));
    expect(data.expiresAt).toEqual(new Date('2027-01-19T15:00:00.000Z'));
  });

  it('primeira telemetria → iot.connectivity online; inatividade → offline; volta → online', async () => {
    const { svc, emitted, clock } = setup();
    await svc.telemetry(T, msg());
    await svc.telemetry(T, msg());
    expect(emitted[EV.IOT_CONNECTIVITY]).toEqual([{ thingName: T, vehicleId: VEHICLE_ID, online: true, ts: '2026-10-21T15:00:00.000Z' }]);
    await clock.advance(180_000);
    await svc.sweepStale();
    expect(emitted[EV.IOT_CONNECTIVITY][1]).toEqual(expect.objectContaining({ online: false }));
    await svc.telemetry(T, msg());
    expect(emitted[EV.IOT_CONNECTIVITY][2]).toEqual(expect.objectContaining({ online: true }));
  });

  it('presença (LWT) desconectada → offline imediato', async () => {
    const { svc, emitted, gateway } = setup();
    await svc.telemetry(T, msg());
    await svc.presence(T, false);
    expect(emitted[EV.IOT_CONNECTIVITY][1]).toEqual(expect.objectContaining({ online: false }));
    expect((await gateway.getLiveState(T))!.online).toBe(false);
  });

  it('evento do rastreador → iot.device-event', async () => {
    const { svc, emitted } = setup();
    await svc.deviceEvent(T, { tipo: 'queda', timestamp: '2026-10-21T15:00:01.000Z' });
    await svc.deviceEvent(T, { tipo: 'inexistente', timestamp: '2026-10-21T15:00:01.000Z' });
    expect(emitted[EV.IOT_DEVICE_EVENT]).toEqual([{ thingName: T, vehicleId: VEHICLE_ID, type: 'queda', ts: '2026-10-21T15:00:01.000Z' }]);
  });

  it('console_resposta/console_falha → tracker-console.event e nunca iot.device-event (sem alerta)', async () => {
    const { svc, emitted } = setup();
    const CMD = '6f1d1c2e-1d7b-4c55-9a3a-0b8f1f3f2a11';
    await svc.deviceEvent(T, { tipo: 'console_resposta', timestamp: '2026-10-21T15:00:01.000Z', comando_id: CMD, texto: 'Battery:4.27V;' });
    await svc.deviceEvent(T, { tipo: 'console_falha', timestamp: '2026-10-21T15:00:02.000Z', comando_id: CMD, motivo: 'offline' });
    await svc.deviceEvent(T, { tipo: 'console_falha', timestamp: '2026-10-21T15:00:02.000Z', comando_id: CMD, motivo: 'xx' });
    await svc.deviceEvent(T, { tipo: 'console_resposta', timestamp: '2026-10-21T15:00:02.000Z', texto: 'sem id' });
    expect(emitted[EV.IOT_DEVICE_EVENT]).toEqual([]);
    expect(emitted[EV.TRACKER_CONSOLE_EVENT]).toEqual([
      { thingName: T, comandoId: CMD, kind: 'resposta', texto: 'Battery:4.27V;' },
      { thingName: T, comandoId: CMD, kind: 'falha', motivo: 'offline' },
    ]);
  });

  it('I3: console_falha é da ponte, não do aparelho: não é sinal de vida (sem noteHeard/reconexão); console_resposta é', async () => {
    const { svc, gateway, clock, emitted } = setup();
    const CMD = '6f1d1c2e-1d7b-4c55-9a3a-0b8f1f3f2a11';
    const noteHeard = jest.spyOn(gateway.live, 'noteHeard');
    const reconnected = jest.spyOn(gateway, 'onReconnected');
    await svc.deviceEvent(T, { tipo: 'console_falha', timestamp: '2026-10-21T15:00:00.000Z', comando_id: CMD, motivo: 'timeout' });
    await clock.advance(600_000);
    await svc.deviceEvent(T, { tipo: 'console_falha', timestamp: '2026-10-21T15:10:00.000Z', comando_id: CMD, motivo: 'offline' });
    expect(noteHeard).not.toHaveBeenCalled();
    expect(reconnected).not.toHaveBeenCalled();
    expect(emitted[EV.TRACKER_CONSOLE_EVENT]).toHaveLength(2);
    await svc.deviceEvent(T, { tipo: 'console_resposta', timestamp: '2026-10-21T15:10:00.000Z', comando_id: CMD, texto: 'Battery:4.27V;' });
    expect(noteHeard).toHaveBeenCalledTimes(1);
  });

  it('a velocidade da telemetria alimenta a rampa: moto andando para abaixo de 3 → travada publicada', async () => {
    const { svc, gateway, transport, clock } = setup();
    await svc.telemetry(T, msg({ velocidade_kmh: 25 })); // primeira mensagem = reconexão: abre a graça de 10 s (revisão 5)
    await clock.advance(10_000);
    await svc.telemetry(T, msg({ velocidade_kmh: 25, timestamp: '2026-10-21T15:00:10.000Z' }));
    const p = gateway.lock({ commandId: 'c1', thingName: T });
    await clock.advance(1000);
    await p;
    expect(transport.desired.some((d) => d.desired.travada)).toBe(false);
    await svc.telemetry(T, msg({ velocidade_kmh: 2, timestamp: '2026-10-21T15:00:11.000Z' })); // amostra nova (mesmo timestamp não é mais nova)
    expect(transport.desired[transport.desired.length - 1].desired).toEqual({ travada: true });
  });

  it('reported do shadow chega ao gateway (confirma comando)', async () => {
    const { svc, gateway, clock, emitted, events } = setup();
    const updates: unknown[] = [];
    events.on(EV.IOT_COMMAND_UPDATED, (e: unknown) => updates.push(e));
    await svc.telemetry(T, msg());
    const p = gateway.setSpeedLimit({ commandId: 'c1', thingName: T }, 6);
    await clock.advance(1000);
    await p;
    await svc.reported(T, { limite_kmh: 6 });
    await clock.advance(1_000);
    expect(updates).toEqual([{ commandId: 'c1', status: 'confirmed' }]);
    expect(emitted[EV.IOT_CONNECTIVITY]).toHaveLength(1);
  });

  it('revisão M2: disconnected atrasado (mais velho que a última telemetria) é descartado; o atual derruba', async () => {
    const { svc, clock, gateway } = setup();
    await svc.telemetry(T, msg({ timestamp: new Date(clock.now()).toISOString() }));
    const sentAt = clock.now() - 30_000; // evento de presença de antes da telemetria, chegando agora
    await svc.presence(T, false, sentAt);
    expect(gateway.live.isOnline(T)).toBe(true);
    await clock.advance(1_000);
    await svc.presence(T, false, clock.now());
    expect(gateway.live.isOnline(T)).toBe(false);
  });

  describe('monitor de velocidade por zona (spec GT06 §10)', () => {
    function withZoneSpeed() {
      const s = setup({ rentalId: RENTAL_ID });
      const zoneSpeed = { onSample: jest.fn().mockResolvedValue(undefined) };
      const svc = new TelemetryService(s.gateway, s.geofence, s.rentals, s.prisma as any, s.events, s.clock, { trackRetentionDays: 90 }, zoneSpeed);
      return { ...s, svc, zoneSpeed };
    }

    it('chama onSample só com amostra em ordem (applied.newest); a mais velha fica de fora', async () => {
      const { svc, zoneSpeed } = withZoneSpeed();
      await svc.telemetry(T, msg({ timestamp: '2026-10-21T15:00:00.000Z', velocidade_kmh: 12.5 }));
      expect(zoneSpeed.onSample).toHaveBeenCalledTimes(1);
      expect(zoneSpeed.onSample).toHaveBeenCalledWith({ vehicleId: VEHICLE_ID, thingName: T, speedKmh: 12.5, measuredAt: Date.parse('2026-10-21T15:00:00.000Z'), locked: false });
      await svc.telemetry(T, msg({ timestamp: '2026-10-21T14:59:58.000Z', velocidade_kmh: 30 }));
      expect(zoneSpeed.onSample).toHaveBeenCalledTimes(1);
    });

    it('falha do monitor não aborta o processamento (trajeto e cercas já gravados; próxima amostra segue)', async () => {
      const { svc, zoneSpeed, prisma, geofence } = withZoneSpeed();
      zoneSpeed.onSample.mockRejectedValueOnce(new Error('redis fora'));
      await expect(svc.telemetry(T, msg())).resolves.toBeUndefined();
      expect(prisma.trackPoint.create).toHaveBeenCalledTimes(1);
      expect(geofence.onPosition).toHaveBeenCalledTimes(1);
      await svc.telemetry(T, msg({ timestamp: '2026-10-21T15:00:05.000Z' }));
      expect(zoneSpeed.onSample).toHaveBeenCalledTimes(2);
    });
  });
});

describe('TelemetryService: rastreador não cadastrado', () => {
  it('descarta sempre, mas loga no máximo 1 vez por thingName a cada 5 min', async () => {
    const { svc, clock, emitted } = setup();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      const unknownLogs = () => warn.mock.calls.filter((c) => (c[0] as any)?.msg === 'telemetry_unknown_thing');
      await svc.telemetry('moto-0060', msg());
      await clock.advance(5_000);
      await svc.telemetry('moto-0060', msg());
      await svc.telemetry('moto-0061', msg());
      expect(unknownLogs().map((c) => (c[0] as any).thingName)).toEqual(['moto-0060', 'moto-0061']);
      await clock.advance(5 * 60_000);
      await svc.telemetry('moto-0060', msg());
      expect(unknownLogs()).toHaveLength(3);
      expect(emitted[EV.IOT_TELEMETRY]).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('TelemetryService: poda do limite de log de rastreador desconhecido', () => {
  it('o mapa não passa de 1000 entradas: vencidas saem; sem vencidas, saem as mais antigas', async () => {
    const { svc, clock } = setup();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      const map = (svc as any).unknownLoggedAt as Map<string, number>;
      for (let i = 0; i < 1000; i++) await svc.telemetry(`ghost-${i}`, msg());
      expect(map.size).toBe(1000);
      // Nenhuma vencida: entra a 1001ª e sai a mais antiga.
      await svc.telemetry('ghost-new', msg());
      expect(map.size).toBe(1000);
      expect(map.has('ghost-0')).toBe(false);
      expect(map.has('ghost-new')).toBe(true);
      // Tudo vencido: poda as vencidas antes de inserir.
      await clock.advance(5 * 60_000);
      await svc.telemetry('ghost-late', msg());
      expect([...map.keys()]).toEqual(['ghost-late']);
    } finally {
      warn.mockRestore();
    }
  });

  describe('rastreador em estoque (gt06-<IMEI>, sem moto)', () => {
    const STOCK = 'gt06-869890080273430';
    function stockSetup() {
      const s = setup();
      const touch = jest.fn().mockResolvedValue(undefined);
      const svc = new TelemetryService(s.gateway, s.geofence, s.rentals, s.prisma as any, s.events, s.clock, { trackRetentionDays: 90 }, undefined, { touch });
      return { ...s, svc, touch };
    }

    it('telemetria: grava o último sinal e não toca estado ao vivo, cerca, trava nem trajeto', async () => {
      const { svc, touch, live, gateway, geofence, rentals, prisma, emitted, clock } = stockSetup();
      const applied = jest.spyOn(live, 'applyTelemetry');
      const sample = jest.spyOn(gateway, 'onTelemetrySample');
      const speed = jest.spyOn(gateway, 'onSpeed');
      await svc.telemetry(STOCK, msg());
      expect(touch).toHaveBeenCalledWith(STOCK, clock.now());
      expect(applied).not.toHaveBeenCalled();
      expect(sample).not.toHaveBeenCalled();
      expect(speed).not.toHaveBeenCalled();
      expect(geofence.onPosition).not.toHaveBeenCalled();
      expect(rentals.trackingRentalId).not.toHaveBeenCalled();
      expect(prisma.trackPoint.create).not.toHaveBeenCalled();
      expect(emitted[EV.IOT_TELEMETRY]).toEqual([]);
    });

    it('status (reported via MQTT): grava o último sinal e não toca o estado ao vivo', async () => {
      const { svc, touch, live, gateway, emitted, clock } = stockSetup();
      const load = jest.spyOn(live, 'load');
      const onReported = jest.spyOn(gateway, 'onReported');
      await svc.reported(STOCK, { travada: true });
      expect(touch).toHaveBeenCalledWith(STOCK, clock.now());
      expect(load).not.toHaveBeenCalled();
      expect(onReported).not.toHaveBeenCalled();
      expect(emitted[EV.IOT_REPORTED]).toEqual([]);
    });

    it('console_resposta: grava o último sinal; console_falha não conta', async () => {
      const { svc, touch, emitted, clock } = stockSetup();
      await svc.deviceEvent(STOCK, { tipo: 'console_falha', timestamp: '2026-10-21T15:00:00.000Z', comando_id: '33333333-3333-4333-8333-333333333333', motivo: 'offline' });
      expect(touch).not.toHaveBeenCalled();
      await svc.deviceEvent(STOCK, { tipo: 'console_resposta', timestamp: '2026-10-21T15:00:00.000Z', comando_id: '33333333-3333-4333-8333-333333333333', texto: 'Battery:4.27V;' });
      expect(touch).toHaveBeenCalledTimes(1);
      expect(touch).toHaveBeenCalledWith(STOCK, clock.now());
      expect(emitted[EV.TRACKER_CONSOLE_EVENT]).toEqual([]);
    });

    it('telemetria de moto cadastrada não chama o último sinal do estoque', async () => {
      const { svc, touch } = stockSetup();
      await svc.telemetry(T, msg());
      expect(touch).not.toHaveBeenCalled();
    });

    it('falha ao gravar o sinal não derruba a mensagem (touch rejeitado só é registrado)', async () => {
      const { svc, touch } = stockSetup();
      touch.mockRejectedValueOnce(new Error('x'));
      await expect(svc.telemetry(STOCK, msg())).resolves.toBeUndefined();
    });

    /** Toda chamada de log do Nest (log/warn/error) espionada, para conferir que o IMEI nunca sai. */
    function spyLogs() {
      const spies = (['log', 'warn', 'error'] as const).map((m) => jest.spyOn(Logger.prototype, m).mockImplementation(() => undefined));
      return { all: () => spies.flatMap((s) => s.mock.calls), restore: () => spies.forEach((s) => s.mockRestore()) };
    }

    it('presença online: só grava o último sinal (sem estado ao vivo nem log com o thingName)', async () => {
      const { svc, touch, live, gateway, emitted, clock } = stockSetup();
      const logs = spyLogs();
      try {
        const setOnline = jest.spyOn(live, 'setOnline');
        const load = jest.spyOn(live, 'load');
        const connectivity = jest.spyOn(gateway, 'onConnectivity');
        await svc.presence(STOCK, true);
        expect(touch).toHaveBeenCalledWith(STOCK, clock.now());
        expect(setOnline).not.toHaveBeenCalled();
        expect(load).not.toHaveBeenCalled();
        expect(connectivity).not.toHaveBeenCalled();
        expect(live.get(STOCK) ?? null).toBeNull();
        expect(emitted[EV.IOT_CONNECTIVITY]).toEqual([]);
        expect(JSON.stringify(logs.all())).not.toContain('869890080273430');
      } finally {
        logs.restore();
      }
    });

    it('presença offline: nada (nem estado ao vivo nem sinal)', async () => {
      const { svc, touch, live } = stockSetup();
      const setOnline = jest.spyOn(live, 'setOnline');
      await svc.presence(STOCK, false);
      expect(touch).not.toHaveBeenCalled();
      expect(setOnline).not.toHaveBeenCalled();
    });

    it('telemetria/evento inválidos: o log não leva o thingName do estoque', async () => {
      const { svc } = stockSetup();
      const logs = spyLogs();
      try {
        await svc.telemetry(STOCK, { lixo: true });
        await svc.deviceEvent(STOCK, { tipo: 'queda' });
        await svc.deviceEvent(STOCK, { tipo: 'console_resposta' });
        const entries = logs.all().map((c) => c[0] as Record<string, unknown>);
        expect(entries.map((e) => e.msg)).toEqual(['telemetry_invalid', 'device_event_invalid', 'console_event_invalid']);
        expect(entries.every((e) => e.stockThing === true && !('thingName' in e))).toBe(true);
        expect(JSON.stringify(entries)).not.toContain('869890080273430');
      } finally {
        logs.restore();
      }
    });
  });
});
