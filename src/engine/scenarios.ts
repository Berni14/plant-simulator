import type {
  Scenario,
  ScenarioParameters,
  SimulatedSensorConfig,
} from '../contracts/simulated-sensor.js';
import { SimulatorError } from '../contracts/errors.js';

const NORMAL: ScenarioParameters = {
  moistureLossPerHour: 0.3,
  temperatureMean: 21,
  temperatureAmplitude: 3,
  temperatureDriftPerDay: 0,
  lightPeak: 15_000,
  conductivityVolatility: 5,
  noise: 0.01,
};

/** Valores orientativos para pruebas, no datos botánicos ni del Flower Care. */
export const SCENARIO_PARAMETERS: Readonly<
  Record<Exclude<Scenario, 'CUSTOM'>, ScenarioParameters>
> = {
  NORMAL,
  LOW_MOISTURE: { ...NORMAL, moistureLossPerHour: 2 },
  LOW_LIGHT: { ...NORMAL, lightPeak: 500 },
  HIGH_TEMPERATURE: { ...NORMAL, temperatureMean: 34, temperatureAmplitude: 4 },
  HIGH_MOISTURE: { ...NORMAL, moistureLossPerHour: 0.02 },
  UNSTABLE_ENVIRONMENT: {
    ...NORMAL,
    temperatureAmplitude: 10,
    conductivityVolatility: 100,
    noise: 0.1,
  },
};

export function resolveParameters(config: SimulatedSensorConfig): ScenarioParameters {
  if (config.scenarioParameters) return config.scenarioParameters;
  if (config.scenario === 'CUSTOM') {
    throw new SimulatorError(
      'INVALID_INPUT',
      'scenarioParameters es obligatorio con el escenario CUSTOM',
      config.sensorId,
    );
  }
  return SCENARIO_PARAMETERS[config.scenario];
}
