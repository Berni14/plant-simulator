import type { Metric } from './metric.js';

/**
 * Origen de una medición.
 * 'physical' = sensor real; 'simulated' = generada por el simulador.
 */
export const MEASUREMENT_SOURCES = ['physical', 'simulated'] as const;

export type MeasurementSource = (typeof MEASUREMENT_SOURCES)[number];

/**
 * Lectura normalizada: el formato único que todo adaptador debe producir,
 * sea simulado o físico.
 */
export interface NormalizedReading {
  /** Identificador del sensor de origen. */
  readonly sensorId: string;
  readonly source: MeasurementSource;
  /**
   * Instante de la medición en ISO 8601, UTC.
   * En lecturas simuladas es el tiempo virtual del sensor, no la hora real.
   */
  readonly measuredAt: string;
  /** Solo incluye las métricas medidas en ese instante. Contiene al menos una. */
  readonly values: Readonly<Partial<Record<Metric, number>>>;
}
