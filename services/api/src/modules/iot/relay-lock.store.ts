import { LocalMutex, outsideLock, RedisMutex } from '../../redis/redis-mutex';
import type { RedisStore } from '../../redis/redis-store';

/** Prefixo das chaves da trava só relé no Redis (`{prefix}:{thing}`, `{prefix}:index`, `{prefix}:lock:{thing}`, `{prefix}:prerun:{thing}`). */
export const RELAY_LOCK_PREFIX = 'iot:relay-lock';
/**
 * TTL da pré-sequência parada no Redis: só coleta de lixo (motos que somem). A validade de verdade vem das próprias regras — o
 * intervalo máximo entre paradas (12 s) e o frescor da última (10 s) —, então 60 s nunca deixa uma sequência velha cortar.
 */
export const RELAY_PRERUN_TTL_MS = 60_000;

export type RelayLockPhase = 'waiting_online' | 'waiting_stop' | 'cutting';

/** Sequência de telemetrias paradas (< 3 km/h) aceitas e consecutivas; `firstAt`/`lastAt` = hora da medição limitada a agora. */
export interface RelayStillRun {
  firstAt: number;
  lastAt: number;
  count: number;
}

/**
 * Pré-sequência parada da moto mantida **sem** trava em curso, com as mesmas regras da sequência da trava (`RelayLockService`):
 * a trava que começa semeia `run`/`newestDeviceTs` daqui e pode cortar na hora se a moto já está parada de forma confirmada.
 */
export interface RelayPreRun {
  run?: RelayStillRun;
  newestDeviceTs?: number;
}

/**
 * Trava de rastreador só relé (spec GT06 §5). Tudo o que decide o próximo passo fica aqui (Redis em produção), para outra
 * instância — ou a mesma depois de um deploy — continuar: prazos são horários absolutos; timers locais só antecipam a varredura.
 */
export interface RelayLockState {
  id: string;
  thingName: string;
  commandIds: string[];
  phase: RelayLockPhase;
  run?: RelayStillRun;
  /** Maior `timestamp` bruto (relógio do rastreador) visto desde o início/última reconexão: amostra mais velha é ignorada. */
  newestDeviceTs?: number;
  /** Início da espera (fase `waiting_stop`): `reported.travada` mais antigo não confirma. */
  startedAt?: number;
  deadlineAt?: number;
  /** Quando `travada: true` foi gravado (fase `cutting`). */
  cutAt?: number;
  /**
   * N1: trava pedida só para a moto livre (`tracker_install`): antes de gravar `travada: true`, reconfere aluguel/reserva desta
   * moto. Sai se outro lock (comum) entra na mesma trava.
   */
  freeVehicleId?: string;
}

/**
 * No índice sem estado (failover que perdeu escritas): a varredura encerra os comandos e, se o corte saiu, grava `travada: null`
 * (limpa o desired; nunca `false`, que soltaria uma moto que ninguém pediu para destravar — docs/decisoes.md).
 */
export interface OrphanRelayLock {
  thingName: string;
  lockId: string;
  phase: RelayLockPhase;
  commandIds: string[];
}

export interface RelayLockStore {
  get(thingName: string): Promise<RelayLockState | null>;
  put(state: RelayLockState): Promise<void>;
  /** Remove só se a trava guardada ainda for `lockId`. */
  remove(thingName: string, lockId: string): Promise<void>;
  scan(): Promise<{ active: string[]; orphans: OrphanRelayLock[] }>;
  /** Tira a órfã do índice (só se a entrada ainda for `lockId` e não houver estado). */
  clearOrphan(thingName: string, lockId: string): Promise<void>;
  /** Sob o lock da moto: o índice ainda guarda `lockId` e não há estado (relido agora, não o do `scan`). */
  isOrphan(thingName: string, lockId: string): Promise<boolean>;
  withLock<T>(thingName: string, fn: () => Promise<T>): Promise<T>;
  /** Pré-sequência parada (sem trava). Erro propaga: o serviço trata como "sem pré-sequência" (não semeia). */
  getPreRun(thingName: string): Promise<RelayPreRun | null>;
  putPreRun(thingName: string, pre: RelayPreRun): Promise<void>;
  clearPreRun(thingName: string): Promise<void>;
}

export { outsideLock };

const clone = (s: RelayLockState): RelayLockState => JSON.parse(JSON.stringify(s)) as RelayLockState;

/** Um processo (testes). Guarda cópias, como o Redis: mexer no objeto devolvido não muda o guardado. */
export class MemoryRelayLockStore implements RelayLockStore {
  private readonly states = new Map<string, RelayLockState>();
  private readonly preRuns = new Map<string, string>();
  private readonly mutex = new LocalMutex();

  async get(thingName: string) {
    const s = this.states.get(thingName);
    return s ? clone(s) : null;
  }
  async put(state: RelayLockState) {
    this.states.set(state.thingName, clone(state));
  }
  async remove(thingName: string, lockId: string) {
    if (this.states.get(thingName)?.id === lockId) this.states.delete(thingName);
  }
  async scan() {
    return { active: [...this.states.keys()], orphans: [] as OrphanRelayLock[] };
  }
  async clearOrphan() {}
  async isOrphan() {
    return false;
  }
  withLock<T>(thingName: string, fn: () => Promise<T>): Promise<T> {
    return this.mutex.run(thingName, fn);
  }
  /** Sem TTL (testes): as regras (intervalo ≤ 12 s, última ≤ 10 s) já invalidam uma pré-sequência velha. */
  async getPreRun(thingName: string): Promise<RelayPreRun | null> {
    const raw = this.preRuns.get(thingName);
    return raw ? (JSON.parse(raw) as RelayPreRun) : null;
  }
  async putPreRun(thingName: string, pre: RelayPreRun) {
    this.preRuns.set(thingName, JSON.stringify(pre));
  }
  async clearPreRun(thingName: string) {
    this.preRuns.delete(thingName);
  }
}

/**
 * Redis (várias instâncias): estado em `iot:relay-lock:{thing}` (JSON, sem TTL; só o fim da trava apaga), índice
 * `iot:relay-lock:index` (hash thing → { lockId, phase, commandIds }) gravado junto, e lock por moto `iot:relay-lock:lock:{thing}`.
 * Pré-sequência parada em `iot:relay-lock:prerun:{thing}` (JSON, TTL `RELAY_PRERUN_TTL_MS`; fora do índice e do scan).
 * Erro do Redis propaga: quem chama não publica nada (falha fechada — nunca corta sem estado).
 */
export class RedisRelayLockStore implements RelayLockStore {
  private readonly mutex: RedisMutex;

  constructor(
    private readonly redis: RedisStore,
    private readonly prefix = RELAY_LOCK_PREFIX,
  ) {
    this.mutex = new RedisMutex(redis, { ttlMs: 15_000, waitMs: 5_000 });
  }

  private key(thingName: string) {
    return `${this.prefix}:${thingName}`;
  }
  private get index() {
    return `${this.prefix}:index`;
  }

  async get(thingName: string): Promise<RelayLockState | null> {
    const raw = await this.redis.get(this.key(thingName));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as RelayLockState;
    } catch {
      return null;
    }
  }

  async put(state: RelayLockState): Promise<void> {
    const entry = JSON.stringify({ lockId: state.id, phase: state.phase, commandIds: state.commandIds });
    await this.redis.setWithIndex(this.key(state.thingName), JSON.stringify(state), this.index, state.thingName, entry);
  }

  async remove(thingName: string, lockId: string): Promise<void> {
    const cur = await this.get(thingName);
    if (cur && cur.id !== lockId) return;
    await this.redis.delWithIndex(this.key(thingName), this.index, thingName);
  }

  async scan(): Promise<{ active: string[]; orphans: OrphanRelayLock[] }> {
    const entries = await this.redis.hgetall(this.index);
    const active: string[] = [];
    const orphans: OrphanRelayLock[] = [];
    for (const [thingName, raw] of Object.entries(entries)) {
      if (await this.redis.exists(this.key(thingName))) {
        active.push(thingName);
        continue;
      }
      try {
        const e = JSON.parse(raw) as { lockId: string; phase: RelayLockPhase; commandIds?: string[] };
        orphans.push({ thingName, lockId: e.lockId, phase: e.phase, commandIds: e.commandIds ?? [] });
      } catch {
        orphans.push({ thingName, lockId: '', phase: 'cutting', commandIds: [] }); // ilegível: trata como a pior fase
      }
    }
    return { active, orphans };
  }

  async isOrphan(thingName: string, lockId: string): Promise<boolean> {
    if (await this.redis.exists(this.key(thingName))) return false;
    const raw = (await this.redis.hgetall(this.index))[thingName];
    if (raw === undefined) return false;
    let current = '';
    try {
      current = (JSON.parse(raw) as { lockId?: string }).lockId ?? '';
    } catch {
      current = '';
    }
    return current === lockId;
  }

  async clearOrphan(thingName: string, lockId: string): Promise<void> {
    if (!(await this.isOrphan(thingName, lockId))) return;
    await this.redis.delWithIndex(this.key(thingName), this.index, thingName);
  }

  withLock<T>(thingName: string, fn: () => Promise<T>): Promise<T> {
    return this.mutex.run(`${this.prefix}:lock:${thingName}`, fn);
  }

  private preRunKey(thingName: string) {
    return `${this.prefix}:prerun:${thingName}`;
  }

  async getPreRun(thingName: string): Promise<RelayPreRun | null> {
    const raw = await this.redis.get(this.preRunKey(thingName));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as RelayPreRun;
    } catch {
      return null; // ilegível = sem pré-sequência (não semeia)
    }
  }

  async putPreRun(thingName: string, pre: RelayPreRun): Promise<void> {
    await this.redis.set(this.preRunKey(thingName), JSON.stringify(pre), RELAY_PRERUN_TTL_MS);
  }

  async clearPreRun(thingName: string): Promise<void> {
    await this.redis.del(this.preRunKey(thingName));
  }
}
