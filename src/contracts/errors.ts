/** Códigos estables: el backend los traduce a respuestas HTTP sin comparar textos. */
export type SimulatorErrorCode =
  | 'SENSOR_NOT_FOUND'
  | 'SENSOR_ALREADY_EXISTS'
  | 'SENSOR_DISCONNECTED'
  | 'INVALID_STATE_TRANSITION'
  | 'INVALID_INPUT';

export class SimulatorError extends Error {
  constructor(
    readonly code: SimulatorErrorCode,
    message: string,
    readonly sensorId?: string,
  ) {
    super(message);
    this.name = 'SimulatorError';
  }
}
