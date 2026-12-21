import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as deltaModule from './delta';
import { CUT_FRESH_MS, cutRefusal, parseDelta, planDeltaFor, planReconnect } from './delta';
import { BLOCKED_FRESH_MS, markReconnected } from './mapping';

const now = Date.parse('2026-10-27T12:00:30Z');
const fresh = { last: { fixTime: now - 2_000, speedKmh: 0.5, lat: 0, lng: 0 } };
/** Moto travada com status recebido há 1 s (bit de corte fresco). */
const lockedNow = { ...fresh, blocked: true, blockedAt: now - 1_000 };
const plan = (d: Parameters<typeof planDeltaFor>[0]) => planDeltaFor(d, { online: true, mem: fresh, now }).actions;

describe('delta do shadow → ações (spec GT06 §6.4)', () => {
  it('travada → engineStop/engineResume; limite_kmh nunca vira comando (reported 32 fixo); modo_roubada ecoado', () => {
    expect(plan({ travada: true })).toEqual([{ kind: 'engineStop' }]);
    expect(plan({ travada: false, limite_kmh: 0 })).toEqual([{ kind: 'engineResume' }, { kind: 'report', reported: { limite_kmh: 32 } }]);
    expect(plan({ limite_kmh: 6, modo_roubada: true })).toEqual([{ kind: 'report', reported: { limite_kmh: 32, modo_roubada: true } }]);
  });

  it('get da reconexão: só travada:false é reaplicado', () => {
    expect(planReconnect({ travada: true, limite_kmh: 6 })).toEqual([{ kind: 'report', reported: { limite_kmh: 32 } }]);
    expect(planReconnect({ travada: false })).toEqual([{ kind: 'engineResume' }]);
    expect(planReconnect(undefined)).toEqual([]);
  });

  it('decisão 2: travada:true pendente nunca vira engineStop na reconexão', () => {
    for (const d of [{ travada: true }, { travada: true, limite_kmh: 6, modo_roubada: true }]) {
      expect(planReconnect(d).some((a) => a.kind === 'engineStop')).toBe(false);
    }
    expect(planReconnect({ travada: true })).toEqual([]);
  });

  it('parseDelta só aceita os campos do contrato com o tipo certo', () => {
    expect(parseDelta({ travada: 'sim', limite_kmh: 6, modo_roubada: true, x: 1 })).toEqual({ limite_kmh: 6, modo_roubada: true });
    expect(parseDelta(null)).toEqual({});
  });

  it('decisão 1: travada null ou ausente = nenhuma ação (nunca engineStop/engineResume)', () => {
    expect(parseDelta({ travada: null })).toEqual({});
    expect(plan(parseDelta({ travada: null }))).toEqual([]);
    expect(plan(parseDelta({}))).toEqual([]);
    expect(planReconnect(parseDelta({ travada: null }))).toEqual([]);
    expect(plan(parseDelta({ travada: null, limite_kmh: null, modo_roubada: null }))).toEqual([]);
    const ctx = { online: true, mem: fresh, now };
    expect(planDeltaFor(parseDelta({ travada: null }), ctx)).toEqual({ actions: [], refusal: null });
  });
});

describe('API pública (F3)', () => {
  it('planDelta (sem guarda do corte) não é exportado: só planDeltaFor e planReconnect', () => {
    expect((deltaModule as Record<string, unknown>).planDelta).toBeUndefined();
  });
});

describe('cutRefusal (segunda guarda da ponte)', () => {
  it('bancada 2026-12-21: frescor do corte = 11 s (J16 + Traccar entregam a posição com 7–8 s)', () => {
    expect(CUT_FRESH_MS).toBe(11_000);
    expect(cutRefusal({ online: true, mem: { last: { ...fresh.last, fixTime: now - 8_000 } }, now })).toBeNull();
    expect(cutRefusal({ online: true, mem: { last: { ...fresh.last, fixTime: now - 11_000 } }, now })).toBeNull();
    expect(cutRefusal({ online: true, mem: { last: { ...fresh.last, fixTime: now - 11_001 } }, now })).toBe('stale');
  });

  it('corta só online, sem corte ativo, sem envio recente e com posição de até 11 s abaixo de 3 km/h', () => {
    expect(cutRefusal({ online: true, mem: fresh, now })).toBeNull();
    expect(cutRefusal({ online: false, mem: fresh, now })).toBe('offline');
    expect(cutRefusal({ online: true, mem: lockedNow, now })).toBe('already_blocked');
    expect(cutRefusal({ online: true, mem: fresh, now, lastStopSentAt: now - 29_999 })).toBe('recently_sent');
    expect(cutRefusal({ online: true, mem: fresh, now, lastStopSentAt: now - 30_000 })).toBeNull();
    expect(cutRefusal({ online: true, mem: {}, now })).toBe('no_position');
    expect(cutRefusal({ online: true, mem: { last: { ...fresh.last, fixTime: now - 11_001 } }, now })).toBe('stale');
    expect(cutRefusal({ online: true, mem: { last: { ...fresh.last, speedKmh: 3 } }, now })).toBe('moving');
  });

  it('I2: bit de corte recebido há mais de 90 s (ou sem hora) é desconhecido: não é already_blocked', () => {
    expect(cutRefusal({ online: true, mem: { ...lockedNow, blockedAt: now - BLOCKED_FRESH_MS }, now })).toBe('already_blocked');
    expect(cutRefusal({ online: true, mem: { ...lockedNow, blockedAt: now - BLOCKED_FRESH_MS - 1 }, now })).toBeNull();
    expect(cutRefusal({ online: true, mem: { ...fresh, blocked: true }, now })).toBeNull();
    const r = planDeltaFor({ travada: true }, { online: true, mem: { ...lockedNow, blockedAt: now - 90_001 }, now });
    expect(r).toEqual({ actions: [{ kind: 'engineStop' }], refusal: null }); // sem eco travada:true de bit velho
  });

  it('bit de corte velho (antes da reconexão) não conta como already_blocked', () => {
    expect(cutRefusal({ online: true, mem: markReconnected(lockedNow), now })).toBeNull();
  });
});

describe('planDeltaFor: delta com contexto da moto (decisão 3)', () => {
  const ctx = { online: true, now };

  it('travada:true com a moto livre, parada e fresca → engineStop', () => {
    expect(planDeltaFor({ travada: true }, { ...ctx, mem: fresh })).toEqual({ actions: [{ kind: 'engineStop' }], refusal: null });
  });

  it('travada:true com a moto já travada (status atual) → eco reported.travada:true, sem engineStop', () => {
    const r = planDeltaFor({ travada: true }, { ...ctx, mem: lockedNow });
    expect(r.refusal).toBe('already_blocked');
    expect(r.actions).toEqual([{ kind: 'report', reported: { travada: true } }]);
  });

  it('eco junta-se aos demais campos reported do mesmo delta', () => {
    const r = planDeltaFor({ travada: true, limite_kmh: 6, modo_roubada: true }, { ...ctx, mem: lockedNow });
    expect(r.actions).toEqual([{ kind: 'report', reported: { travada: true, limite_kmh: 32, modo_roubada: true } }]);
  });

  it('eco só com status atual: após reconexão sem status novo não ecoa true da memória velha', () => {
    const r = planDeltaFor({ travada: true }, { ...ctx, mem: markReconnected(lockedNow) });
    expect(r.refusal).toBeNull(); // bit velho descartado: a guarda decide por posição fresca e parada, não por "já travada"
    expect(r.actions).not.toContainEqual({ kind: 'report', reported: { travada: true } });
  });

  it('outras recusas não geram engineStop nem eco; o motivo é devolvido', () => {
    expect(planDeltaFor({ travada: true }, { online: false, mem: fresh, now })).toEqual({ actions: [], refusal: 'offline' });
    expect(planDeltaFor({ travada: true }, { ...ctx, mem: { last: { ...fresh.last, speedKmh: 5 } } })).toEqual({ actions: [], refusal: 'moving' });
    expect(planDeltaFor({ travada: true }, { ...ctx, mem: {} })).toEqual({ actions: [], refusal: 'no_position' });
    expect(planDeltaFor({ travada: true }, { ...ctx, mem: fresh, lastStopSentAt: now - 1000 })).toEqual({ actions: [], refusal: 'recently_sent' });
  });

  it('recusa mantém os campos reported não ligados ao corte', () => {
    expect(planDeltaFor({ travada: true, limite_kmh: 6 }, { online: false, mem: fresh, now })).toEqual({
      actions: [{ kind: 'report', reported: { limite_kmh: 32 } }],
      refusal: 'offline',
    });
  });

  it('travada:false e deltas sem travada seguem planDelta', () => {
    expect(planDeltaFor({ travada: false }, { ...ctx, mem: {} })).toEqual({ actions: [{ kind: 'engineResume' }], refusal: null });
    expect(planDeltaFor({ modo_roubada: false }, { ...ctx, mem: {} }).actions).toEqual([{ kind: 'report', reported: { modo_roubada: false } }]);
  });
});

describe('F6: todo reported da ponte valida no schema do shadow', () => {
  const schema = (name: string) => JSON.parse(readFileSync(join(__dirname, '../../../packages/contracts/schemas', name), 'utf8'));
  const ajv = addFormats(new Ajv2020({ strict: false }));
  ajv.addSchema(schema('shadow-reported.schema.json'));
  ajv.addSchema(schema('shadow-desired.schema.json'));
  const validShadow = ajv.compile(schema('shadow-update.schema.json'));

  it('reports de planDeltaFor (inclusive o eco travada:true) e planReconnect', () => {
    const deltas = [{ travada: true, limite_kmh: 6, modo_roubada: true }, { limite_kmh: 0 }, { modo_roubada: false }, { travada: false, limite_kmh: 20 }];
    const ctxs = [{ online: true, mem: fresh, now }, { online: true, mem: lockedNow, now }, { online: false, mem: fresh, now }];
    const actions = [
      ...deltas.flatMap((d) => ctxs.flatMap((c) => planDeltaFor(d, c).actions)),
      ...deltas.flatMap((d) => planReconnect(d)),
    ];
    const reports = actions.filter((a) => a.kind === 'report');
    expect(reports.length).toBeGreaterThan(5);
    expect(reports).toContainEqual({ kind: 'report', reported: expect.objectContaining({ travada: true }) });
    for (const a of reports) {
      if (a.kind !== 'report') continue;
      const ok = validShadow({ state: { reported: a.reported } });
      expect({ ok, errors: validShadow.errors }).toEqual({ ok: true, errors: null });
    }
  });
});
