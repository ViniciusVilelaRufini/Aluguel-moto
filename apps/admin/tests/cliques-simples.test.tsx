import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ALERT_LOCK_TYPES, COMMAND_REASONS, canLockFromAlert } from '@/lib/quick-actions';
import { homeFor, menuFor, MENU } from '@/lib/permissions';
import type { S } from '@/lib/types';

/** Cliques simples no dia a dia (spec 2026-12-29). */

const vehicle: S<'Vehicle'> = {
  id: 'v1', code: 'VLT-0059', model: 'Volti Flash', status: 'rented', lat: -23.5, lng: -46.6, batteryPct: 82, batteryKnown: true,
  estimatedRangeKm: 40, speedLimitKmh: 32, online: true, locked: false, lastSeenAt: new Date().toISOString(), positionAt: new Date().toISOString(),
  speedKmh: 0, trackerControlMode: 'relay_only', currentRentalId: '44444444-4444-4444-8444-444444444444',
};
const alert = (over: Partial<S<'Alert'>> = {}): S<'Alert'> => ({
  id: 'a1', type: 'movement_without_rental', priority: 'high', status: 'open', message: 'x', vehicleId: 'v1', vehicleCode: 'VLT-0059', createdAt: new Date().toISOString(), ...over,
} as S<'Alert'>);
const state: { detail: S<'Vehicle'>; groups: string[]; alerts: S<'Alert'>[] } = { detail: vehicle, groups: ['admin'], alerts: [] };

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ groups: state.groups, me: { id: 'me' } }) }));
vi.mock('@/lib/realtime', () => ({ useRealtime: () => ({ vehicles: [state.detail] }), useRealtimeEvent: () => {} }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace() {}, push() {} }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/alerts' }));
vi.mock('@tanstack/react-query', async (orig) => {
  const real = await orig<typeof import('@tanstack/react-query')>();
  return {
    ...real,
    useQuery: (o: { queryKey: unknown[] }) => ({ data: o.queryKey[0] === 'vehicle' ? state.detail : o.queryKey[0] === 'alerts' ? { items: state.alerts } : undefined, isLoading: false, error: null }),
    useQueryClient: () => ({ invalidateQueries() {}, setQueryData() {} }),
    useMutation: () => ({ mutateAsync: async () => ({}), mutate() {}, isPending: false, error: null }),
  };
});

const sheet = async () => {
  const { VehicleSheet } = await import('@/components/VehicleSheet');
  return renderToStaticMarkup(<VehicleSheet vehicleId="v1" onClose={() => {}} onReplay={() => {}} replayActive={false} />);
};
/** Trecho de um `<details data-testid=...>` até o fechamento (não há details aninhados do mesmo nível). */
const inside = (html: string, testId: string) => {
  const from = html.indexOf(`data-testid="${testId}"`);
  expect(from, testId).toBeGreaterThan(-1);
  return html.slice(from, html.indexOf('</details>', from));
};

describe('ficha da moto: o essencial em cima, o resto recolhido', () => {
  beforeEach(() => { state.detail = vehicle; state.groups = ['admin']; });

  it('estado da trava e botões vêm antes de "Mais ações" e "Detalhes técnicos"', async () => {
    const html = await sheet();
    const order = ['data-testid="vehicle-lock-state"', 'data-testid="cmd-lock"', 'data-testid="cmd-unlock"', 'data-testid="replay-toggle"', 'data-testid="more-actions"', 'data-testid="technical-details"'].map((x) => html.indexOf(x));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain('Destravada');
  });

  it('ações raras em "Mais ações"; dados técnicos em "Detalhes técnicos"; ambos fechados', async () => {
    const html = await sheet();
    const more = inside(html, 'more-actions');
    for (const id of ['cmd-horn', 'cmd-speed', 'cmd-stolen', 'vehicle-force-end', 'vehicle-edit']) expect(more).toContain(`data-testid="${id}"`);
    const tech = inside(html, 'technical-details');
    for (const id of ['vehicle-gps', 'tracker-mode']) expect(tech).toContain(`data-testid="${id}"`);
    expect(tech).toContain('Firmware');
    expect(html).not.toMatch(/<details[^>]* open/);
  });

  it('modo roubada ligado aparece no topo, fora do que está recolhido', async () => {
    state.detail = { ...vehicle, stolenMode: true };
    const html = await sheet();
    expect(html.indexOf('data-testid="stolen-banner"')).toBeGreaterThan(-1);
    expect(html.indexOf('data-testid="stolen-banner"')).toBeLessThan(html.indexOf('data-testid="cmd-lock"'));
  });

  it('posição velha: o aviso fica no topo', async () => {
    state.detail = { ...vehicle, positionAt: new Date(Date.now() - 6 * 60_000).toISOString() };
    const html = await sheet();
    expect(html.indexOf('data-testid="vehicle-position-stale"')).toBeLessThan(html.indexOf('data-testid="cmd-lock"'));
  });

  it('quem não envia comandos continua sem os botões', async () => {
    state.groups = ['suporte'];
    const html = await sheet();
    for (const id of ['cmd-lock', 'cmd-unlock', 'cmd-stolen', 'cmd-horn']) expect(html).not.toContain(`data-testid="${id}"`);
    expect(inside(html, 'more-actions')).toContain('data-testid="vehicle-force-end"');
  });
});

describe('motivos prontos', () => {
  it('todo comando tem motivos que o contrato aceita (3 a 500 caracteres)', () => {
    for (const type of ['lock', 'unlock', 'horn', 'speed_limit', 'stolen_mode'] as const) {
      expect(COMMAND_REASONS[type].length).toBeGreaterThan(1);
      for (const r of COMMAND_REASONS[type]) expect(r.length).toBeGreaterThanOrEqual(3);
    }
    expect(COMMAND_REASONS.lock).toEqual(['Suspeita de roubo', 'Fora da área', 'Pedido do cliente', 'Teste']);
  });
});

describe('alertas: agir na própria linha', () => {
  beforeEach(() => { state.groups = ['admin']; });

  it('Bloquear só em alerta de segurança, com moto, não resolvido e com permissão', () => {
    expect([...ALERT_LOCK_TYPES].sort()).toEqual(['forbidden_zone_entered', 'movement_without_rental', 'out_of_operation_area', 'tamper']);
    expect(canLockFromAlert(['admin'], alert())).toBe(true);
    expect(canLockFromAlert(['suporte'], alert())).toBe(false);
    expect(canLockFromAlert(['admin'], alert({ type: 'vehicle_offline' }))).toBe(false);
    expect(canLockFromAlert(['admin'], alert({ vehicleId: undefined }))).toBe(false);
    expect(canLockFromAlert(['admin'], alert({ status: 'resolved' }))).toBe(false);
  });

  const page = async (alerts: S<'Alert'>[]) => {
    state.alerts = alerts;
    const { default: AlertsPage } = await import('@/app/(panel)/alerts/page');
    return renderToStaticMarkup(<AlertsPage />);
  };

  it('linha de alerta de segurança: Bloquear, Eu resolvo e passar para outra pessoa', async () => {
    const html = await page([alert()]);
    expect(html).toContain('data-testid="alert-lock"');
    expect(html).toContain('Eu resolvo');
    expect(html).toContain('aria-label="Passar para outra pessoa"');
  });

  it('já é meu: some o "Eu resolvo"; alerta de conexão: sem Bloquear', async () => {
    const html = await page([alert({ type: 'vehicle_offline', status: 'assigned', assigneeId: 'me', assigneeName: 'Eu' })]);
    expect(html).not.toContain('Eu resolvo');
    expect(html).not.toContain('data-testid="alert-lock"');
  });
});

describe('menu em três grupos', () => {
  it('toda seção tem grupo e os grupos vêm juntos, na ordem', () => {
    const sections = MENU.map((m) => m.section);
    expect([...new Set(sections)]).toEqual(['Dia a dia', 'Cadastros', 'Administração']);
    expect(sections).toEqual([...sections].sort((a, b) => ['Dia a dia', 'Cadastros', 'Administração'].indexOf(a) - ['Dia a dia', 'Cadastros', 'Administração'].indexOf(b)));
  });

  it('a tela inicial de cada perfil não muda', () => {
    expect(homeFor(['admin'])).toBe('/fleet');
    expect(homeFor(['operacao'])).toBe('/fleet');
    expect(homeFor(['suporte'])).toBe('/fleet');
    expect(homeFor(['financeiro'])).toBe('/finance');
    expect(homeFor(['campo'])).toBeUndefined();
  });

  it('o menu lateral mostra o título de cada grupo uma vez', async () => {
    const { SideNav } = await import('@/ds/SideNav');
    const html = renderToStaticMarkup(<SideNav items={menuFor(['operacao']).map((m) => ({ value: m.href, label: m.label, icon: m.icon, section: m.section }))} />);
    expect(html.match(/nav-section/g)).toHaveLength(2);
    expect(html).toContain('Dia a dia');
    expect(html).not.toContain('Administração');
  });
});
