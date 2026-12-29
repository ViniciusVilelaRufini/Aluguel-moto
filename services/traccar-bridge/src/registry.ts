import { Pool, type PoolConfig } from 'pg';
import type { PoolConfigLike } from './config';
import { silentLogger, type Logger } from './log';

/** Só SELECT nas colunas liberadas ao papel `volti_bridge` (deploy/single/gt06.sh init). */
export const REGISTRY_SQL = `SELECT "imei", "thingName", "model" FROM "Tracker" WHERE "controlMode" = 'relay_only' AND "imei" IS NOT NULL`;
/** Banco cujo GRANT ainda não inclui `model` (ponte atualizada antes do `gt06.sh init`). */
const REGISTRY_SQL_NO_MODEL = `SELECT "imei", "thingName" FROM "Tracker" WHERE "controlMode" = 'relay_only' AND "imei" IS NOT NULL`;

/** Prazo de conexão, de consulta (cliente) e de statement (servidor) do registro: banco lento vira erro, não espera infinita. */
export const DB_TIMEOUT_MS = 5_000;

/** `insufficient_privilege` do Postgres. */
const PG_INSUFFICIENT_PRIVILEGE = '42501';
/** Modelos que não informam a tensão do pack (o GT06 do J16 não traz `power`). */
const BATTERYLESS_MODELS = new Set(['J16']);
/** Rastreador só relé sem modelo gravado: a API também o trata como J16 (`trackers.mapper.ts`). */
const DEFAULT_MODEL = 'J16';

interface RegistryRow {
  imei: string;
  thingName: string;
  model?: string | null;
}

export type Query = (sql: string) => Promise<{ rows: RegistryRow[] }>;

/** Mapa IMEI → thingName dos rastreadores só relé (spec §6.1); a ponte relê a cada `REGISTRY_REFRESH_MS`. */
export class PgRegistry {
  private noBattery: ReadonlySet<string> = new Set();

  constructor(private readonly query: Query) {}

  /** Things da última leitura cujo modelo não informa a bateria. */
  batteryless(): ReadonlySet<string> {
    return this.noBattery;
  }

  async things(): Promise<Map<string, string>> {
    const { rows } = await this.query(REGISTRY_SQL).catch((err: Error & { code?: string }) => {
      if (err.code !== PG_INSUFFICIENT_PRIVILEGE) throw err;
      return this.query(REGISTRY_SQL_NO_MODEL);
    });
    // `model` ausente (consulta sem a coluna) não é o mesmo que vazio: não se sabe o modelo.
    this.noBattery = new Set(rows.filter((r) => r.model !== undefined && BATTERYLESS_MODELS.has(r.model ?? DEFAULT_MODEL)).map((r) => r.thingName));
    return new Map(rows.map((r) => [r.imei, r.thingName]));
  }
}

interface PoolLike {
  on(event: 'error', cb: (err: Error) => void): unknown;
}

/**
 * Pool com prazos (B-I3). `error` de cliente ocioso (banco reiniciado, rede caída) é só log: sem ouvinte o `pg` derrubaria o
 * processo com exceção não tratada.
 */
export function createPool<P extends PoolLike = Pool>(cfg: PoolConfigLike, log: Logger = silentLogger, PoolImpl: new (c: PoolConfig) => P = Pool as never): P {
  const pool = new PoolImpl({ ...cfg, max: 2, connectionTimeoutMillis: DB_TIMEOUT_MS, query_timeout: DB_TIMEOUT_MS, statement_timeout: DB_TIMEOUT_MS });
  pool.on('error', (err: Error) => log.error({ msg: 'db_pool_error', error: err.message }));
  return pool;
}

export function pgQuery(cfg: PoolConfigLike, log: Logger = silentLogger): Query {
  const pool = createPool(cfg, log);
  return (sql) => pool.query<RegistryRow>(sql);
}
