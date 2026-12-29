'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { can, canOpen, paymentHref } from '@/lib/permissions';
import { PRIORITY_LABEL, PRIORITY_ORDER, priorityTone } from '@/lib/status';
import { timeAgo } from '@/lib/format';
import { ALERT_TYPE } from '@/lib/labels';
import { assignToast, criticalBanner, pickAssignee } from '@/lib/fleet-copy';
import { useRealtimeEvent } from '@/lib/realtime';
import type { S } from '@/lib/types';
import { DataTable, ErrorNote, Field, Modal, Page, PageHeader, Pill, ReasonDialog, Select, usePagedQuery, useToast } from '@/components/ui';
import { Alert } from '@/ds/Alert';
import { Badge } from '@/ds/Badge';
import { Icon } from '@/ds/Icon';
import { Button } from '@/ds/Button';
import { SegmentedControl } from '@/ds/SegmentedControl';

import { ALERT_RESOLUTIONS, canLockFromAlert } from '@/lib/quick-actions';
import { QuickLockDialog } from '@/components/QuickLockDialog';

const TYPE_INFO = ALERT_TYPE;

type Tab = 'open' | 'assigned' | 'resolved';
const TABS: { value: Tab; label: string }[] = [
  { value: 'open', label: 'Abertos' },
  { value: 'assigned', label: 'Atribuídos' },
  { value: 'resolved', label: 'Resolvidos' },
];

export default function AlertsPage() {
  const { groups, me } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('open');
  const [resolving, setResolving] = useState<S<'Alert'> | null>(null);
  const [locking, setLocking] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<S<'Alert'> | null>(null);
  const canManage = can(groups, 'alert.manage');
  // Task 14: o financeiro resolve os alertas de pagamento (atribuir exige a lista da equipe, que ele não lê).
  const canResolve = can(groups, 'alert.resolve');
  const canSeeDepots = canOpen(groups, 'depots');
  // Alertas de estoque (`battery_stock_low`) vêm sem moto: o galpão é o contexto.
  const depotsQ = useQuery({ queryKey: ['depots', 'all'], queryFn: () => unwrap(api.GET('/depots', { params: { query: { includeInactive: true } } })) });
  const depotNames = useMemo(() => new Map((depotsQ.data?.items ?? []).map((d) => [d.id, d.name])), [depotsQ.data]);
  // Alertas que chegaram pelo tempo real nesta visita piscam em coral ao entrar na fila.
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  useRealtimeEvent('alert.created', (p) => setFresh((s) => new Set(s).add(p.alertId)));

  const { rows, loading, error, pager } = usePagedQuery<S<'Alert'>>(['alerts', tab], (cursor) =>
    unwrap(api.GET('/alerts', { params: { query: { status: tab, limit: 20, cursor } } })),
  );
  const sorted = useMemo(() => [...rows].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || b.createdAt.localeCompare(a.createdAt)), [rows]);
  const criticalRows = tab === 'open' ? sorted.filter((a) => a.priority === 'critical') : [];
  const critical = criticalRows.length;

  const assign = useMutation({
    mutationFn: ({ id, assigneeId }: { id: string; assigneeId: string; name?: string }) => unwrap(api.POST('/alerts/{id}/assign', { params: { path: { id } }, body: { assigneeId } })),
    onSuccess: (_a, v) => { toast(assignToast(v.assigneeId, me?.id, v.name)); qc.invalidateQueries({ queryKey: ['alerts'] }); setAssigning(null); },
  });

  return (
    <Page>
      <PageHeader subtitle="Gerados pelo rastreador e pelas regras de área">
        <SegmentedControl options={TABS} value={tab} onChange={setTab} style={{ width: 340 }} />
      </PageHeader>
      {critical > 0 && (
        <Alert tone="danger" title={`${critical} ${critical === 1 ? 'alerta crítico' : 'alertas críticos'}`} icon="Siren">{criticalBanner(criticalRows.map((a) => a.type))}</Alert>
      )}
      <ErrorNote error={error} />
      <div className="stack-cells"><DataTable
        testId="alerts-table" sticky
        rows={sorted}
        loading={loading}
        pager={pager}
        label="Fila de alertas"
        rowClassName={(r) => (fresh.has(r.id) ? 'row-new' : undefined)}
        empty={tab === 'open' ? 'Nenhum alerta aberto' : tab === 'assigned' ? 'Nenhum alerta atribuído' : 'Nenhum alerta resolvido ainda'}
        emptyIcon={tab === 'open' ? 'CircleCheck' : 'Siren'}
        emptyHint={tab === 'open' ? 'A frota está em ordem. Alertas novos aparecem aqui na hora.' : undefined}
        columns={[
          { key: 'priority', label: 'Nível', render: (r) => <Badge size="sm" tone={priorityTone(r.priority)} icon={TYPE_INFO[r.type]?.[1] ?? 'Info'}>{PRIORITY_LABEL[r.priority]}</Badge> },
          { key: 'type', label: 'Alerta', render: (r) => (
            <div>
              <div style={{ fontWeight: 600, whiteSpace: 'normal' }}>{TYPE_INFO[r.type]?.[0] ?? r.type}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'normal', maxWidth: 420 }}>{r.message}{r.assigneeName ? ` · ${r.assigneeName}` : ''}</div>
            </div>
          ) },
          // Moto (rastreador), galpão (estoque de baterias) ou pagamento (financeiro) na mesma coluna: cabe em 1366 px com as ações.
          { key: 'vehicleCode', label: 'Referência', render: (r) => {
            if (r.vehicleCode) return <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}>{r.vehicleCode}</span>;
            if (r.paymentId) {
              const href = paymentHref(groups, r.paymentId);
              return href ? <Link href={href} data-testid="alert-payment-link" style={{ color: 'var(--text-primary)', textDecoration: 'underline', textUnderlineOffset: 3 }}>Ver pagamento</Link> : 'Pagamento';
            }
            if (!r.depotId) return '—';
            const name = depotNames.get(r.depotId) ?? 'Galpão';
            return canSeeDepots ? <Link href={`/galpoes?depot=${r.depotId}`} data-testid="alert-depot-link" style={{ color: 'var(--text-primary)', textDecoration: 'underline', textUnderlineOffset: 3 }}>{name}</Link> : name;
          } },
          { key: 'createdAt', label: 'Quando', align: 'right', render: (r) => timeAgo(r.createdAt) },
          { key: 'a', label: '', align: 'right', render: (r) => r.status === 'resolved' ? <Pill>Resolvido</Pill> : (
            <div className="alert-actions" style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
              {r.vehicleId && <Button size="sm" variant="secondary" style={{ color: 'var(--text-primary)', borderColor: 'var(--border-strong)' }} onClick={() => router.push(`/fleet?vehicle=${r.vehicleId}`)}>Ver no mapa</Button>}
              {canLockFromAlert(groups, r) && <Button size="sm" variant="danger" testId="alert-lock" onClick={() => setLocking(r.vehicleId!)}>Bloquear</Button>}
              {canManage && me?.id && r.assigneeId !== me.id && <Button size="sm" variant="secondary" style={{ color: 'var(--text-primary)', borderColor: 'var(--border-strong)' }} testId="alert-take" disabled={assign.isPending} onClick={() => assign.mutate({ id: r.id, assigneeId: me.id })}>Eu resolvo</Button>}
              {canManage && <button type="button" className="icon-btn" aria-label="Passar para outra pessoa" title="Passar para outra pessoa" data-testid="alert-assign" onClick={() => setAssigning(r)}><Icon name="UserPlus" size={16} /></button>}
              {canResolve && <Button size="sm" variant="dark" onClick={() => setResolving(r)}>Resolver</Button>}
            </div>
          ) },
        ]}
      /></div>
      {locking && <QuickLockDialog vehicleId={locking} onClose={() => setLocking(null)} />}
      {assigning && <AssignModal alert={assigning} meId={me?.id} busy={assign.isPending} error={assign.error} onClose={() => { assign.reset(); setAssigning(null); }} onAssign={(assigneeId, name) => assign.mutate({ id: assigning.id, assigneeId, name })} />}
      <ReasonDialog
        open={!!resolving}
        title="Resolver alerta"
        description={resolving ? `${TYPE_INFO[resolving.type]?.[0] ?? resolving.type}${resolving.vehicleCode ? ` · ${resolving.vehicleCode}` : ''}${resolving.depotId && depotNames.get(resolving.depotId) ? ` · ${depotNames.get(resolving.depotId)}` : ''}` : undefined}
        reasons={ALERT_RESOLUTIONS}
        confirmLabel="Resolver"
        onClose={() => setResolving(null)}
        onConfirm={async (resolution) => {
          await unwrap(api.POST('/alerts/{id}/resolve', { params: { path: { id: resolving!.id } }, body: { resolution } }));
          toast('Alerta resolvido');
          qc.invalidateQueries({ queryKey: ['alerts'] });
        }}
      />
    </Page>
  );
}

/** Escolhe quem assume o alerta (lista de usuários internos ativos; padrão: quem está logado). */
function AssignModal({ alert, meId, busy, error, onClose, onAssign }: { alert: S<'Alert'>; meId?: string; busy: boolean; error?: unknown; onClose: () => void; onAssign: (assigneeId: string, name: string) => void }) {
  // Carrega todas as páginas de usuários ativos (a lista é paginada por cursor).
  const staff = useQuery({
    queryKey: ['staff-assignees'],
    queryFn: async () => {
      const all: S<'StaffUser'>[] = [];
      let cursor: string | undefined;
      do {
        const page = await unwrap(api.GET('/staff', { params: { query: { active: true, limit: 100, cursor } } }));
        all.push(...page.items);
        cursor = page.nextCursor;
      } while (cursor && all.length < 2000);
      return all;
    },
  });
  const people = staff.data ?? [];
  const [pick, setPick] = useState<string>('');
  const value = pickAssignee(people, meId, pick);
  const chosen = people.find((x) => x.id === value);
  // Trava síncrona: isPending só vira true no próximo render, então um duplo clique rápido passaria duas vezes.
  const lock = useRef(false);
  useEffect(() => { if (!busy) lock.current = false; }, [busy]);
  const submit = () => {
    if (!chosen || lock.current) return;
    lock.current = true;
    onAssign(chosen.id, chosen.name);
  };
  return (
    <Modal open title="Atribuir alerta" onClose={onClose} testId="assign-dialog"
      actions={<>
        <Button size="sm" variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button size="sm" variant="dark" testId="assign-confirm" disabled={busy || !chosen} ariaBusy={busy} onClick={submit}>{busy ? 'Atribuindo...' : 'Atribuir'}</Button>
      </>}>
      <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{TYPE_INFO[alert.type]?.[0] ?? alert.type}{alert.vehicleCode ? ` · ${alert.vehicleCode}` : ''}</div>
      <ErrorNote error={staff.error} />
      <ErrorNote error={error} />
      <Field label="Responsável">
        <Select testId="assign-select" value={value} onChange={setPick} options={people.map((x) => ({ value: x.id, label: x.id === meId ? `${x.name} (você)` : x.name }))} />
      </Field>
    </Modal>
  );
}
