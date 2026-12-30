import { METRICS, type Metric } from '../contracts/metric.js';
import type { InitialConditions, ScenarioParameters } from '../contracts/simulated-sensor.js';
import { METRIC_LIMITS } from '../contracts/validation.js';
import { signedNoise } from './random.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Paso de integración. Divide exactamente una hora, como exige la conductividad. */
const STEP = 5 * MINUTE;

/** Tiempo que tarda en disiparse (en un 63 %) la diferencia con el ciclo del escenario. */
const TEMPERATURE_SETTLING = 3 * HOUR;
const LIGHT_SETTLING = HOUR / 2;

const WARMEST_HOUR = 15;
/** Aumento relativo de la pérdida de humedad por cada °C por encima de 20. */
const MOISTURE_LOSS_PER_DEGREE = 0.05;

export type MetricValues = Readonly<Record<Metric, number>>;

/**
 * Ambiente de un sensor en el tiempo virtual. Los instantes son milisegundos
 * desde la época Unix y la hora UTC se usa como hora solar.
 *
 * La evolución se integra en una rejilla fija de pasos: consultar valores
 * intermedios no cambia los resultados posteriores.
 */
export class Environment {
  private time: number;
  private moisture: number;
  private conductivity: number;

  /** Diferencias respecto al ciclo del escenario en `settlingStart`; se disipan solas. */
  private temperatureOffset: number;
  private lightOffset: number;
  private settlingStart: number;

  constructor(
    private readonly seed: number,
    private parameters: ScenarioParameters,
    startTime: number,
    initial: InitialConditions,
  ) {
    this.time = startTime;
    this.moisture = initial.moisture;
    this.conductivity = initial.conductivity;
    this.settlingStart = startTime;
    this.temperatureOffset = initial.temperature - this.temperatureCycle(startTime);
    this.lightOffset = initial.light - this.lightCycle(startTime);
  }

  /** Valores reales del ambiente, sin ruido de medición. */
  valuesAt(time: number): MetricValues {
    this.advanceGrid(time);
    return {
      ...this.integrate(time),
      temperature: this.temperatureAt(time),
      light: this.lightAt(time),
    };
  }

  /** Valores tal como los mediría el sensor: con ruido y redondeados. */
  measureAt(time: number): MetricValues {
    const values = this.valuesAt(time);
    const measure = (metric: Metric, decimals: number): number => {
      const noise = this.parameters.noise * signedNoise(this.seed, METRICS.indexOf(metric), time);
      const scale = 10 ** decimals;
      return clamp(metric, Math.round(values[metric] * (1 + noise) * scale) / scale);
    };
    return {
      moisture: measure('moisture', 1),
      temperature: measure('temperature', 1),
      light: measure('light', 0),
      conductivity: measure('conductivity', 0),
    };
  }

  /** Sube la humedad hasta `target`. Si ya es mayor, no cambia. */
  water(time: number, target: number): void {
    this.commit(time);
    this.moisture = Math.max(this.moisture, target);
  }

  /** Cambia la evolución desde `time` sin saltos en los valores actuales. */
  setParameters(time: number, parameters: ScenarioParameters): void {
    this.commit(time);
    const temperature = this.temperatureAt(time);
    const light = this.lightAt(time);
    this.parameters = parameters;
    this.settlingStart = time;
    this.temperatureOffset = temperature - this.temperatureCycle(time);
    this.lightOffset = light - this.lightCycle(time);
  }

  private advanceGrid(target: number): void {
    for (let next = nextStep(this.time); next <= target; next = nextStep(this.time)) {
      this.commit(next);
    }
  }

  private commit(time: number): void {
    if (time > nextStep(this.time)) this.advanceGrid(time);
    const { moisture, conductivity } = this.integrate(time);
    this.moisture = moisture;
    this.conductivity = conductivity;
    this.time = time;
  }

  /** Calcula el tramo entre `this.time` y `time`, que no debe cruzar un paso de la rejilla. */
  private integrate(time: number): Pick<MetricValues, 'moisture' | 'conductivity'> {
    const hours = (time - this.time) / HOUR;
    const temperature = this.temperatureAt((this.time + time) / 2);
    const heatFactor = Math.max(0, 1 + MOISTURE_LOSS_PER_DEGREE * (temperature - 20));
    const loss = this.parameters.moistureLossPerHour * heatFactor * hours;

    const trend = signedNoise(this.seed, METRICS.length, Math.floor(this.time / HOUR));
    const change = this.parameters.conductivityVolatility * trend * hours;

    return {
      moisture: clamp('moisture', this.moisture - loss),
      conductivity: clamp('conductivity', this.conductivity + change),
    };
  }

  private temperatureAt(time: number): number {
    const offset = this.temperatureOffset * this.remaining(time, TEMPERATURE_SETTLING);
    return clamp('temperature', this.temperatureCycle(time) + offset);
  }

  private lightAt(time: number): number {
    const offset = this.lightOffset * this.remaining(time, LIGHT_SETTLING);
    return clamp('light', this.lightCycle(time) + offset);
  }

  private temperatureCycle(time: number): number {
    const { temperatureMean, temperatureAmplitude, temperatureDriftPerDay } = this.parameters;
    const drift = (temperatureDriftPerDay * (time - this.settlingStart)) / DAY;
    const angle = (2 * Math.PI * (hourOfDay(time) - WARMEST_HOUR)) / 24;
    return temperatureMean + drift + temperatureAmplitude * Math.cos(angle);
  }

  /** Luz de 6 a 18 h, con el máximo a mediodía. */
  private lightCycle(time: number): number {
    const elevation = Math.sin((Math.PI * (hourOfDay(time) - 6)) / 12);
    return this.parameters.lightPeak * Math.max(0, elevation);
  }

  private remaining(time: number, settling: number): number {
    return Math.exp(-(time - this.settlingStart) / settling);
  }
}

function nextStep(time: number): number {
  return (Math.floor(time / STEP) + 1) * STEP;
}

function hourOfDay(time: number): number {
  return (((time % DAY) + DAY) % DAY) / HOUR;
}

function clamp(metric: Metric, value: number): number {
  const { min, max } = METRIC_LIMITS[metric];
  return Math.min(max, Math.max(min, value));
}
