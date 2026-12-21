import type { CommandOutcome } from '../../ports/iot-gateway.port';
import { FakeClock } from './clock';
import { RELAY_CUT_FRESH_MS, RELAY_MAX_SAMPLE_GAP_MS, RELAY_STILL_MIN_SAMPLES, RELAY_STILL_MIN_SPAN_MS, RelayLockService, stillConfirmed, type RelaySample } from './relay-lock.service';
import { SPEED_FRESH_MS } from './live-state.store';
import { MemoryRedisStore } from '../../redis/redis-store';
import { MemoryRelayLockStore, RedisRelayLockStore } from './relay-lock.store';
import type { DesiredState } from './shadow-transport';

const T = 'moto-0901';
const T0 = Date.parse('2026-10-27T12:00:00Z');

function setup(opts: { online?: boolean; knownLocked?: () => boolean | null; vehicleInUse?: (vehicleId: string) => Promise<boolean> } = {}) {
  const clock = new FakeClock(T0);
  const desired: Array<{ at: number; desired: DesiredState }> = [];
  const outcomes: CommandOutcome[] = [];
  const known = new Map<string, number | null>();
  const transport = { updateDesired: async (_t: string, d: DesiredState) => void desired.push({ at: clock.now(), desired: d }) };
  const store = new MemoryRelayLockStore();
  const svc = new RelayLockService(clock, transport, (o) => outcomes.push(o), { store, knownSpeed: (t) => known.get(t) ?? null, knownLocked: opts.knownLocked, vehicleInUse: opts.vehicleInUse });
  const state = { online: opts.online ?? true };
  /** Telemetria aceita pelo LiveStateStore medida agora (o gateway só manda `accepted: true` quando ela é fresca e fora da graça). */
  const sample = async (kmh: number, over: Partial<RelaySample> = {}) => {
    const s: RelaySample = { kmh, deviceTs: clock.now(), measuredAt: clock.now(), accepted: true, ...over };
    if (s.accepted) known.set(T, kmh);
    await svc.onSample(T, s);
  };
  const cuts = () => desired.filter((d) => d.desired.travada === true);
  return { clock, desired, outcomes, known, svc, store, state, sample, cuts };
}

describe('stillConfirmed', () => {
  it('J16 (bancada 2026-11-03): exige 3 amostras, 20 s entre a primeira e a última e a última fresca (≤ 10 s)', () => {
    expect(stillConfirmed(undefined, 0)).toBe(false);
    expect(stillConfirmed({ firstAt: 0, lastAt: 20_000, count: 2 }, 20_000)).toBe(false);
    expect(stillConfirmed({ firstAt: 0, lastAt: 19_999, count: 5 }, 19_999)).toBe(false);
    expect(stillConfirmed({ firstAt: 0, lastAt: 20_000, count: 3 }, 20_000)).toBe(true);
    expect(stillConfirmed({ firstAt: 0, lastAt: 20_000, count: 3 }, 30_000)).toBe(true);
    expect(stillConfirmed({ firstAt: 0, lastAt: 20_000, count: 3 }, 30_001)).toBe(false);
  });

  it('constantes da regra (spec GT06 §5, docs/decisoes.md 2026-11-03): 3 amostras, 20 s, intervalo máximo de 12 s, frescor de 10 s', () => {
    expect(RELAY_STILL_MIN_SAMPLES).toBe(3);
    expect(RELAY_STILL_MIN_SPAN_MS).toBe(20_000);
    expect(RELAY_MAX_SAMPLE_GAP_MS).toBe(12_000);
    expect(SPEED_FRESH_MS).toBe(10_000);
  });
});

describe('RelayLockService (spec GT06 §5)', () => {
  it('online e andando → in_progress e nada publicado; só corta com 3 amostras paradas cobrindo 20 s, uma única vez', async () => {
    const s = setup();
    expect(await s.svc.start({ commandId: 'c1', thingName: T }, s.state)).toEqual({ commandId: 'c1', status: 'in_progress' });
    await s.sample(18);
    await s.clock.advance(10_000);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(1.5);
    expect(s.desired).toEqual([]); // 2 amostras em 10 s
    await s.clock.advance(5_000);
    await s.sample(0);
    expect(s.desired).toEqual([]); // 3 amostras, mas só 15 s entre a primeira e a última
    await s.clock.advance(5_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
    expect(s.desired).toEqual([{ at: T0 + 30_000, desired: { travada: true } }]); // nunca limite_kmh (sem rampa)
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
  });

  it('amostra ≥ 3 no meio zera a janela', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(5_000);
    await s.sample(3); // exatamente 3 = em movimento
    await s.clock.advance(5_000);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
    await s.clock.advance(5_000);
    await s.sample(0);
    expect(s.cuts()).toEqual([]); // 3 paradas, 15 s
    await s.clock.advance(5_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
  });

  it('amostra mais nova rejeitada (graça, velha, relógio no futuro) zera; amostra mais velha é ignorada', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(5_000);
    await s.sample(0, { accepted: false }); // ex.: dentro da graça
    await s.clock.advance(5_000);
    await s.sample(0);
    expect(s.cuts()).toEqual([]);
    await s.sample(0, { deviceTs: s.clock.now() - 60_000, measuredAt: s.clock.now() - 60_000, accepted: false }); // parada reordenada: ignorada
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toEqual([]);
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
  });

  it('posição fraca (< 5 satélites) parada não conta e zera a sequência (só dificulta o corte)', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0, { weak: true });
    await s.clock.advance(10_000);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toEqual([]); // 2 boas depois da fraca, 10 s
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
  });

  it('amostra em movimento fora de ordem (medida entre as paradas, chegou atrasada) também zera a sequência', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(5_000);
    await s.sample(12, { deviceTs: s.clock.now() - 3_000, measuredAt: s.clock.now() - 3_000, accepted: false });
    await s.clock.advance(5_000);
    await s.sample(0);
    expect(s.cuts()).toEqual([]);
  });

  it('reconexão entre as amostras zera a janela', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(5_000);
    await s.svc.onReconnected(T);
    await s.clock.advance(5_000);
    await s.sample(0);
    expect(s.cuts()).toEqual([]);
  });

  it('velocidade conhecida desconhecida ou ≥ 3 no instante da decisão → não corta', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
    await s.clock.advance(10_000);
    s.known.set(T, null);
    await s.svc.onSample(T, { kmh: 0, deviceTs: s.clock.now(), measuredAt: s.clock.now(), accepted: true });
    expect(s.cuts()).toEqual([]);
    s.known.set(T, 4);
    await s.clock.advance(1_000);
    await s.svc.onSample(T, { kmh: 0, deviceTs: s.clock.now(), measuredAt: s.clock.now(), accepted: true });
    expect(s.cuts()).toEqual([]);
  });

  it('reported.velocidade_kmh ≥ 3 zera; reported < 3 não conta como amostra parada', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(5_000);
    await s.svc.onReported(T, { velocidade_kmh: 12 });
    await s.clock.advance(5_000);
    await s.sample(0);
    await s.svc.onReported(T, { velocidade_kmh: 0 });
    expect(s.cuts()).toEqual([]);
  });

  it('120 s sem parar → failed/did_not_stop e nenhum corte enviado', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    for (let i = 0; i < 24; i++) {
      await s.sample(15);
      await s.clock.advance(5_000);
    }
    await s.clock.advance(1_000);
    expect(s.outcomes).toEqual([{ commandId: 'c1', status: 'failed', reason: 'did_not_stop' }]);
    expect(s.desired).toEqual([]);
    expect(s.svc.isActive(T)).toBe(false);
  });

  it('corte confirmado por reported.travada = true não mais antigo que o corte (e trava confirmada pelo estado ao vivo)', async () => {
    let locked: boolean | null = null;
    const s = setup({ knownLocked: () => locked });
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
    const cutAt = s.clock.now();
    locked = true;
    await s.svc.onReported(T, { travada: true }, { travada: cutAt - 5_000 }); // anterior ao corte: não vale
    expect(s.outcomes).toEqual([]);
    await s.clock.advance(2_000);
    locked = null; // fix 5: posterior ao corte, mas sem a trava confirmada (ex.: tick da reconexão na graça) → espera
    await s.svc.onReported(T, { travada: true });
    expect(s.outcomes).toEqual([]);
    locked = true;
    await s.svc.onReported(T, { travada: true });
    expect(s.outcomes).toEqual([{ commandId: 'c1', status: 'confirmed' }]);
  });

  it('corte sem confirmação em 120 s → failed/timeout e o corte pendente apagado (travada:null, nunca false)', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
    await s.clock.advance(120_000);
    expect(s.outcomes).toEqual([{ commandId: 'c1', status: 'failed', reason: 'timeout' }]);
    expect(s.desired.map((d) => d.desired)).toEqual([{ travada: true }, { travada: null }]);
  });

  it('offline → pending/offline e nada publicado; ao reconectar recomeça e exige amostras novas', async () => {
    const s = setup({ online: false });
    expect(await s.svc.start({ commandId: 'c1', thingName: T }, s.state)).toEqual({ commandId: 'c1', status: 'pending', reason: 'offline' });
    await s.sample(0); // amostra com a trava ainda esperando a moto: não conta
    await s.clock.advance(10_000);
    await s.svc.onConnectivity(T, true, { online: true });
    await s.sample(0);
    expect(s.cuts()).toEqual([]);
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toEqual([]);
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
  });

  it('bancada 2026-12-02/21: amostra que fecharia a sequência com mais de 10 s (a ponte recusa acima de 11 s) não corta; a próxima fresca corta', async () => {
    expect(RELAY_CUT_FRESH_MS).toBe(10_000);
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    // J16 via Traccar: a posição chega à API 3–12 s depois da hora do GPS
    const aged = (kmh: number, ageMs: number) => s.sample(kmh, { deviceTs: s.clock.now() - ageMs, measuredAt: s.clock.now() - ageMs });
    await aged(0, 4_000);
    await s.clock.advance(10_000);
    await aged(0, 4_000);
    await s.clock.advance(10_000);
    await aged(0, 10_500); // 3 paradas, mas a última tem 10,5 s
    await s.clock.advance(5_000);
    await aged(0, 10_500); // 3+ paradas cobrindo ≥ 20 s, mas a última tem 10,5 s: espera
    expect(s.cuts()).toEqual([]);
    await s.clock.advance(5_000);
    await aged(0, 8_000); // 8 s (≤ 10 s): corta agora
    expect(s.cuts()).toHaveLength(1);
  });

  it('bancada 2026-12-21: J16 parado a cada 5 s com toda posição 7,5 s atrasada corta (antes: did_not_stop)', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    const lagged = () => s.sample(0, { deviceTs: s.clock.now() - 7_500, measuredAt: s.clock.now() - 7_500 });
    for (let i = 0; i < 8 && !s.cuts().length; i++) {
      await lagged();
      await s.clock.advance(5_000);
    }
    expect(s.cuts()).toHaveLength(1);
  });

  it('J16: cadência de 10 s com o GPS 2 s atrás corta na 3ª parada (20 s); intervalo de 12 s ainda é consecutivo, 12,001 s não', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    const lagged = (kmh: number) => s.sample(kmh, { deviceTs: s.clock.now() - 2_000, measuredAt: s.clock.now() - 2_000 });
    await lagged(0);
    await s.clock.advance(10_000);
    await lagged(0);
    expect(s.cuts()).toEqual([]);
    await s.clock.advance(10_000);
    await lagged(0);
    expect(s.desired).toEqual([{ at: T0 + 20_000, desired: { travada: true } }]);

    const g = setup();
    await g.svc.start({ commandId: 'c2', thingName: T }, g.state);
    await g.sample(0);
    await g.clock.advance(12_000);
    await g.sample(0);
    await g.clock.advance(8_000);
    await g.sample(0); // 0, 12, 20 s: intervalo máximo 12 s → consecutivas
    expect(g.cuts()).toHaveLength(1);

    const h = setup();
    await h.svc.start({ commandId: 'c3', thingName: T }, h.state);
    await h.sample(0);
    await h.clock.advance(12_001);
    await h.sample(0); // intervalo > 12 s: a sequência recomeça aqui
    await h.clock.advance(9_000);
    await h.sample(0);
    await h.clock.advance(9_000);
    await h.sample(0);
    expect(h.cuts()).toEqual([]); // 3 paradas desde o recomeço, mas só 18 s
    await h.clock.advance(3_000);
    await h.sample(0);
    expect(h.cuts()).toHaveLength(1);
  });

  it('nunca confirma pelo estado ao vivo: espera; reported.travada = true da ponte (moto já cortada) confirma sem publicar', async () => {
    let locked: boolean | null = null;
    const s = setup({ knownLocked: () => locked });
    expect(await s.svc.start({ commandId: 'c1', thingName: T }, s.state)).toEqual({ commandId: 'c1', status: 'in_progress' });
    await s.clock.advance(1_000);
    // Fix 4 (N1): antes do corte, o reported sozinho não basta (pode ser o da memória da ponte no tick da reconexão).
    await s.svc.onReported(T, { travada: true });
    expect(s.outcomes).toEqual([]);
    locked = true; // estado ao vivo: travada confirmada depois da graça
    await s.svc.onReported(T, { travada: true });
    expect(s.outcomes).toEqual([{ commandId: 'c1', status: 'confirmed' }]);
    expect(s.desired).toEqual([]);
  });

  it('segundo lock entra na mesma trava; cancel encerra os dois como failed sem publicar', async () => {
    const s = setup();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    expect(await s.svc.start({ commandId: 'c2', thingName: T }, s.state)).toEqual({ commandId: 'c2', status: 'in_progress' });
    await s.svc.cancel(T);
    expect(s.outcomes).toEqual([{ commandId: 'c1', status: 'failed', reason: 'superseded' }, { commandId: 'c2', status: 'failed', reason: 'superseded' }]);
    expect(s.desired).toEqual([]);
  });

  it('órfã na fase de corte (estado perdido) → desired travada:null (nunca false) e comandos failed/timeout', async () => {
    const clock = new FakeClock(T0);
    const desired: DesiredState[] = [];
    const outcomes: CommandOutcome[] = [];
    const redis = new MemoryRedisStore();
    const store = new RedisRelayLockStore(redis);
    await store.put({ id: 'l1', thingName: T, commandIds: ['c1'], phase: 'cutting' });
    await redis.del(`iot:relay-lock:${T}`); // estado perdido, índice ficou
    const svc = new RelayLockService(clock, { updateDesired: async (_t, d) => void desired.push(d) }, (o) => outcomes.push(o), { store, knownSpeed: () => null });
    await svc.sweep();
    expect(desired).toEqual([{ travada: null }]);
    expect(outcomes).toEqual([{ commandId: 'c1', status: 'failed', reason: 'timeout' }]);
  });
});

describe('RelayLockService: trava depois de instalar (N1, freeVehicleId)', () => {
  const stopFor20s = async (s: ReturnType<typeof setup>) => {
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
    await s.clock.advance(10_000);
    await s.sample(0);
  };

  it('aluguel/reserva aberto antes do corte → superseded, sem gravar travada:true', async () => {
    const inUse = jest.fn().mockResolvedValue(true);
    const s = setup({ vehicleInUse: inUse });
    await s.svc.start({ commandId: 'c1', thingName: T, freeVehicleId: 'veh-1' }, s.state);
    await stopFor20s(s);
    expect(inUse).toHaveBeenCalledWith('veh-1');
    expect(s.cuts()).toEqual([]);
    expect(s.outcomes).toEqual([{ commandId: 'c1', status: 'failed', reason: 'superseded' }]);
    expect(await s.store.get(T)).toBeNull();
  });

  it('moto ainda livre → corta normalmente (só com a parada confirmada)', async () => {
    const inUse = jest.fn().mockResolvedValue(false);
    const s = setup({ vehicleInUse: inUse });
    await s.svc.start({ commandId: 'c1', thingName: T, freeVehicleId: 'veh-1' }, s.state);
    await stopFor20s(s);
    expect(s.cuts()).toHaveLength(1);
  });

  it('erro ao conferir: não corta agora (tenta na próxima amostra)', async () => {
    const inUse = jest.fn().mockRejectedValueOnce(new Error('db')).mockResolvedValue(false);
    const s = setup({ vehicleInUse: inUse });
    await s.svc.start({ commandId: 'c1', thingName: T, freeVehicleId: 'veh-1' }, s.state);
    await stopFor20s(s);
    expect(s.cuts()).toEqual([]);
    await s.clock.advance(5_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
  });

  it('outro lock (ex.: equipe) entra na mesma trava → a reconferência sai e o corte segue', async () => {
    const inUse = jest.fn().mockResolvedValue(true);
    const s = setup({ vehicleInUse: inUse });
    await s.svc.start({ commandId: 'c1', thingName: T, freeVehicleId: 'veh-1' }, s.state);
    await s.svc.start({ commandId: 'c2', thingName: T }, s.state);
    await stopFor20s(s);
    expect(inUse).not.toHaveBeenCalled();
    expect(s.cuts()).toHaveLength(1);
  });

  it('lock comum não consulta aluguel/reserva', async () => {
    const inUse = jest.fn().mockResolvedValue(true);
    const s = setup({ vehicleInUse: inUse });
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await stopFor20s(s);
    expect(inUse).not.toHaveBeenCalled();
    expect(s.cuts()).toHaveLength(1);
  });
});

describe('RelayLockService: pré-sequência parada antes do pedido (trava rápida)', () => {
  /** Telemetrias paradas a cada 10 s (cadência do J16) ANTES de existir trava: `n` amostras, a última agora. */
  const parkedBefore = async (s: ReturnType<typeof setup>, n: number) => {
    for (let i = 0; i < n; i++) {
      if (i > 0) await s.clock.advance(10_000);
      await s.sample(0);
    }
  };

  /** A próxima posição do J16 (10 s depois), parada e fresca. */
  const nextStill = async (s: ReturnType<typeof setup>) => {
    await s.clock.advance(10_000);
    await s.sample(0);
  };

  it('moto parada há ≥ 20 s antes do pedido → semeia, NÃO corta no start; corta na próxima amostra parada fresca, uma única vez', async () => {
    const s = setup();
    await parkedBefore(s, 3); // 0, 10, 20 s
    expect(await s.svc.start({ commandId: 'c1', thingName: T }, s.state)).toEqual({ commandId: 'c1', status: 'in_progress' });
    expect(s.desired).toEqual([]); // a última da semente pode ter até 10 s: nunca corta no pedido
    expect(await s.store.get(T)).toMatchObject({ phase: 'waiting_stop', run: { firstAt: T0, lastAt: T0 + 20_000, count: 3 }, newestDeviceTs: T0 + 20_000 });
    await nextStill(s);
    expect(s.desired).toEqual([{ at: T0 + 30_000, desired: { travada: true } }]); // 1 amostra nova, não 3
    await nextStill(s);
    expect(s.cuts()).toHaveLength(1);
  });

  it('semeada, mas a próxima amostra é em movimento → não corta; recomeça e exige 3 paradas novas', async () => {
    const s = setup();
    await parkedBefore(s, 3);
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.clock.advance(5_000);
    await s.sample(6);
    expect(s.desired).toEqual([]);
    await nextStill(s); // 35 s
    await nextStill(s); // 45 s
    expect(s.desired).toEqual([]);
    await nextStill(s); // 55 s: 35, 45, 55
    expect(s.cuts()).toHaveLength(1);
  });

  it('parada há só 10 s antes do pedido → não corta no start; a sequência semeada completa com a próxima amostra', async () => {
    const s = setup();
    await parkedBefore(s, 2); // 0, 10 s
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    expect(s.desired).toEqual([]);
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.desired).toEqual([{ at: T0 + 20_000, desired: { travada: true } }]);
  });

  it('amostra em movimento antes do pedido → não semeia (precisa de 3 paradas novas cobrindo 20 s)', async () => {
    const s = setup();
    await parkedBefore(s, 3);
    await s.clock.advance(2_000);
    await s.sample(5);
    await s.clock.advance(1_000);
    s.known.set(T, 0);
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    expect(s.desired).toEqual([]);
    await parkedBefore(s, 2);
    expect(s.desired).toEqual([]);
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1);
  });

  it('reported em movimento antes do pedido zera a sequência da pré-sequência e mantém a ordem (newestDeviceTs)', async () => {
    const s = setup();
    await parkedBefore(s, 3); // newest = T0 + 20 s
    await s.svc.onReported(T, { velocidade_kmh: 12 });
    expect(await s.store.getPreRun(T)).toEqual({ newestDeviceTs: T0 + 20_000 });
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    // Parada 1 ms mais velha que a mais nova já vista: ignorada (se contasse, fecharia a sequência 1 amostra antes).
    await s.sample(0, { deviceTs: T0 + 19_999, measuredAt: T0 + 19_999 });
    await nextStill(s); // 30 s
    await nextStill(s); // 40 s
    expect(s.desired).toEqual([]);
    await nextStill(s); // 50 s: 30, 40, 50
    expect(s.cuts()).toHaveLength(1);
  });

  it('reported parado não mexe na pré-sequência', async () => {
    const s = setup();
    await parkedBefore(s, 3);
    await s.svc.onReported(T, { velocidade_kmh: 1 });
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await nextStill(s);
    expect(s.cuts()).toHaveLength(1);
  });

  it('reconexão apaga a pré-sequência (sequência e ordem)', async () => {
    const s = setup();
    await parkedBefore(s, 3);
    await s.svc.onReconnected(T);
    expect(await s.store.getPreRun(T)).toBeNull();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await nextStill(s);
    expect(s.desired).toEqual([]);
  });

  it('queda (offline) apaga a pré-sequência', async () => {
    const s = setup();
    await parkedBefore(s, 3);
    await s.svc.onConnectivity(T, false, { online: false });
    expect(await s.store.getPreRun(T)).toBeNull();
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await nextStill(s);
    expect(s.desired).toEqual([]);
  });

  it('amostra fraca (poucos satélites) zera a pré-sequência', async () => {
    const s = setup();
    await parkedBefore(s, 2);
    await s.clock.advance(10_000);
    await s.sample(0, { weak: true });
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await nextStill(s);
    expect(s.desired).toEqual([]);
  });

  it('amostra parada rejeitada (graça/velha) zera a pré-sequência', async () => {
    const s = setup();
    await parkedBefore(s, 2);
    await s.clock.advance(10_000);
    await s.sample(0, { accepted: false });
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await nextStill(s);
    expect(s.desired).toEqual([]);
  });

  it('intervalo > 12 s entre paradas antes do pedido → a pré-sequência recomeça', async () => {
    const s = setup();
    await parkedBefore(s, 2);
    await s.clock.advance(12_001);
    await s.sample(0);
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await nextStill(s);
    expect(s.desired).toEqual([]);
  });

  it('pré-sequência velha (última > SPEED_FRESH_MS) não corta na hora; a próxima amostra dentro do intervalo completa', async () => {
    const s = setup();
    await parkedBefore(s, 3);
    await s.clock.advance(SPEED_FRESH_MS + 1);
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    expect(s.desired).toEqual([]);
    await s.sample(0); // 11 s depois da última: ainda consecutiva (≤ 12 s)
    expect(s.cuts()).toHaveLength(1);
  });

  it('semeada e a próxima parada chega, mas a velocidade ao vivo é desconhecida/em movimento → não corta', async () => {
    const s = setup();
    await parkedBefore(s, 3);
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await s.clock.advance(10_000);
    s.known.set(T, null);
    await s.svc.onSample(T, { kmh: 0, deviceTs: s.clock.now(), measuredAt: s.clock.now(), accepted: true });
    expect(s.desired).toEqual([]);
    await s.clock.advance(5_000);
    s.known.set(T, 4);
    await s.svc.onSample(T, { kmh: 0, deviceTs: s.clock.now(), measuredAt: s.clock.now(), accepted: true });
    expect(s.desired).toEqual([]);
  });

  it('amostra parada mais velha que a pré-sequência não conta', async () => {
    const s = setup();
    await parkedBefore(s, 2);
    await s.sample(0, { deviceTs: s.clock.now() - 30_000, measuredAt: s.clock.now() - 30_000 });
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    expect(s.desired).toEqual([]);
    await s.clock.advance(10_000);
    await s.sample(0);
    expect(s.cuts()).toHaveLength(1); // 2 paradas antes + 1 depois = 3 em 20 s (a velha foi ignorada, não somou)
  });

  it('volta percebida aqui (onConnectivity online) zera a pré-sequência: ao reconectar, só amostras novas', async () => {
    const s = setup({ online: false });
    await s.svc.start({ commandId: 'c1', thingName: T }, s.state);
    await parkedBefore(s, 3);
    await s.svc.onConnectivity(T, true, { online: true });
    expect(s.cuts()).toEqual([]);
  });

  it('resume pela varredura (outra instância viu a volta e as amostras) semeia da pré-sequência compartilhada; corta na próxima amostra', async () => {
    const clock = new FakeClock(T0);
    const desired: DesiredState[] = [];
    const outcomes: CommandOutcome[] = [];
    const known = new Map<string, number | null>();
    const store = new RedisRelayLockStore(new MemoryRedisStore());
    const opts = { store, knownSpeed: (t: string) => known.get(t) ?? null, probe: async () => ({ online: true }) };
    const transport = { updateDesired: async (_t: string, d: DesiredState) => void desired.push(d) };
    const a = new RelayLockService(clock, transport, (o) => outcomes.push(o), opts);
    const b = new RelayLockService(clock, transport, (o) => outcomes.push(o), opts);
    expect(await a.start({ commandId: 'c1', thingName: T }, { online: false })).toEqual({ commandId: 'c1', status: 'pending', reason: 'offline' });
    for (let i = 0; i < 3; i++) {
      if (i > 0) await clock.advance(10_000);
      known.set(T, 0);
      await b.onSample(T, { kmh: 0, deviceTs: clock.now(), measuredAt: clock.now(), accepted: true });
    }
    expect(desired).toEqual([]);
    await a.sweep();
    expect(outcomes).toEqual([{ commandId: 'c1', status: 'in_progress' }]);
    expect(desired).toEqual([]); // nunca no pedido/resume
    await clock.advance(10_000);
    await b.onSample(T, { kmh: 0, deviceTs: clock.now(), measuredAt: clock.now(), accepted: true });
    expect(desired).toEqual([{ travada: true }]);
  });

  it('erro no store da pré-sequência → não semeia e a trava segue pelo fluxo normal', async () => {
    const clock = new FakeClock(T0);
    const desired: DesiredState[] = [];
    const errors: Array<Record<string, unknown>> = [];
    let clears = 0;
    class Broken extends MemoryRelayLockStore {
      override async getPreRun(): Promise<never> {
        throw new Error('redis fora');
      }
      override async putPreRun(): Promise<never> {
        throw new Error('redis fora');
      }
      override async clearPreRun(thingName: string): Promise<void> {
        clears++;
        await super.clearPreRun(thingName);
      }
    }
    const known = new Map<string, number | null>();
    const svc = new RelayLockService(clock, { updateDesired: async (_t, d) => void desired.push(d) }, () => undefined, {
      store: new Broken(),
      knownSpeed: (t) => known.get(t) ?? null,
      onError: (e) => errors.push(e),
    });
    const sample = async (kmh: number) => {
      known.set(T, kmh);
      await svc.onSample(T, { kmh, deviceTs: clock.now(), measuredAt: clock.now(), accepted: true });
    };
    await sample(0);
    await clock.advance(10_000);
    await sample(0);
    await clock.advance(10_000);
    await sample(0);
    expect(await svc.start({ commandId: 'c1', thingName: T }, { online: true })).toEqual({ commandId: 'c1', status: 'in_progress' });
    expect(desired).toEqual([]);
    expect(errors.length).toBeGreaterThan(0);
    expect(clears).toBeGreaterThan(0); // falha de escrita → apaga best-effort
    for (let i = 0; i < 3; i++) {
      await clock.advance(10_000);
      await sample(0);
    }
    expect(desired).toEqual([{ travada: true }]);
  });
});
