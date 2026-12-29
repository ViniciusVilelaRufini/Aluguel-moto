import { AlertsListeners, parseCreateAlertInput } from './alerts.listeners';

const VEHICLE = '11111111-1111-4111-8111-111111111111';

function setup() {
  let handler: ((m: unknown) => Promise<void>) | undefined;
  const alerts = { create: jest.fn().mockResolvedValue({}) };
  const prisma = { vehicle: { findUnique: jest.fn() }, rental: { findFirst: jest.fn() } };
  const queue = { publish: jest.fn(), subscribe: jest.fn((_q: string, h: (m: unknown) => Promise<void>) => (handler = h)) };
  const l = new AlertsListeners(alerts as never, prisma as never, queue as never);
  l.onModuleInit();
  return { alerts, prisma, deliver: (m: unknown) => handler!(m) };
}

describe('AlertsListeners (fila alertas)', () => {
  it('cria alerta só a partir de campos conhecidos e válidos', async () => {
    const { alerts, deliver } = setup();
    await deliver({ type: 'tamper', priority: 'high', message: 'x', vehicleId: VEHICLE, lat: 1, lng: 2, status: 'resolved', assigneeId: 'a', id: 'forjado' });
    expect(alerts.create).toHaveBeenCalledWith({ type: 'tamper', priority: 'high', message: 'x', vehicleId: VEHICLE, lat: 1, lng: 2 });
  });

  it('descarta evento cru de dispositivo (identidade do corpo não vale: só a fila de telemetria, pelo tópico) e mensagens inválidas, sem lançar', async () => {
    const { alerts, prisma, deliver } = setup();
    prisma.vehicle.findUnique.mockResolvedValue({ id: VEHICLE });
    await expect(deliver({ tipo: 'violacao', timestamp: '2026-10-21T15:00:00Z', thingName: 'moto-0001', ingestedAt: 1 })).resolves.toBeUndefined();
    await expect(deliver({ thing: 'moto-0001', tipo: 'queda', timestamp: '2026-10-21T15:00:00Z' })).resolves.toBeUndefined();
    await deliver({ type: 'inexistente', priority: 'high', message: 'x' });
    await deliver({ type: 'tamper', priority: 'urgente', message: 'x' });
    await deliver(null);
    await deliver('texto');
    expect(alerts.create).not.toHaveBeenCalled();
    expect(prisma.vehicle.findUnique).not.toHaveBeenCalled();
  });

  it('parsers: campos inválidos recusados', () => {
    expect(parseCreateAlertInput({ type: 'tamper', priority: 'urgente', message: 'x' })).toBeNull();
    expect(parseCreateAlertInput({ type: 'tamper', priority: 'high', message: 'x', vehicleId: 'nao-uuid' })).toBeNull();
    expect(parseCreateAlertInput({ type: 'tamper', priority: 'high', message: '' })).toBeNull();
    expect(parseCreateAlertInput({ type: 'tamper', priority: 'high', message: 'x', lat: 200 })).toBeNull();
  });
});

describe('conexão da moto', () => {
  function connectivity() {
    const alerts = { create: jest.fn().mockResolvedValue({}), resolveOpen: jest.fn().mockResolvedValue(1) };
    const prisma = { vehicle: { findUnique: jest.fn().mockResolvedValue(null) }, rental: { findFirst: jest.fn().mockResolvedValue(null) } };
    return { alerts, l: new AlertsListeners(alerts as never, prisma as never, { publish: jest.fn(), subscribe: jest.fn() } as never) };
  }
  const ev = (online: boolean) => ({ thingName: 'moto-0001', vehicleId: VEHICLE, online, ts: '2026-12-29T10:00:00.000Z' });

  it('voltou a ter conexão → resolve os vehicle_offline abertos da moto, sem criar alerta', async () => {
    const { l, alerts } = connectivity();
    await l.onConnectivity(ev(true));
    expect(alerts.resolveOpen).toHaveBeenCalledWith('vehicle_offline', VEHICLE, 'Resolvido automaticamente: a moto voltou a ter conexão.');
    expect(alerts.create).not.toHaveBeenCalled();
  });

  it('perdeu a conexão → cria o alerta e não resolve nada', async () => {
    const { l, alerts } = connectivity();
    await l.onConnectivity(ev(false));
    expect(alerts.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'vehicle_offline', vehicleId: VEHICLE }));
    expect(alerts.resolveOpen).not.toHaveBeenCalled();
  });
});

describe('zone_speed_exceeded (spec GT06 §10)', () => {
  it('alerta high em zona de 6 km/h e medium em 20, com aluguel e posição da moto', async () => {
    const alerts = { create: jest.fn().mockResolvedValue({}) };
    const prisma = { vehicle: { findUnique: jest.fn().mockResolvedValue({ lat: -23.5, lng: -46.6 }) }, rental: { findFirst: jest.fn() } };
    const l = new AlertsListeners(alerts as never, prisma as never, { publish: jest.fn(), subscribe: jest.fn() } as never);
    await l.onZoneSpeedExceeded({ vehicleId: VEHICLE, rentalId: 'r1', speedLimitKmh: 6, speedKmh: 14.2, ts: '2026-10-27T12:00:06.000Z' });
    await l.onZoneSpeedExceeded({ vehicleId: VEHICLE, speedLimitKmh: 20, speedKmh: 26, ts: '2026-10-27T12:01:00.000Z' });
    expect(alerts.create).toHaveBeenNthCalledWith(1, {
      type: 'zone_speed_exceeded', priority: 'high', message: 'Acima do limite da zona (6 km/h): o rastreador só relé não reduz a velocidade.', vehicleId: VEHICLE, rentalId: 'r1', lat: -23.5, lng: -46.6,
    });
    expect(alerts.create).toHaveBeenNthCalledWith(2, expect.objectContaining({ type: 'zone_speed_exceeded', priority: 'medium', rentalId: undefined }));
  });
});

describe('speed_limiter_noncompliant pelo teto legal (auditoria 4, item 3)', () => {
  it('acima de 32 km/h → alerta high com aluguel e posição', async () => {
    const alerts = { create: jest.fn().mockResolvedValue({}) };
    const prisma = { vehicle: { findUnique: jest.fn().mockResolvedValue({ lat: -23.5, lng: -46.6 }) }, rental: { findFirst: jest.fn() } };
    const l = new AlertsListeners(alerts as never, prisma as never, { publish: jest.fn(), subscribe: jest.fn() } as never);
    await l.onSpeedCeilingExceeded({ vehicleId: VEHICLE, rentalId: 'r1', speedKmh: 41.2, ts: '2026-10-27T12:00:06.000Z' });
    expect(alerts.create).toHaveBeenCalledWith({
      type: 'speed_limiter_noncompliant', priority: 'high', message: 'Acima de 32 km/h: limitador fora da norma', vehicleId: VEHICLE, rentalId: 'r1', lat: -23.5, lng: -46.6,
    });
  });
});

describe('command_failed (painel de bancada, L1)', () => {
  const make = () => {
    const alerts = { create: jest.fn().mockResolvedValue({}) };
    const l = new AlertsListeners(alerts as never, { vehicle: { findUnique: jest.fn() }, rental: { findFirst: jest.fn() } } as never, { publish: jest.fn(), subscribe: jest.fn() } as never);
    return { alerts, l };
  };
  const ev = (over: Record<string, unknown>) => ({ commandId: 'c1', vehicleId: VEHICLE, type: 'lock', status: 'failed', payload: {}, ...over }) as never;

  it('comando substituído por um mais novo (superseded) não é falha: nenhum alerta', async () => {
    const { alerts, l } = make();
    await l.onCommandChanged(ev({ reason: 'superseded' }));
    expect(alerts.create).not.toHaveBeenCalled();
  });

  it('falha real abre alerta com o motivo em português (sem "sem motivo" cru)', async () => {
    const { alerts, l } = make();
    await l.onCommandChanged(ev({ reason: 'did_not_stop' }));
    await l.onCommandChanged(ev({ type: 'unlock', reason: 'timeout' }));
    await l.onCommandChanged(ev({ type: 'stolen_mode', reason: undefined }));
    expect(alerts.create).toHaveBeenNthCalledWith(1, { type: 'command_failed', priority: 'high', message: 'Bloqueio falhou: a moto não parou.', vehicleId: VEHICLE });
    expect(alerts.create).toHaveBeenNthCalledWith(2, { type: 'command_failed', priority: 'medium', message: 'Desbloqueio falhou: sem resposta da moto.', vehicleId: VEHICLE });
    expect(alerts.create).toHaveBeenNthCalledWith(3, { type: 'command_failed', priority: 'medium', message: 'Modo roubada falhou.', vehicleId: VEHICLE });
  });

  it('confirmado não abre alerta', async () => {
    const { alerts, l } = make();
    await l.onCommandChanged(ev({ status: 'confirmed' }));
    expect(alerts.create).not.toHaveBeenCalled();
  });
});
