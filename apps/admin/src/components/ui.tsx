'use client';

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FOCUSABLE, cycleFocusIndex, dialogStack } from '@/lib/focus';
import { findDuplicate, markLeaving, pushToast, removeToast, toastDuration, type ToastItem, type ToastTone } from '@/lib/toast-queue';
import { keepPreviousData, useQuery, type QueryKey } from '@tanstack/react-query';
import { Badge } from '@/ds/Badge';
import { Button } from '@/ds/Button';
import { Icon } from '@/ds/Icon';
import { IconButton } from '@/ds/IconButton';
import { Toast } from '@/ds/Toast';
import { customerIdentity, type CustomerIdentityInput } from '@/lib/customer-label';

/* ---------- Layout ---------- */

export function Page({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div className="page" style={{ flex: 1, overflow: 'auto', padding: 28, display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0, ...style }}>{children}</div>;
}

/** O título da seção é o <h1> do cabeçalho global (layout do painel); aqui ficam só o subtítulo e as ações. */
export function PageHeader({ subtitle, children }: { subtitle?: string; children?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <div style={{ flex: 1, minWidth: 200 }}>
        {subtitle && <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{subtitle}</div>}
      </div>
      {children}
    </div>
  );
}

export function SidePanel({ children, width = 360, onClose, title, testId, label }: { children: ReactNode; width?: number; onClose?: () => void; title?: ReactNode; testId?: string; label?: string }) {
  const titleId = useId();
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const closable = !!onClose;
  // Esc fecha a ficha, mas só quando nenhum diálogo está aberto (o do topo fica com o Esc) e fora de campos de texto.
  useEffect(() => {
    if (!closable) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || dialogStack.size() > 0) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      closeRef.current?.();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [closable]);
  // Ficha aberta pelo teclado: o foco vai para a ficha (leitor de tela e Tab seguem dali), não fica na linha da tabela.
  // Ao fechar, o foco volta para quem abriu a ficha (a linha da tabela) em vez de cair no <body>.
  useEffect(() => {
    if (!closable) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = ref.current;
    el?.focus({ preventScroll: true });
    return () => {
      const a = document.activeElement;
      if ((!a || a === document.body || el?.contains(a)) && opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [closable]);
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      data-testid={testId}
      aria-label={label}
      aria-labelledby={!label && title ? titleId : undefined}
      className="side-panel panel-in"
      style={{ outline: 'none', width, flexShrink: 0, background: 'var(--surface-card)', borderLeft: '1px solid var(--border-subtle)', overflow: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      {(title || onClose) && (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div id={titleId} style={{ flex: 1, minWidth: 0 }}>{title}</div>
          {onClose && <IconButton icon="X" variant="soft" size={32} label="Fechar" onClick={onClose} />}
        </div>
      )}
      {children}
    </aside>
  );
}

/** Conteúdo de aba com a mesma entrada da troca de seção; `k` muda a cada aba para reanimar. */
export function TabPanel({ k, children, style }: { k: string; children: ReactNode; style?: CSSProperties }) {
  return <div key={k} className="section-in" style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0, ...style }}>{children}</div>;
}

export function KV({ k, v, mono }: { k: string; v: ReactNode; mono?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--ink-100)', fontSize: 14, fontWeight: 500 }}>
      <span style={{ color: 'var(--text-secondary)', flexShrink: 0, whiteSpace: 'nowrap' }}>{k}</span>
      <span style={{ fontFamily: mono ? 'var(--font-mono)' : undefined, textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{v}</span>
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <div style={{ font: 'var(--type-label)', marginBottom: 6, fontWeight: 600 }}>{children}</div>;
}

/** Conteúdo recolhido por padrão (`<details>` nativo: teclado e leitor de tela já funcionam). */
export function Disclosure({ title, testId, children }: { title: string; testId?: string; children: ReactNode }) {
  return (
    <details className="disclosure" data-testid={testId}>
      <summary><Icon name="ChevronRight" size={16} />{title}</summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '4px 0 12px' }}>{children}</div>
    </details>
  );
}

/** Estado vazio: ícone, frase que explica e, quando faz sentido, a ação que resolve. */
export function Empty({ children, icon, hint, action, compact }: { children: ReactNode; icon?: string; hint?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className="section-in" style={{ padding: compact ? 16 : '36px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
      {icon && (
        <span style={{ width: compact ? 36 : 48, height: compact ? 36 : 48, borderRadius: '50%', background: 'var(--surface-card)', boxShadow: 'var(--shadow-1)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
          <Icon name={icon} size={compact ? 18 : 22} />
        </span>
      )}
      <div style={{ font: 'var(--type-label)', color: 'var(--text-primary)' }}>{children}</div>
      {hint && <div style={{ font: 'var(--type-caption)', color: 'var(--text-secondary)', maxWidth: 360 }}>{hint}</div>}
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}

/** Bloco de carregamento com brilho (com movimento reduzido fica estático). */
export function Skeleton({ w = '100%', h = 12, r = 6, style }: { w?: number | string; h?: number | string; r?: number | string; style?: CSSProperties }) {
  return <span aria-hidden className="skeleton" style={{ display: 'block', width: w, height: h, borderRadius: r, ...style }} />;
}

/** Esqueleto de painel lateral: título, pílulas e linhas chave-valor. */
export function PanelSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Carregando" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Skeleton w={140} h={24} />
      <div style={{ display: 'flex', gap: 8 }}><Skeleton w={110} h={30} r={999} /><Skeleton w={70} h={26} /></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 6 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}><Skeleton w={90} /><Skeleton w={60 + ((i * 37) % 60)} /></div>
        ))}
      </div>
      <Skeleton h={36} r={999} style={{ marginTop: 8 }} />
    </div>
  );
}

/** Erro de consulta que sabe se refazer: o ErrorNote mostra "Tentar de novo" sozinho. */
export class RetryableError extends Error {
  constructor(cause: unknown, readonly retry: () => void) {
    super(cause instanceof Error ? cause.message : 'Algo deu errado. Tente de novo.');
  }
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  const retry = onRetry ?? (error instanceof RetryableError ? error.retry : undefined);
  return (
    <div role="alert" style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--danger-soft)', color: 'var(--danger-ink)', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <span style={{ flex: 1, minWidth: 0 }}>{error instanceof Error ? error.message : 'Algo deu errado. Tente de novo.'}</span>
      {retry && <Button size="sm" variant="ghost" icon="RefreshCw" testId="retry" onClick={retry}>Tentar de novo</Button>}
    </div>
  );
}

/** Nome do cliente com o fallback combinado: nome, e-mail real ou "Conta sem nome" + id curto discreto. */
export function CustomerName({ id, name, email, bold = true }: CustomerIdentityInput & { bold?: boolean }) {
  const { label, shortId } = customerIdentity({ id, name, email });
  return (
    <>
      <span style={{ fontWeight: bold ? 600 : undefined }}>{label}</span>
      {shortId && <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 400, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>{shortId}</span>}
    </>
  );
}

export function Initials({ name, size = 32 }: { name: string; size?: number }) {
  const t = name.split(' ').filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || '?';
  return (
    <span style={{ width: size, height: size, borderRadius: '50%', background: 'var(--sun-300)', color: 'var(--ink-900)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: size * 0.37, flexShrink: 0 }}>
      {t}
    </span>
  );
}

/* ---------- Fields ---------- */

export const fieldBox: CSSProperties = {
  width: '100%', borderRadius: 'var(--radius-md)', background: 'var(--surface-sunken)', border: '1.5px solid transparent',
  padding: '0 16px', fontFamily: 'var(--font-sans)', fontSize: 15, fontWeight: 500, color: 'var(--text-primary)', outline: 'none',
};

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ font: 'var(--type-label)', fontWeight: 600 }}>{label}</span>
      {children}
      {(error || hint) && (
        <span role={error ? 'alert' : undefined} style={{ fontSize: 12, color: error ? 'var(--danger-ink)' : 'var(--text-secondary)' }}>{error || hint}</span>
      )}
    </label>
  );
}

export function TextArea({ value, onChange, placeholder, rows = 3, testId }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; testId?: string }) {
  return <textarea className="field" data-testid={testId} rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} style={{ ...fieldBox, padding: '12px 16px', resize: 'vertical' }} />;
}

export function Select<T extends string>({ value, onChange, options, testId }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; testId?: string }) {
  return (
    <select className="field" data-testid={testId} value={value} onChange={(e) => onChange(e.target.value as T)} style={{ ...fieldBox, height: 48 }}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function TextInput({ value, onChange, type = 'text', placeholder, testId, min, max, step, readOnly, disabled }: { value: string | number; onChange?: (v: string) => void; type?: string; placeholder?: string; testId?: string; min?: number; max?: number; step?: number; readOnly?: boolean; disabled?: boolean }) {
  return <input className="field" data-testid={testId} type={type} value={value} min={min} max={max} step={step} placeholder={placeholder} readOnly={readOnly} disabled={disabled} aria-readonly={readOnly || undefined}
    onChange={(e) => onChange?.(e.target.value)} style={{ ...fieldBox, height: 48, ...(readOnly || disabled ? { color: 'var(--text-secondary)', cursor: 'not-allowed' } : {}) }} />;
}

/** Campo numérico compacto para tabelas de preço (estilo `PricingView`). */
export function MiniInput({ value, onChange, width = 110, align = 'right', label, error }: { value: string; onChange: (v: string) => void; width?: number | string; align?: 'left' | 'right'; label?: string; error?: string }) {
  const errId = useId();
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 4, alignItems: align === 'right' ? 'flex-end' : 'flex-start', width: typeof width === 'string' ? width : undefined, minWidth: 0 }}>
      <input className="field-mini" aria-label={label} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined} value={value} onChange={(e) => onChange(e.target.value)}
        style={{ width, maxWidth: '100%', height: 34, padding: '0 10px', borderRadius: 'var(--radius-sm)', border: `1px solid ${error ? 'var(--danger)' : 'var(--border-subtle)'}`, background: 'var(--ink-50)', font: '500 13px/1 var(--font-mono)', textAlign: align, color: 'var(--text-primary)' }} />
      {error && <span id={errId} style={{ fontSize: 11, color: 'var(--danger-ink)', fontWeight: 600 }}>{error}</span>}
    </span>
  );
}

/* ---------- Dialog ---------- */

/**
 * Diálogo modal: entra com fade do scrim e "pop" curto do cartão, prende o foco (Tab/Shift+Tab),
 * foca o primeiro campo ao abrir, devolve o foco a quem abriu ao fechar e só o do topo responde ao Esc.
 */
export function Modal({ open, title, children, actions, onClose, width = 440, testId }: { open: boolean; title: string; children: ReactNode; actions?: ReactNode; onClose: () => void; width?: number | string; testId?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const id = Symbol('dialog');
    dialogStack.push(id);
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    const first = el?.querySelector<HTMLElement>('input:not([disabled]),textarea:not([disabled]),select:not([disabled])') ?? el;
    first?.focus({ preventScroll: true });
    const h = (e: KeyboardEvent) => {
      if (!dialogStack.isTop(id) || !el) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => x.offsetParent !== null);
      // Conteúdo assíncrono ainda sem itens focáveis: o foco fica no diálogo em vez de escapar.
      if (items.length === 0) { e.preventDefault(); el.focus({ preventScroll: true }); return; }
      const idx = items.indexOf(document.activeElement as HTMLElement);
      // O ciclo é sempre manual (não só nas bordas): conteúdo que carrega e muda a ordem nativa não deixa o foco escapar.
      e.preventDefault();
      items[cycleFocusIndex(items.length, idx, e.shiftKey)].focus();
    };
    window.addEventListener('keydown', h);
    return () => {
      window.removeEventListener('keydown', h);
      dialogStack.remove(id);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'var(--surface-scrim)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, animation: 'vt-scrim-in var(--dur-base) var(--ease-out) backwards' }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid={testId} onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: width, maxHeight: '90vh', overflow: 'auto', background: 'var(--surface-card)', borderRadius: 'var(--radius-xl)', padding: 24, boxShadow: 'var(--shadow-2)', display: 'flex', flexDirection: 'column', gap: 14, outline: 'none',
          animation: 'vt-dialog-in var(--dur-slow) var(--ease-screen) backwards' }}>
        <h2 id={titleId} style={{ font: 'var(--type-heading)', letterSpacing: 'var(--ls-tight)', margin: 0 }}>{title}</h2>
        {children}
        {actions && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4, flexWrap: 'wrap' }}>{actions}</div>}
      </div>
    </div>
  );
}

/** Erro de validação já exibido junto ao campo: o ReasonDialog mantém o diálogo aberto sem repetir a mensagem. */
export class FieldError extends Error {}

/** Ação com motivo obrigatório e confirmação explícita. */
export function ReasonDialog({
  open, title, description, confirmLabel, cancelLabel = 'Cancelar', danger, minLength = 3, reasons, onClose, onConfirm, children, testId,
}: {
  /** Motivos prontos: um clique preenche o campo, que continua editável. */
  reasons?: string[];
  open: boolean; title: string; description?: ReactNode; confirmLabel: string; /** Rótulo de fechar sem confirmar; use "Voltar" quando a confirmação também começa com "Cancelar". */ cancelLabel?: string; danger?: boolean; minLength?: number;
  onClose: () => void; onConfirm: (reason: string) => Promise<void>; children?: ReactNode; testId?: string;
}) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (open) { setReason(''); setTouched(false); setError(null); }
  }, [open]);
  const invalid = reason.trim().length < minLength;
  return (
    <Modal open={open} title={title} onClose={onClose} testId={testId}
      actions={<>
        <Button variant="ghost" size="sm" onClick={onClose}>{cancelLabel}</Button>
        <Button size="sm" variant={danger ? 'danger' : 'dark'} testId="confirm-action" disabled={busy}
          onClick={async () => {
            setTouched(true);
            if (invalid) return;
            setBusy(true); setError(null);
            try { await onConfirm(reason.trim()); onClose(); } catch (e) { if (!(e instanceof FieldError)) setError(e); } finally { setBusy(false); }
          }}>{busy ? 'Enviando...' : confirmLabel}</Button>
      </>}>
      {description && <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{description}</div>}
      {children}
      {reasons && (
        <div role="group" aria-label="Motivos prontos" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {reasons.map((r) => (
            <button key={r} type="button" className="reason-chip" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>
          ))}
        </div>
      )}
      <Field label="Motivo" error={touched && invalid ? 'Informe o motivo (mínimo de 3 caracteres)' : undefined} hint="Fica registrado na auditoria.">
        <TextArea testId="reason-input" value={reason} onChange={setReason} placeholder={reasons ? 'Escolha acima ou escreva o motivo' : 'Descreva o motivo'} />
      </Field>
      <ErrorNote error={error} />
    </Modal>
  );
}

/* ---------- Toast ---------- */

const ToastCtx = createContext<(msg: string, tone?: ToastTone) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

/**
 * Pilha de toasts (até 3) no rodapé central: entram com vt-toast-in, saem com vt-toast-out,
 * erros ficam mais tempo e têm `role=alert`; os demais são anunciados educadamente (aria-live).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const exits = useRef(new Set<ReturnType<typeof setTimeout>>());
  const listRef = useRef(list);
  listRef.current = list;
  const dismiss = useCallback((id: number) => {
    setList((l) => markLeaving(l, id));
    const h = setTimeout(() => { exits.current.delete(h); setList((l) => removeToast(l, id)); }, 220);
    exits.current.add(h);
  }, []);
  const arm = useCallback((id: number, tone: ToastTone) => {
    const old = timers.current.get(id);
    if (old) clearTimeout(old);
    timers.current.set(id, setTimeout(() => { timers.current.delete(id); dismiss(id); }, toastDuration(tone)));
  }, [dismiss]);
  const show = useCallback((msg: string, tone: ToastTone = 'success') => {
    // Mensagem repetida: mesmo item (mesma chave, sem remontar), só renova o tempo.
    const dup = findDuplicate(listRef.current, msg, tone);
    if (dup) { arm(dup.id, tone); return; }
    const id = ++seq.current;
    setList((l) => pushToast(l, { id, msg, tone }));
    arm(id, tone);
  }, [arm]);
  // Itens marcados para sair pelo limite da pilha são removidos depois da animação.
  useEffect(() => {
    const leaving = list.filter((t) => t.leaving);
    if (leaving.length === 0) return;
    const h = setTimeout(() => setList((l) => l.filter((t) => !t.leaving)), 220);
    return () => clearTimeout(h);
  }, [list]);
  useEffect(() => {
    const t = timers.current;
    const e = exits.current;
    return () => { t.forEach(clearTimeout); t.clear(); e.forEach(clearTimeout); e.clear(); };
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite" style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 90, display: 'flex', flexDirection: 'column-reverse', gap: 8, alignItems: 'center', pointerEvents: 'none', width: 'min(420px, calc(100vw - 32px))' }}>
        {[...list].reverse().map((t) => (
          <div key={t.id} role={t.tone === 'danger' ? 'alert' : undefined} style={{ width: '100%', pointerEvents: 'auto', animation: t.leaving ? 'vt-toast-out 200ms var(--ease-out) forwards' : 'vt-toast-in var(--dur-slow) var(--ease-spring) backwards' }}>
            <Toast tone={t.tone} action="Fechar" onAction={() => dismiss(t.id)}>{t.msg}</Toast>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Tabela com paginação por cursor ---------- */

const PIN_STYLE: CSSProperties = { position: 'sticky', right: 0, zIndex: 1, boxShadow: '-8px 0 8px -8px rgba(0,0,0,.18)' };

export interface Column<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  mono?: boolean;
  width?: number | string;
  /** Texto longo: quebra em várias linhas (largura mínima de 160 px) em vez de alargar a tabela. */
  wrap?: boolean;
  /** Fixa a coluna à direita ao rolar na horizontal (ações sempre visíveis em telas estreitas). */
  pin?: boolean;
  render?: (row: T) => ReactNode;
}

export interface Pager {
  page: number;
  hasNext: boolean;
  onNext: () => void;
  onPrev: () => void;
  loading?: boolean;
  /** A consulta falhou: a tabela não mostra o estado vazio (o erro aparece com "Tentar de novo"). */
  failed?: boolean;
}

/** Classe do contêiner de rolagem: cabeçalho fixo (`sticky`) só enquanto a tabela cabe; ao transbordar, rola na horizontal com sombras nas bordas. */
export function tableScrollClass(sticky?: boolean, overflowing?: boolean): string {
  return ['table-scroll', sticky ? 'table-sticky' : '', overflowing ? 'table-overflow' : ''].filter(Boolean).join(' ');
}

/** Avisa `onChange` quando o contêiner passa a transbordar na horizontal (e o contrário); devolve a função que para de observar. */
export function watchOverflow(el: HTMLElement, onChange: (overflowing: boolean) => void): () => void {
  const check = () => onChange(el.scrollWidth > el.clientWidth + 1);
  check();
  if (typeof ResizeObserver === 'undefined') return () => {};
  const ro = new ResizeObserver(check);
  ro.observe(el);
  const t = el.firstElementChild;
  if (t) ro.observe(t);
  return () => ro.disconnect();
}

export function DataTable<T extends object>({
  columns, rows, rowKey = 'id', selectedKey, onRowClick, dense, loading, empty = 'Nada por aqui ainda.', emptyIcon = 'Search', emptyHint, emptyAction, pager, testId, rowClassName, label, sticky,
}: {
  columns: Column<T>[]; rows: T[]; rowKey?: string; selectedKey?: string | null; onRowClick?: (r: T) => void;
  dense?: boolean; loading?: boolean; empty?: ReactNode; emptyIcon?: string; emptyHint?: ReactNode; emptyAction?: ReactNode; pager?: Pager; testId?: string;
  /** Classe extra por linha (ex.: destaque de linha recém-chegada). */
  rowClassName?: (r: T) => string | undefined;
  label?: string;
  /** Cabeçalho fixo ao rolar a página (listas de página inteira cujas colunas cabem na largura). */
  sticky?: boolean;
}) {
  const pad = dense ? '8px 12px' : '12px 16px';
  const get = (r: T, k: string) => (r as Record<string, unknown>)[k];
  const skeleton = loading && rows.length === 0;
  const refetching = !!pager?.loading && rows.length > 0;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    return watchOverflow(el, setOverflowing);
  }, [columns.length, rows.length]);
  return (
    <div data-testid={testId} className="dt" style={{ background: 'var(--surface-card)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-subtle)' }}>
      <div ref={scrollRef} className={tableScrollClass(sticky, overflowing)} data-overflowing={overflowing || undefined} tabIndex={overflowing ? 0 : undefined} role={overflowing ? 'region' : undefined} aria-label={overflowing ? `${label ?? 'Tabela'} (role para o lado para ver mais colunas)` : undefined}>
        <table aria-label={label} aria-busy={skeleton || refetching || undefined} style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: 14, fontWeight: 500 }}>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" style={{ textAlign: c.align ?? 'left', padding: pad, fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', background: 'var(--ink-50)', borderBottom: '1px solid var(--border-subtle)', whiteSpace: 'nowrap', width: c.width, ...(c.pin ? PIN_STYLE : null) }}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody style={{ opacity: refetching ? 0.55 : 1, transition: 'opacity var(--dur-base) var(--ease-out)' }}>
            {skeleton && Array.from({ length: dense ? 3 : 5 }).map((_, i) => (
              <tr key={'sk-' + i} aria-hidden>
                {columns.map((c, j) => (
                  <td key={c.key} data-label={c.label || undefined} style={{ padding: pad, borderBottom: '1px solid var(--ink-100)' }}>
                    <Skeleton w={c.label ? (50 + ((i * 17 + j * 23) % 40)) + '%' : 64} h={dense ? 10 : 12} style={{ marginLeft: c.align === 'right' ? 'auto' : undefined }} />
                  </td>
                ))}
              </tr>
            ))}
            {rows.map((r, i) => {
              const k = String(get(r, rowKey) ?? i);
              const sel = k === selectedKey;
              const extra = rowClassName?.(r);
              const cls = ['dt-row', onRowClick ? 'dt-click' : '', extra ?? ''].filter(Boolean).join(' ');
              return (
                <tr key={k} data-testid="row" className={cls} data-selected={sel || undefined}
                  aria-selected={onRowClick ? sel : undefined} tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  onKeyDown={onRowClick ? (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onRowClick(r); } } : undefined}>
                  {columns.map((c) => (
                    <td key={c.key} data-label={c.label || undefined} style={{ padding: pad, textAlign: c.align ?? 'left', borderBottom: i < rows.length - 1 ? '1px solid var(--ink-100)' : 0, font: c.mono ? '500 13px/1.3 var(--font-mono)' : undefined, whiteSpace: c.wrap ? 'normal' : 'nowrap', minWidth: c.wrap ? 160 : undefined, ...(c.pin ? { ...PIN_STYLE, background: 'var(--surface-card)' } : null) }}>
                      {c.render ? c.render(r) : (get(r, c.key) as ReactNode)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {skeleton && <span role="status" className="sr-only">Carregando</span>}
      {!loading && !pager?.failed && rows.length === 0 && <Empty icon={emptyIcon} hint={emptyHint} action={emptyAction} compact={dense}>{empty}</Empty>}
      {pager && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, padding: '8px 12px', borderTop: '1px solid var(--ink-100)' }}>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)', marginRight: 'auto' }}>Página {pager.page + 1}</span>
          <Button size="sm" variant="ghost" icon="ChevronLeft" disabled={pager.page === 0 || pager.loading} onClick={pager.onPrev} testId="page-prev">Anterior</Button>
          <Button size="sm" variant="ghost" iconRight="ChevronRight" disabled={!pager.hasNext || pager.loading} onClick={pager.onNext} testId="page-next">Próxima</Button>
        </div>
      )}
    </div>
  );
}

interface Paged<T> { items: T[]; nextCursor?: string }

/** Paginação por cursor no servidor: guarda a pilha de cursores e busca uma página por vez. */
export function usePagedQuery<T>(key: QueryKey, fetchPage: (cursor?: string) => Promise<Paged<T>>, enabled = true) {
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const keyStr = JSON.stringify(key);
  useEffect(() => setCursors([undefined]), [keyStr]);
  const page = cursors.length - 1;
  const cursor = cursors[page];
  const q = useQuery({
    queryKey: [...key, cursor ?? 'first'],
    queryFn: () => fetchPage(cursor),
    // P2-9: a página anterior fica na tela só enquanto a próxima carrega (mesma lista); ao trocar de aba ou filtro, não —
    // senão a aba nova mostrava por um instante os itens da anterior.
    placeholderData: (prev, prevQuery) => (prevQuery && JSON.stringify(prevQuery.queryKey.slice(0, -1)) === keyStr ? keepPreviousData(prev) : undefined),
    enabled,
  });
  const pager: Pager = useMemo(() => ({
    page,
    hasNext: !!q.data?.nextCursor,
    loading: q.isFetching,
    failed: q.isError,
    onNext: () => q.data?.nextCursor && setCursors((c) => [...c, q.data!.nextCursor]),
    onPrev: () => setCursors((c) => (c.length > 1 ? c.slice(0, -1) : c)),
  }), [page, q.data, q.isFetching, q.isError]);
  const { refetch } = q;
  const error = useMemo(() => (q.error ? new RetryableError(q.error, () => { void refetch(); }) : null), [q.error, refetch]);
  return { rows: q.data?.items ?? [], loading: q.isLoading, error, pager, refetch };
}

/* ---------- Pequenos ---------- */

export function Pill({ children, tone = 'neutral', icon }: { children: ReactNode; tone?: 'neutral' | 'success' | 'danger' | 'warning' | 'info' | 'dark'; icon?: string }) {
  return <Badge size="sm" tone={tone} icon={icon}>{children}</Badge>;
}

export function LinkBtn({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} style={{ fontWeight: 600, color: 'var(--text-link)', textDecoration: 'none' }}>{children}</a>;
}

export { Icon };
