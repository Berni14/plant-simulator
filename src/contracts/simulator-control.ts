import type { NormalizedReading } from './reading.js';
import type {
  InitialConditions,
  Scenario,
  ScenarioParameters,
  SimulatedSensorStatus,
  SimulationSpeed,
} from './simulated-sensor.js';
import type { Metric } from './metric.js';

export interface CreateSimulatedSensorInput {
  readonly sensorId: string;
  readonly model: string;
  readonly scenario: Scenario;
  readonly speed: SimulationSpeed;
  /** Entero entre 0 y 2^32 - 1. */
  readonly seed: number;
  /** Instante en el que arranca el reloj virtual, ISO 8601 UTC. */
  readonly initialVirtualTime: string;
  readonly initialConditions: InitialConditions;
  /** De 0 a 100. Por defecto, 100. */
  readonly initialBatteryLevel?: number;
  /** Obligatorio si `scenario` es 'CUSTOM'. */
  readonly scenarioParameters?: ScenarioParameters;
  readonly plantId?: string | null;
}

/**
 * Operaciones de control sobre sensores virtuales.
 * Todas, salvo `list`, actúan sobre un único sensor identificado por `sensorId`.
 *
 * Errores (`SimulatorError`):
 * - SENSOR_NOT_FOUND: el `sensorId` no existe.
 * - INVALID_INPUT: algún argumento no es válido.
 * - INVALID_STATE_TRANSITION: la operación no se admite en el estado actual.
 */
export interface SimulatorControl {
  /** Crea un sensor parado y conectado. Lanza SENSOR_ALREADY_EXISTS si el id se repite. */
  create(input: CreateSimulatedSensorInput): SimulatedSensorStatus;
  remove(sensorId: string): void;

  /**
   * `stopped` → `running`. Arranca el reloj y el ambiente desde las condiciones
   * iniciales. No cambia batería, conexión, contador ni valores forzados.
   */
  start(sensorId: string): SimulatedSensorStatus;
  /** `running` → `paused`. Congela el reloj virtual. */
  pause(sensorId: string): SimulatedSensorStatus;
  /** `paused` → `running`. Continúa desde donde se congeló. */
  resume(sensorId: string): SimulatedSensorStatus;
  /** `running` o `paused` → `stopped`. El siguiente `start` empieza de cero. */
  stop(sensorId: string): SimulatedSensorStatus;
  /**
   * Cualquier estado → `stopped`. Restaura reloj, condiciones y batería desde
   * `config`, pone el contador a 0, quita los valores forzados y reconecta el
   * sensor. Conserva `plantId`.
   */
  reset(sensorId: string): SimulatedSensorStatus;

  /**
   * Cambia el escenario y sustituye los parámetros anteriores por `params`;
   * si se omite, se usan los del escenario.
   * Lanza INVALID_INPUT con 'CUSTOM' si no se indica `params`.
   */
  setScenario(
    sensorId: string,
    scenario: Scenario,
    params?: ScenarioParameters,
  ): SimulatedSensorStatus;
  /** Cambia los parámetros de evolución sin cambiar de escenario. */
  setScenarioParameters(sensorId: string, params: ScenarioParameters): SimulatedSensorStatus;
  setSpeed(sensorId: string, speed: SimulationSpeed): SimulatedSensorStatus;
  /** Se aplican en el siguiente arranque desde cero, no a la simulación en curso. */
  setInitialConditions(sensorId: string, conditions: InitialConditions): SimulatedSensorStatus;
  assignPlant(sensorId: string, plantId: string | null): SimulatedSensorStatus;

  /**
   * Simula un riego: la humedad sube hasta el valor indicado. Si ya es mayor, no cambia.
   * Lanza INVALID_STATE_TRANSITION en `stopped`, porque `start` descartaría el riego.
   */
  simulateWatering(sensorId: string, targetMoisture: number): SimulatedSensorStatus;
  /** Fuerza el valor de una métrica en todas las lecturas hasta llamar a `clearOverride`. */
  overrideMetric(sensorId: string, metric: Metric, value: number): SimulatedSensorStatus;
  /** Quita el valor forzado. Sin `metric`, quita todos. */
  clearOverride(sensorId: string, metric?: Metric): SimulatedSensorStatus;

  simulateDisconnect(sensorId: string): SimulatedSensorStatus;
  simulateReconnect(sensorId: string): SimulatedSensorStatus;
  setBatteryLevel(sensorId: string, level: number): SimulatedSensorStatus;

  /**
   * Se puede leer en cualquier estado; en pausa o parado, el ambiente está congelado.
   * Lanza SENSOR_DISCONNECTED si el sensor está desconectado.
   */
  readCurrent(sensorId: string): NormalizedReading;
  status(sensorId: string): SimulatedSensorStatus;
  list(): readonly SimulatedSensorStatus[];
}
