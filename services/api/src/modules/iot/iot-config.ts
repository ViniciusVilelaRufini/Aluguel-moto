import { oneOf } from '../../config/env';

/** Configuração do módulo IoT (variáveis de ambiente; nenhum segredo). */
export interface IotConfig {
  iotMode: 'local' | 'aws' | 'stub';
  geofenceMode: 'local' | 'aws';
  mqttUrl: string;
  /** Endpoint do IoT Data Plane (`https://<prefixo>-ats.iot.sa-east-1.amazonaws.com`), publicado pela Task 2 no SSM `iot/endpoint`. */
  iotEndpoint?: string;
  region: string;
  trackerName: string;
  geofenceCollection: string;
  confirmWaitMs: number;
  commandTimeoutMs: number;
  offlineAfterMs: number;
  /** Depois de qualquer reconexão, nenhuma amostra de velocidade (de nenhuma origem) vale para travar neste intervalo (fila offline). */
  reconnectGraceMs: number;
  /** Lacuna entre mensagens do rastreador que conta como reconexão (sem presença no modo aws); parada/travada: máx(isto, 150 s). */
  reconnectGapMs: number;
  /** Telemetria com atraso (chegada − medição, relativo à anterior) maior que isto = esvaziamento da fila offline = reconexão. */
  queueLagMs: number;
  outOfAreaLockMinutes: number;
  shadowPollMs: number;
  /** Só testes: cliente desfaz trava da equipe/sistema (`ALLOW_CUSTOMER_STAFF_UNLOCK=true`; recusado com `VOLTI_ENV=prod`). */
  allowCustomerStaffUnlock: boolean;
}

const num = (name: string, fallback: number): number => {
  const raw = process.env[name];
  const v = Number(raw);
  return raw !== undefined && raw !== '' && Number.isFinite(v) ? v : fallback;
};

export function loadIotConfig(): IotConfig {
  const env = process.env.VOLTI_ENV ?? 'dev';
  const endpoint = process.env.IOT_ENDPOINT;
  const iotMode = oneOf('IOT_MODE', ['local', 'aws', 'stub'] as const, 'local');
  // Fix 1 (I5, troca na estação): o stub confirma comandos e avança trocas sozinho — nunca em produção.
  if (iotMode === 'stub' && process.env.NODE_ENV === 'production') throw new Error('IOT_MODE=stub não é permitido em produção (use aws).');
  const allowCustomerStaffUnlock = process.env.ALLOW_CUSTOMER_STAFF_UNLOCK === 'true';
  if (allowCustomerStaffUnlock && env === 'prod') throw new Error('ALLOW_CUSTOMER_STAFF_UNLOCK não é permitido com VOLTI_ENV=prod.');
  return {
    allowCustomerStaffUnlock,
    iotMode,
    geofenceMode: oneOf('GEOFENCE_MODE', ['local', 'aws'] as const, 'local'),
    mqttUrl: process.env.MQTT_URL || 'mqtt://localhost:1883',
    iotEndpoint: endpoint ? (endpoint.startsWith('http') ? endpoint : `https://${endpoint}`) : undefined,
    region: process.env.AWS_REGION || 'sa-east-1',
    trackerName: process.env.LOCATION_TRACKER_NAME || `volti-${env}-tracker`,
    geofenceCollection: process.env.LOCATION_GEOFENCE_COLLECTION || `volti-${env}-geofences`,
    confirmWaitMs: num('IOT_CONFIRM_WAIT_MS', 3_000),
    commandTimeoutMs: num('IOT_COMMAND_TIMEOUT_MS', 30_000),
    offlineAfterMs: num('IOT_OFFLINE_AFTER_MS', 180_000),
    reconnectGraceMs: num('IOT_RECONNECT_GRACE_MS', 10_000),
    reconnectGapMs: num('IOT_RECONNECT_GAP_MS', 15_000),
    queueLagMs: num('IOT_QUEUE_LAG_MS', 5_000),
    outOfAreaLockMinutes: num('OUT_OF_AREA_LOCK_MINUTES', 5),
    shadowPollMs: num('IOT_SHADOW_POLL_MS', 1_000),
  };
}

export const IOT_CONFIG = Symbol('IOT_CONFIG');
