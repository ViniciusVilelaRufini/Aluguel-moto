import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Prisma, type VehicleCommand } from '@prisma/client';
import { MAX_SPEED_KMH, type CommandType } from '../../common/enums';
import { CommandChangedEvent, EV, IotCommandUpdatedEvent, type VehicleLockReflectedEvent } from '../../common/events';
import { PageQuery, pageArgs, toPage } from '../../common/pagination';
import { badRequest, notFound, ProblemException } from '../../common/problem';
import { CommandOutcome, InvalidSpeedLimitError, IOT_GATEWAY, type CommandAuthority, type CommandRequest, type IotGateway, type LockOrigin, type TrackerControlMode } from '../../ports/iot-gateway.port';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import type { Principal } from '../auth/principal';
import { CommandPayload, toVehicleCommand } from './commands.mapper';
import { reportedLockWhere } from '../vehicles/lock-precedence';

/** Status de origem aceitos para cada destino (ordem: pending < in_progress < confirmed|failed). */
const PREDECESSORS: Record<CommandOutcome['status'], VehicleCommand['status'][]> = {
  pending: ['pending'],
  in_progress: ['pending', 'in_progress'],
  confirmed: ['pending', 'in_progress', 'failed'],
  failed: ['pending', 'in_progress'],
};

/**
 * Única volta permitida (revisão Task 3, N3): a trava só-relé avisa `pending`/`offline` quando a moto cai durante a espera, e o
 * painel passa a mostrar "aguardando conexão". Só pelo `iot.command-updated` e só com o motivo `offline`; terminal nunca volta.
 */
const OFFLINE_REGRESSION: VehicleCommand['status'][] = ['pending', 'in_progress'];

/**
 * Travas de sistema que são só "estacionar" (fim de aluguel, chegada no galpão, rollback do início): não gravam origem nem
 * rebaixam uma existente. A chegada no galpão (`rental_depot_return`) também: com origem `system`, o fechamento mandaria a
 * moto para `maintenance` e o próximo início no balcão (`isLockedByStaff`) recusaria a moto. A trava pedida depois de instalar
 * um rastreador (`tracker_install`, I1) também: a moto livre fica travada e continua alugável.
 */
/** Trava pedida depois de instalar um rastreador (I1/N1). */
export const TRACKER_INSTALL_PURPOSE = 'tracker_install';
const PARKING_LOCK_PURPOSES = new Set(['rental_end', 'rental_force_end', 'rental_depot_return', 'rental_start_rollback', TRACKER_INSTALL_PURPOSE]);
/** Trava de sistema que só repete a pausa do cliente (`retryPauseLocks`). */
const CUSTOMER_LOCK_RETRY_PURPOSE = 'rental_pause';

/**
 * Autoridade do ator: cliente → `customer`; staff com admin/operacao → `staff`; demais staff (ex.: só `campo`) → `field`;
 * ator de sistema (cercas, encerramento) → `system`.
 */
export function authorityOf(actor: AuditActor): CommandAuthority {
  if ('system' in actor) return 'system';
  if (actor.pool !== 'staff') return 'customer';
  return actor.groups.some((g) => g === 'admin' || g === 'operacao') ? 'staff' : 'field';
}

/** Origem gravada por um `lock`: `null` = trava comum (campo, estacionar), que não grava origem. */
export function lockOriginOf(authority: CommandAuthority, purpose?: string): LockOrigin | null {
  if (authority === 'customer') return 'customer';
  if (authority === 'staff') return 'staff';
  if (authority === 'field') return null;
  if (purpose && PARKING_LOCK_PURPOSES.has(purpose)) return null;
  // Nova tentativa da pausa (job de sistema) repete a trava pedida pelo cliente: origem `customer`, para o cliente retomar.
  // Com `system`, a retomada era recusada como "bloqueada pela equipe" (bancada 2026-12-21). `customer` nunca rebaixa uma
  // origem staff/system já gravada (setLockOrigin).
  if (purpose === CUSTOMER_LOCK_RETRY_PURPOSE) return 'customer';
  return 'system';
}

export interface DispatchInput {
  vehicleId: string;
  type: CommandType;
  reason: string;
  speedLimitKmh?: number;
  on?: boolean;
  actor: AuditActor;
  /** Contexto interno (aluguel, tarefa de campo…), gravado em `VehicleCommand.payload`. */
  context?: Pick<CommandPayload, 'rentalId' | 'fieldTaskId' | 'purpose'>;
  /** Ação de auditoria (padrão `vehicle.command.<type>`). */
  auditAction?: string;
  /**
   * Autoridade do comando quando não é a do ator (padrão `authorityOf(actor)`). Ex.: o unlock do início do aluguel no balcão
   * é pedido pelo atendente (auditoria e `requestedBy`), mas com autoridade de cliente: trava da equipe/sistema e modo roubada
   * continuam recusando o unlock (`locked_by_staff`).
   */
  authority?: CommandAuthority;
}

/**
 * Comandos remotos: valida (limite 0..32 sem truncar), cria o `VehicleCommand`, grava o AuditLog (quem, quando, motivo)
 * e delega ao `IotGateway`. Atualizações posteriores chegam por `iot.command-updated`.
 */
@Injectable()
export class CommandsService {
  private readonly logger = new Logger('CommandsService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(IOT_GATEWAY) private readonly iot: IotGateway,
    private readonly events: EventEmitter2,
  ) {}

  private validate(input: DispatchInput): void {
    if (!input.reason || input.reason.trim().length < 3) {
      throw badRequest('Informe o motivo do comando (mínimo 3 caracteres).', [{ field: 'reason', message: 'obrigatório' }]);
    }
    if (input.type === 'speed_limit') {
      const v = input.speedLimitKmh;
      if (v === undefined || v === null || !Number.isInteger(v)) {
        throw badRequest('speed_limit exige speedLimitKmh (0 a 32).', [{ field: 'speedLimitKmh', message: 'obrigatório para speed_limit' }]);
      }
      if (v < 0 || v > MAX_SPEED_KMH) {
        throw new ProblemException(400, 'speed-limit-out-of-range', 'Velocidade máxima absoluta: 32 km/h.', [
          { field: 'speedLimitKmh', message: 'deve estar entre 0 e 32' },
        ]);
      }
    }
    if (input.type === 'stolen_mode' && typeof input.on !== 'boolean') {
      throw badRequest('stolen_mode exige o campo on.', [{ field: 'on', message: 'obrigatório para stolen_mode' }]);
    }
  }

  async dispatch(input: DispatchInput) {
    this.validate(input);
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: input.vehicleId }, include: { tracker: { select: { controlMode: true } } } });
    if (!vehicle) throw notFound('Moto não encontrada.');
    const controlMode: TrackerControlMode = vehicle.tracker?.controlMode ?? 'speed_control';

    const payload: CommandPayload = { ...(input.context ?? {}) };
    if (input.type === 'speed_limit') payload.speedLimitKmh = input.speedLimitKmh;
    if (input.type === 'stolen_mode') payload.on = input.on;

    const isSystem = 'system' in input.actor;
    const principal = input.actor as Principal;
    const command = await this.prisma.$transaction(async (tx) => {
      const created = await tx.vehicleCommand.create({
        data: {
          vehicleId: vehicle.id,
          type: input.type,
          status: 'pending',
          reason: input.reason.trim(),
          requestedById: isSystem ? null : principal.userId,
          requestedByType: isSystem ? 'system' : principal.pool === 'staff' ? 'staff' : 'customer',
          payload: payload as Prisma.InputJsonValue,
        },
      });
      await this.audit.record(
        {
          actor: input.actor,
          action: input.auditAction ?? `vehicle.command.${input.type}`,
          entityType: 'Vehicle',
          entityId: vehicle.id,
          reason: input.reason.trim(),
          metadata: { commandId: created.id, type: input.type, ...payload },
        },
        tx as any,
      );
      return created;
    });

    const authority = input.authority ?? authorityOf(input.actor);
    // Rastreador só relé (spec GT06 §3.3): sem limite de velocidade nem buzina — recusado sem tocar no shadow.
    const unsupported = controlMode === 'relay_only' && (input.type === 'speed_limit' || input.type === 'horn');
    // Modo roubada no cadastro: unlock de cliente/campo recusado sem chamar o gateway (nada é publicado).
    const outcome: CommandOutcome = unsupported
      ? { commandId: command.id, status: 'failed', reason: 'unsupported_by_tracker' }
      : input.type === 'unlock' && authority !== 'staff' && vehicle.stolenMode
        ? { commandId: command.id, status: 'failed', reason: 'locked_by_staff' }
        : await this.callGateway(command.id, vehicle.thingName, input, authority, controlMode, vehicle.id);
    const updated = await this.applyOutcome(command, outcome);
    if (updated.status === 'confirmed') await this.reflectOnVehicle(vehicle.id, input);
    return this.present([updated]).then(([c]) => c);
  }

  /**
   * Verificação compartilhada (swap, início e fim do aluguel): a moto tem trava que cliente/campo não desfaz — origem
   * `staff`/`system`, hold em 0 ou modo roubada (cadastro ou estado ao vivo). Erro = bloqueada (falha fechada).
   */
  async isLockedByStaff(vehicle: { id: string; thingName: string; stolenMode?: boolean | null }): Promise<boolean> {
    if (vehicle.stolenMode) return true;
    try {
      return (await this.iot.lockedByStaff?.(vehicle.thingName)) ?? false;
    } catch (err) {
      this.logger.error({ msg: 'locked_by_staff_check_failed', vehicleId: vehicle.id, error: (err as Error).message });
      return true;
    }
  }

  private async callGateway(commandId: string, thingName: string, input: DispatchInput, authority: CommandAuthority, controlMode: TrackerControlMode, vehicleId: string): Promise<CommandOutcome> {
    const req: CommandRequest = { commandId, thingName, authority };
    if (controlMode === 'relay_only') req.controlMode = 'relay_only';
    if (input.type === 'lock') req.lockOrigin = lockOriginOf(authority, input.context?.purpose);
    // N1: a trava pedida depois de instalar só corta se a moto continuar livre (reconferido antes de gravar `travada: true`).
    if (input.type === 'lock' && input.context?.purpose === TRACKER_INSTALL_PURPOSE) req.freeVehicleId = vehicleId;
    try {
      switch (input.type) {
        case 'lock':
          return await this.iot.lock(req);
        case 'unlock':
          return await this.iot.unlock(req);
        case 'horn':
          return await this.iot.horn(req);
        case 'speed_limit':
          return await this.iot.setSpeedLimit(req, input.speedLimitKmh!);
        case 'stolen_mode':
          return await this.iot.setStolenMode(req, input.on!);
      }
    } catch (err) {
      if (err instanceof InvalidSpeedLimitError) return { commandId, status: 'failed', reason: 'invalid_limit' };
      this.logger.error({ msg: 'iot_gateway_error', commandId, error: (err as Error).message });
      return { commandId, status: 'failed', reason: 'timeout' };
    }
  }

  /**
   * Grava a transição sem nunca andar para trás: pending < in_progress < confirmed|failed (terminal é final;
   * só `failed` → `confirmed` tardio é aceito). O `updateMany` condicional evita que o status inicial devolvido pelo
   * gateway sobrescreva um `iot.command-updated` terminal que chegou antes da gravação. Se não avançou, devolve o estado atual.
   * Exceção (`allowOfflineRegression`, só pelo evento): `in_progress` → `pending`/`offline` (moto caiu durante a trava só-relé).
   */
  private async applyOutcome(
    command: VehicleCommand,
    outcome: { status: CommandOutcome['status']; reason?: CommandOutcome['reason'] },
    opts: { allowOfflineRegression?: boolean } = {},
  ) {
    const from = opts.allowOfflineRegression && outcome.status === 'pending' && outcome.reason === 'offline' ? OFFLINE_REGRESSION : PREDECESSORS[outcome.status];
    const moved = await this.prisma.vehicleCommand.updateMany({
      where: { id: command.id, status: { in: from } },
      data: {
        status: outcome.status,
        statusReason: outcome.reason ?? null,
        confirmedAt: outcome.status === 'confirmed' ? new Date() : null,
      },
    });
    const updated = await this.prisma.vehicleCommand.findUniqueOrThrow({ where: { id: command.id } });
    if (moved.count === 0) return updated;
    const ev: CommandChangedEvent = {
      commandId: updated.id,
      vehicleId: updated.vehicleId,
      type: updated.type,
      status: updated.status,
      reason: updated.statusReason ?? undefined,
      payload: (updated.payload ?? {}) as Record<string, unknown>,
    };
    this.events.emit(EV.COMMAND_CHANGED, ev);
    return updated;
  }

  /** Reflete o efeito confirmado no cadastro da moto (a telemetria da Task 4 também atualiza). */
  private async reflectOnVehicle(vehicleId: string, input: Pick<DispatchInput, 'type' | 'speedLimitKmh' | 'on'>): Promise<void> {
    const data: Prisma.VehicleUpdateInput = {};
    if (input.type === 'lock' || input.type === 'unlock') await this.reflectLock(vehicleId, input.type === 'lock');
    if (input.type === 'speed_limit') data.speedLimitKmh = input.speedLimitKmh;
    if (input.type === 'stolen_mode') data.stolenMode = input.on;
    if (!Object.keys(data).length) return;
    try {
      await this.prisma.vehicle.update({ where: { id: vehicleId }, data });
    } catch (err) {
      this.logger.warn({ msg: 'vehicle_reflect_failed', vehicleId, error: (err as Error).message });
    }
  }

  /**
   * Confirmado = o rastreador reportou: grava a trava com origem `reported` e a mesma regra do `VehiclesService.syncTrackerState`
   * (lock-precedence.ts; condicional, vale entre instâncias). Mudou a linha → `vehicle.lock-reflected` (o `VehiclesService`
   * emite o `vehicle.state`). Normalmente o reported que confirmou já gravou, e aqui nada muda.
   */
  private async reflectLock(vehicleId: string, locked: boolean): Promise<void> {
    const at = new Date();
    try {
      const r = await this.prisma.vehicle.updateMany({
        where: { id: vehicleId, locked: !locked, ...reportedLockWhere(at) },
        data: { locked, lockedAt: at, lockedFromReport: true },
      });
      if (r.count > 0) this.events.emit(EV.VEHICLE_LOCK_REFLECTED, { vehicleId, ts: at.toISOString() } satisfies VehicleLockReflectedEvent);
    } catch (err) {
      this.logger.warn({ msg: 'vehicle_reflect_failed', vehicleId, error: (err as Error).message });
    }
  }

  /** Consumidor de `iot.command-updated` (Task 4): grava a transição e repassa ao realtime. */
  @OnEvent(EV.IOT_COMMAND_UPDATED, { async: true, promisify: true })
  async onIotCommandUpdated(ev: IotCommandUpdatedEvent): Promise<void> {
    const command = await this.prisma.vehicleCommand.findUnique({ where: { id: ev.commandId } });
    if (!command) return;
    if (command.status === 'confirmed' || (command.status === 'failed' && ev.status !== 'confirmed')) return;
    // `in_progress` → `pending`/`offline` só por aqui (N3): o retorno inicial do gateway continua só para a frente.
    await this.applyOutcome(command, ev, { allowOfflineRegression: true });
    if (ev.status === 'confirmed') {
      const p = (command.payload ?? {}) as CommandPayload;
      await this.reflectOnVehicle(command.vehicleId, { type: command.type, speedLimitKmh: p.speedLimitKmh, on: p.on });
    }
  }

  async listForVehicle(vehicleId: string, q: PageQuery) {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: vehicleId }, select: { id: true } });
    if (!vehicle) throw notFound('Moto não encontrada.');
    const rows = await this.prisma.vehicleCommand.findMany({
      where: { vehicleId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...pageArgs(q),
    });
    const named = await this.present(rows.slice(0, q.limit ?? 20));
    const byId = new Map(named.map((c) => [c.id as string, c]));
    return toPage(rows, q, (r) => byId.get(r.id) ?? toVehicleCommand(r));
  }

  async get(id: string) {
    const c = await this.prisma.vehicleCommand.findUnique({ where: { id } });
    if (!c) throw notFound('Comando não encontrado.');
    return (await this.present([c]))[0];
  }

  /** Nome de quem pediu: não é gravado no comando; vem do cadastro (StaffUser/Customer) pelo requestedById. */
  private async present(rows: VehicleCommand[]) {
    const ids = (type: string) => [...new Set(rows.filter((r) => r.requestedByType === type && r.requestedById).map((r) => r.requestedById!))];
    const staffIds = ids('staff');
    const customerIds = ids('customer');
    const [staff, customers] = await Promise.all([
      staffIds.length ? this.prisma.staffUser.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : [],
      customerIds.length ? this.prisma.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true } }) : [],
    ]);
    const names = new Map<string, string | null>([...staff, ...customers].map((u) => [u.id, u.name]));
    return rows.map((r) => toVehicleCommand({ ...r, requestedByName: r.requestedByName ?? (r.requestedById ? names.get(r.requestedById) ?? null : null) }));
  }
}
