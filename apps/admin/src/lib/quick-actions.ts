import { can } from './permissions';
import type { CommandType, S, StaffGroup } from './types';

/** Motivos prontos por comando: um clique preenche o campo (o motivo continua obrigatório, editável e auditado). */
export const COMMAND_REASONS: Record<CommandType, string[]> = {
  lock: ['Suspeita de roubo', 'Fora da área', 'Pedido do cliente', 'Teste'],
  unlock: ['Pedido do cliente', 'Problema resolvido', 'Manutenção', 'Teste'],
  horn: ['Localizar a moto', 'Teste'],
  speed_limit: ['Segurança do cliente', 'Área de pedestres', 'Teste'],
  stolen_mode: ['Cliente avisou o roubo', 'Moto recuperada', 'Teste'],
};

export const ALERT_RESOLUTIONS = ['Verificado, tudo certo', 'Alarme falso', 'Moto recolhida', 'Equipe foi ao local'];

/** Alertas de segurança em que bloquear a moto é a resposta provável. Nos demais (sem sinal, bateria, queda) o botão atrapalharia. */
export const ALERT_LOCK_TYPES: ReadonlySet<S<'AlertType'>> = new Set(['movement_without_rental', 'tamper', 'out_of_operation_area', 'forbidden_zone_entered']);

export function canLockFromAlert(groups: StaffGroup[], alert: S<'Alert'>): boolean {
  return can(groups, 'vehicle.command') && !!alert.vehicleId && alert.status !== 'resolved' && ALERT_LOCK_TYPES.has(alert.type);
}
