/**
 * Métricas ambientales que cualquier sensor de Plant Assistant puede reportar.
 * Los nombres y unidades son fijos: el resto del sistema depende de ellos.
 */
export const METRICS = ['moisture', 'temperature', 'light', 'conductivity'] as const;

export type Metric = (typeof METRICS)[number];

export const METRIC_UNITS: Readonly<Record<Metric, string>> = {
  moisture: '%',
  temperature: '°C',
  light: 'lux',
  conductivity: 'µS/cm',
};
