export type ConnectionState = 'connected' | 'disconnected' | 'unknown';

/** Estado de un dispositivo, común a sensores físicos y simulados. */
export interface SensorStatus {
  readonly sensorId: string;
  readonly connection: ConnectionState;
  /** De 0 a 100. `null` si el dispositivo no lo informa. */
  readonly batteryLevel: number | null;
  /** Última comunicación correcta, ISO 8601 UTC. `null` si nunca se ha comunicado. */
  readonly lastSeenAt: string | null;
}
