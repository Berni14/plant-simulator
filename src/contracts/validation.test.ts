import { describe, expect, it } from 'vitest';
import type { NormalizedReading } from './reading.js';
import type { ScenarioParameters } from './simulated-sensor.js';
import type { CreateSimulatedSensorInput } from './simulator-control.js';
import { MAX_SEED, validateCreateInput, validateReading } from './validation.js';

const reading: NormalizedReading = {
  sensorId: 'sensor-1',
  source: 'simulated',
  measuredAt: '2026-01-15T10:00:00.000Z',
  values: { moisture: 45, temperature: 21.5 },
};

const input: CreateSimulatedSensorInput = {
  sensorId: 'sensor-1',
  model: 'flower-care',
  scenario: 'NORMAL',
  speed: 1,
  seed: 42,
  initialVirtualTime: '2026-01-15T08:00:00Z',
  initialConditions: { moisture: 50, temperature: 20, light: 1000, conductivity: 800 },
};

const scenarioParameters: ScenarioParameters = {
  moistureLossPerHour: 0.5,
  temperatureMean: 20,
  temperatureAmplitude: 4,
  temperatureDriftPerDay: -1,
  lightPeak: 20_000,
  conductivityVolatility: 10,
  noise: 0.02,
};

describe('validateReading', () => {
  it('acepta una lectura válida', () => {
    expect(validateReading(reading)).toEqual({ ok: true });
  });

  it.each([
    ['no es un objeto', null, 'lectura'],
    ['sin métricas', { ...reading, values: {} }, 'values'],
    ['humedad de 150', { ...reading, values: { moisture: 150 } }, 'values.moisture'],
    ['valor NaN', { ...reading, values: { light: NaN } }, 'values.light'],
    ['métrica desconocida', { ...reading, values: { ph: 7 } }, 'values.ph'],
    ['fecha sin zona horaria', { ...reading, measuredAt: '2026-01-15T10:00:00' }, 'measuredAt'],
    ['fecha inexistente', { ...reading, measuredAt: '2026-02-30T10:00:00Z' }, 'measuredAt'],
    ['origen desconocido', { ...reading, source: 'manual' }, 'source'],
    ['sensorId vacío', { ...reading, sensorId: ' ' }, 'sensorId'],
  ])('rechaza: %s', (_case, value, field) => {
    expect(validateReading(value)).toEqual({
      ok: false,
      errors: [expect.stringContaining(field)],
    });
  });
});

describe('validateCreateInput', () => {
  it.each([
    ['mínima', input],
    ['CUSTOM con parámetros', { ...input, scenario: 'CUSTOM', scenarioParameters }],
    ['semilla máxima', { ...input, seed: MAX_SEED }],
    ['sin planta', { ...input, plantId: null }],
  ])('acepta una entrada: %s', (_case, value) => {
    expect(validateCreateInput(value)).toEqual({ ok: true });
  });

  it.each([
    ['semilla decimal', { ...input, seed: 1.5 }, 'seed'],
    ['semilla negativa', { ...input, seed: -1 }, 'seed'],
    ['semilla demasiado grande', { ...input, seed: MAX_SEED + 1 }, 'seed'],
    ['batería de 150', { ...input, initialBatteryLevel: 150 }, 'initialBatteryLevel'],
    ['velocidad no admitida', { ...input, speed: 3 }, 'speed'],
    ['CUSTOM sin parámetros', { ...input, scenario: 'CUSTOM' }, 'scenarioParameters'],
    [
      'ruido mayor que 1',
      { ...input, scenarioParameters: { ...scenarioParameters, noise: 2 } },
      'scenarioParameters.noise',
    ],
    [
      'falta una condición inicial',
      { ...input, initialConditions: { ...input.initialConditions, light: undefined } },
      'initialConditions.light',
    ],
  ])('rechaza: %s', (_case, value, field) => {
    expect(validateCreateInput(value)).toEqual({
      ok: false,
      errors: [expect.stringContaining(field)],
    });
  });
});
