import type { Metric } from './metric.js';

/** Escenarios predefinidos del motor de simulación. */
export const SCENARIOS = [
  'NORMAL',
  'LOW_MOISTURE',
  'LOW_LIGHT',
  'HIGH_TEMPERATURE',
  'HIGH_MOISTURE',
  'UNSTABLE_ENVIRONMENT',
  'CUSTOM',
] as const;

export type Scenario = (typeof SCENARIOS)[number];

/** Multiplicador del tiempo ambiental simulado. */
export const SIMULATION_SPEEDS = [1, 5, 10] as const;

export type SimulationSpeed = (typeof SIMULATION_SPEEDS)[number];

export type SimulationState = 'running' | 'paused' | 'stopped';

/** Condiciones de partida de un sensor simulado. */
export type InitialConditions = Readonly<Record<Metric, number>>;

/** Parámetros de evolución. Cada escenario predefinido es un conjunto de estos valores. */
export interface ScenarioParameters {
  /** Puntos de humedad que se pierden por hora simulada a 20 °C. */
  readonly moistureLossPerHour: number;
  /** Temperatura media diaria en °C. */
  readonly temperatureMean: number;
  /** Amplitud del ciclo día–noche en °C. */
  readonly temperatureAmplitude: number;
  /** Cambio de la temperatura media por día simulado (rampa), en °C. */
  readonly temperatureDriftPerDay: number;
  /** Luz máxima al mediodía en lux. La hora UTC se usa como hora solar. */
  readonly lightPeak: number;
  /** Variación máxima de conductividad por hora, en µS/cm. */
  readonly conductivityVolatility: number;
  /** Ruido relativo de 0 a 1 que se añade a cada lectura. */
  readonly noise: number;
}

/**
 * Configuración completa de un sensor virtual: todo lo que `reset` restaura.
 * Cada sensor tiene la suya propia: modificar un sensor no altera a otro.
 */
export interface SimulatedSensorConfig {
  readonly sensorId: string;
  readonly model: string;
  readonly scenario: Scenario;
  readonly speed: SimulationSpeed;
  /**
   * Semilla del generador pseudoaleatorio. Entero entre 0 y 2^32 - 1.
   * Misma semilla + misma configuración + misma secuencia de operaciones en los
   * mismos instantes virtuales = mismos valores. Leer no altera los valores
   * siguientes: el ruido no depende de cuántas lecturas se hayan hecho.
   */
  readonly seed: number;
  /** Instante en el que arranca el reloj virtual, ISO 8601 UTC. */
  readonly initialVirtualTime: string;
  readonly initialConditions: InitialConditions;
  /** Nivel de batería de partida, de 0 a 100. */
  readonly initialBatteryLevel: number;
  /**
   * Obligatorio con el escenario 'CUSTOM'. Con cualquier otro es opcional y,
   * si se indica, sustituye a los valores del escenario.
   */
  readonly scenarioParameters?: ScenarioParameters;
}

/** Estado observable de un sensor virtual. */
export interface SimulatedSensorStatus {
  readonly config: SimulatedSensorConfig;
  readonly state: SimulationState;
  /** Tiempo ambiental simulado actual, ISO 8601 UTC. */
  readonly virtualTime: string;
  /** Número de lecturas generadas desde la creación o el último `reset`. */
  readonly readingsGenerated: number;
  /** Nivel de batería simulado, de 0 a 100. */
  readonly batteryLevel: number;
  readonly connected: boolean;
  /**
   * Último instante virtual con conexión, ISO 8601 UTC: el actual si está conectado.
   * `null` si la simulación en curso arrancó desconectada y sigue así.
   */
  readonly lastSeenAt: string | null;
  /** Vínculo con la planta. No forma parte de la simulación: `reset` no lo cambia. */
  readonly plantId: string | null;
  /** Valores forzados con `overrideMetric`. Vacío si no hay ninguno. */
  readonly overrides: Readonly<Partial<Record<Metric, number>>>;
}
