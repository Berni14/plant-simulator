import { METRICS, type Metric } from './metric.js';
import { MEASUREMENT_SOURCES } from './reading.js';
import { SCENARIOS, SIMULATION_SPEEDS, type ScenarioParameters } from './simulated-sensor.js';

interface Limits {
  readonly min: number;
  readonly max: number;
}

/**
 * Límites físicos admisibles. Fuera de ellos, el valor es imposible, no "malo".
 * Son una propuesta, no la especificación del Flower Care: revisar con la ficha técnica.
 */
export const METRIC_LIMITS: Readonly<Record<Metric, Limits>> = {
  moisture: { min: 0, max: 100 },
  temperature: { min: -20, max: 60 },
  light: { min: 0, max: 200_000 },
  conductivity: { min: 0, max: 10_000 },
};

export const MAX_SEED = 2 ** 32 - 1;

const BATTERY_LIMITS: Limits = { min: 0, max: 100 };

const ANY_FINITE: Limits = { min: -Infinity, max: Infinity };
const NON_NEGATIVE: Limits = { min: 0, max: Infinity };

const PARAMETER_LIMITS: Readonly<Record<keyof ScenarioParameters, Limits>> = {
  moistureLossPerHour: NON_NEGATIVE,
  temperatureMean: METRIC_LIMITS.temperature,
  temperatureAmplitude: NON_NEGATIVE,
  temperatureDriftPerDay: ANY_FINITE,
  lightPeak: METRIC_LIMITS.light,
  conductivityVolatility: NON_NEGATIVE,
  noise: { min: 0, max: 1 },
};

export type ValidationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly errors: readonly string[] };

export function validateReading(reading: unknown): ValidationResult {
  if (!isObject(reading)) return toResult(['La lectura debe ser un objeto']);

  const errors: string[] = [];
  checkText(errors, 'sensorId', reading.sensorId);
  checkOneOf(errors, 'source', reading.source, MEASUREMENT_SOURCES);
  checkUtcDate(errors, 'measuredAt', reading.measuredAt);

  if (!isObject(reading.values)) {
    errors.push('values debe ser un objeto');
  } else {
    const entries = Object.entries(reading.values);
    if (entries.length === 0) errors.push('values debe incluir al menos una métrica');
    for (const [name, value] of entries) {
      if (isMetric(name)) checkNumber(errors, `values.${name}`, value, METRIC_LIMITS[name]);
      else errors.push(`values.${name} no es una métrica conocida`);
    }
  }
  return toResult(errors);
}

export function validateCreateInput(input: unknown): ValidationResult {
  if (!isObject(input)) return toResult(['La entrada debe ser un objeto']);

  const errors: string[] = [];
  checkText(errors, 'sensorId', input.sensorId);
  checkText(errors, 'model', input.model);
  checkOneOf(errors, 'scenario', input.scenario, SCENARIOS);
  checkOneOf(errors, 'speed', input.speed, SIMULATION_SPEEDS);
  checkUtcDate(errors, 'initialVirtualTime', input.initialVirtualTime);

  const { seed } = input;
  if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) {
    errors.push(`seed debe ser un entero entre 0 y ${MAX_SEED}`);
  }

  checkNumbers(errors, 'initialConditions', input.initialConditions, METRIC_LIMITS);

  if (input.initialBatteryLevel !== undefined) {
    checkNumber(errors, 'initialBatteryLevel', input.initialBatteryLevel, BATTERY_LIMITS);
  }
  if (input.scenarioParameters !== undefined) {
    checkNumbers(errors, 'scenarioParameters', input.scenarioParameters, PARAMETER_LIMITS);
  } else if (input.scenario === 'CUSTOM') {
    errors.push('scenarioParameters es obligatorio con el escenario CUSTOM');
  }
  if (input.plantId !== undefined && input.plantId !== null) {
    checkText(errors, 'plantId', input.plantId);
  }
  return toResult(errors);
}

export function validateMetricValue(metric: unknown, value: unknown): ValidationResult {
  const errors: string[] = [];
  if (typeof metric === 'string' && isMetric(metric)) {
    checkNumber(errors, metric, value, METRIC_LIMITS[metric]);
  } else {
    errors.push(`metric debe ser una de: ${METRICS.join(', ')}`);
  }
  return toResult(errors);
}

export function validateBatteryLevel(level: unknown): ValidationResult {
  const errors: string[] = [];
  checkNumber(errors, 'batteryLevel', level, BATTERY_LIMITS);
  return toResult(errors);
}

function toResult(errors: readonly string[]): ValidationResult {
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

function isObject(value: unknown): value is Partial<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMetric(name: string): name is Metric {
  return (METRICS as readonly string[]).includes(name);
}

function checkText(errors: string[], field: string, value: unknown): void {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push(`${field} debe ser un texto no vacío`);
  }
}

function checkOneOf(
  errors: string[],
  field: string,
  value: unknown,
  allowed: readonly unknown[],
): void {
  if (!allowed.includes(value)) errors.push(`${field} debe ser uno de: ${allowed.join(', ')}`);
}

function checkNumber(errors: string[], field: string, value: unknown, limits: Limits): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${field} debe ser un número finito`);
  } else if (value < limits.min || value > limits.max) {
    errors.push(`${field} está fuera de los límites (${limits.min} a ${limits.max})`);
  }
}

/** Comprueba que `value` tiene todos los campos de `limits`, cada uno dentro de los suyos. */
function checkNumbers(
  errors: string[],
  field: string,
  value: unknown,
  limits: Readonly<Record<string, Limits>>,
): void {
  if (!isObject(value)) {
    errors.push(`${field} debe ser un objeto`);
    return;
  }
  for (const [name, range] of Object.entries(limits)) {
    checkNumber(errors, `${field}.${name}`, value[name], range);
  }
}

const UTC_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

function checkUtcDate(errors: string[], field: string, value: unknown): void {
  if (typeof value !== 'string' || !UTC_DATE.test(value) || !isRealDate(value)) {
    errors.push(`${field} debe ser una fecha ISO 8601 válida en UTC (terminada en Z)`);
  }
}

/** `Date` acepta días inexistentes como el 30 de febrero y los desplaza al mes siguiente. */
function isRealDate(value: string): boolean {
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19);
}
