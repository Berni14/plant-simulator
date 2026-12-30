import { beforeEach, describe, expect, it } from 'vitest';
import type { SimulatorErrorCode } from '../contracts/errors.js';
import type { NormalizedReading } from '../contracts/reading.js';
import { SCENARIOS, type ScenarioParameters } from '../contracts/simulated-sensor.js';
import type { CreateSimulatedSensorInput } from '../contracts/simulator-control.js';
import { validateReading } from '../contracts/validation.js';
import { FlowerCareSimulator } from './simulator.js';

const HOUR = 3_600_000;
const ID = 'sensor-1';

const input: CreateSimulatedSensorInput = {
  sensorId: ID,
  model: 'flower-care',
  scenario: 'NORMAL',
  speed: 1,
  seed: 42,
  initialVirtualTime: '2026-01-15T08:00:00.000Z',
  initialConditions: { moisture: 50, temperature: 20, light: 1000, conductivity: 800 },
};

/** Ambiente estable a 20 °C y sin ruido, para poder calcular los resultados a mano. */
const steady: ScenarioParameters = {
  moistureLossPerHour: 1,
  temperatureMean: 20,
  temperatureAmplitude: 0,
  temperatureDriftPerDay: 0,
  lightPeak: 10_000,
  conductivityVolatility: 0,
  noise: 0,
};
const steadyInput = { ...input, scenario: 'CUSTOM', scenarioParameters: steady } as const;

let now: number;
let simulator: FlowerCareSimulator;

beforeEach(() => {
  now = 1_000_000;
  simulator = new FlowerCareSimulator({ now: () => now });
});

function createRunning(value: CreateSimulatedSensorInput = steadyInput): void {
  simulator.create(value);
  simulator.start(value.sensorId);
}

function read(): NormalizedReading['values'] {
  return simulator.readCurrent(ID).values;
}

function expectError(code: SimulatorErrorCode, action: () => unknown): void {
  expect(action).toThrow(expect.objectContaining({ name: 'SimulatorError', code }));
}

describe('ciclo de vida y reloj', () => {
  it('crea el sensor parado, conectado y con la batería al 100', () => {
    expect(simulator.create(input)).toMatchObject({
      state: 'stopped',
      virtualTime: input.initialVirtualTime,
      readingsGenerated: 0,
      batteryLevel: 100,
      connected: true,
      plantId: null,
      overrides: {},
    });
  });

  it('avanza según la velocidad, también si cambia en marcha', () => {
    createRunning();
    now += HOUR;
    simulator.setSpeed(ID, 10);
    now += HOUR;
    expect(simulator.status(ID).virtualTime).toBe('2026-01-15T19:00:00.000Z');
  });

  it('congela el reloj en pausa y continúa al reanudar', () => {
    createRunning();
    now += HOUR;
    simulator.pause(ID);
    now += 5 * HOUR;
    expect(simulator.status(ID).virtualTime).toBe('2026-01-15T09:00:00.000Z');
    simulator.resume(ID);
    now += HOUR;
    expect(simulator.status(ID).virtualTime).toBe('2026-01-15T10:00:00.000Z');
    expect(read().moisture).toBe(48);
  });

  it('no retrocede si el reloj del sistema retrocede', () => {
    createRunning();
    now += HOUR;
    simulator.status(ID);
    now -= HOUR / 2;
    expect(simulator.status(ID).virtualTime).toBe('2026-01-15T09:00:00.000Z');
  });

  it('empieza de cero tras stop y start', () => {
    createRunning();
    now += 10 * HOUR;
    simulator.stop(ID);
    now += HOUR;
    expect(read().moisture).toBe(40);
    simulator.start(ID);
    expect(simulator.readCurrent(ID)).toMatchObject({
      measuredAt: input.initialVirtualTime,
      values: input.initialConditions,
    });
  });

  it('reset restaura la simulación y conserva la planta', () => {
    const initial = simulator.create({ ...steadyInput, initialBatteryLevel: 80, plantId: 'p1' });
    simulator.start(ID);
    now += HOUR;
    read();
    simulator.setBatteryLevel(ID, 5);
    simulator.overrideMetric(ID, 'light', 1);
    simulator.simulateDisconnect(ID);
    expect(simulator.reset(ID)).toEqual(initial);
    expect(read()).toEqual(input.initialConditions);
  });

  it('rechaza las transiciones no válidas', () => {
    simulator.create(input);
    for (const operation of ['pause', 'resume', 'stop'] as const) {
      expectError('INVALID_STATE_TRANSITION', () => simulator[operation](ID));
    }
    simulator.start(ID);
    expectError('INVALID_STATE_TRANSITION', () => simulator.start(ID));
    expectError('INVALID_STATE_TRANSITION', () => simulator.resume(ID));
    simulator.pause(ID);
    expectError('INVALID_STATE_TRANSITION', () => simulator.pause(ID));
    expectError('INVALID_STATE_TRANSITION', () => simulator.start(ID));
  });
});

describe('determinismo', () => {
  const run = (value: CreateSimulatedSensorInput, readEvery: number): NormalizedReading => {
    let time = 0;
    const engine = new FlowerCareSimulator({ now: () => time });
    engine.create(value);
    engine.start(ID);
    const advance = (until: number): void => {
      while (time < until) {
        time = Math.min(until, time + readEvery);
        engine.readCurrent(ID);
      }
    };
    advance(7.3 * HOUR);
    engine.simulateWatering(ID, 70);
    advance(20 * HOUR);
    engine.setScenario(ID, 'HIGH_TEMPERATURE');
    advance(40.7 * HOUR);
    return engine.readCurrent(ID);
  };
  const unstable = { ...input, scenario: 'UNSTABLE_ENVIRONMENT' } as const;

  it('da los mismos valores aunque cambie la frecuencia de lectura', () => {
    expect(run(unstable, 97_001)).toEqual(run(unstable, 100 * HOUR));
  });

  it('da valores distintos con otra semilla', () => {
    expect(run({ ...unstable, seed: 43 }, HOUR).values).not.toEqual(run(unstable, HOUR).values);
  });
});

describe('evolución del ambiente', () => {
  it.each(SCENARIOS.filter((scenario) => scenario !== 'CUSTOM'))(
    '%s parte de las condiciones iniciales y genera lecturas válidas durante 30 días',
    (scenario) => {
      createRunning({ ...input, scenario });
      expect(Math.abs((read().moisture ?? 0) - 50)).toBeLessThanOrEqual(5);
      for (let hour = 0; hour < 720; hour += 1) {
        now += HOUR;
        expect(validateReading(simulator.readCurrent(ID))).toEqual({ ok: true });
      }
    },
  );

  it('pierde más humedad con calor', () => {
    createRunning();
    createRunning({
      ...steadyInput,
      sensorId: 'hot',
      scenarioParameters: { ...steady, temperatureMean: 35 },
    });
    now += 24 * HOUR;
    expect(read().moisture).toBe(26);
    expect(simulator.readCurrent('hot').values.moisture).toBeLessThan(26);
  });

  it('tiene luz máxima a mediodía y oscuridad de noche', () => {
    createRunning();
    now += 28 * HOUR;
    expect(read().light).toBe(10_000);
    now += 12 * HOUR;
    expect(read().light).toBe(0);
  });

  it('aplica la rampa de temperatura', () => {
    createRunning({
      ...steadyInput,
      scenarioParameters: { ...steady, temperatureDriftPerDay: 2 },
    });
    now += 72 * HOUR;
    expect(read().temperature).toBe(26);
  });

  it('cambia de escenario sin saltos y después converge', () => {
    createRunning();
    now += 5 * HOUR;
    const before = read();
    simulator.setScenarioParameters(ID, { ...steady, temperatureMean: 35, lightPeak: 100 });
    expect(read()).toEqual(before);
    now += 48 * HOUR;
    expect(read().temperature).toBe(35);
  });

  it('el riego sube la humedad y nunca la baja', () => {
    createRunning();
    now += 10 * HOUR;
    simulator.simulateWatering(ID, 80);
    expect(read().moisture).toBe(80);
    simulator.simulateWatering(ID, 30);
    expect(read().moisture).toBe(80);
    now += HOUR;
    expect(read().moisture).toBe(79);
  });
});

describe('controles', () => {
  it('mantiene el valor forzado hasta quitarlo', () => {
    createRunning();
    simulator.overrideMetric(ID, 'moisture', 3);
    simulator.overrideMetric(ID, 'light', 7);
    now += HOUR;
    expect(read()).toMatchObject({ moisture: 3, light: 7 });
    expect(simulator.clearOverride(ID, 'moisture').overrides).toEqual({ light: 7 });
    expect(read().moisture).toBe(49);
    expect(simulator.clearOverride(ID).overrides).toEqual({});
  });

  it('no permite leer desconectado, pero el ambiente sigue avanzando', () => {
    createRunning();
    simulator.simulateDisconnect(ID);
    now += HOUR;
    expectError('SENSOR_DISCONNECTED', () => simulator.readCurrent(ID));
    expect(simulator.simulateReconnect(ID).readingsGenerated).toBe(0);
    expect(read().moisture).toBe(49);
  });

  it('setInitialConditions solo afecta al siguiente arranque', () => {
    createRunning();
    simulator.setInitialConditions(ID, { ...input.initialConditions, moisture: 90 });
    expect(read().moisture).toBe(50);
    simulator.stop(ID);
    simulator.start(ID);
    expect(read().moisture).toBe(90);
  });

  it('al cambiar de escenario descarta los parámetros anteriores', () => {
    simulator.create(steadyInput);
    expect(simulator.setScenario(ID, 'LOW_LIGHT').config).not.toHaveProperty('scenarioParameters');
    expectError('INVALID_INPUT', () => simulator.setScenario(ID, 'CUSTOM'));
    expect(simulator.status(ID).config.scenario).toBe('LOW_LIGHT');
  });

  it('mantiene los sensores independientes', () => {
    createRunning();
    simulator.create({ ...input, sensorId: 'other' });
    const other = simulator.status('other');
    now += HOUR;
    simulator.setBatteryLevel(ID, 1);
    simulator.assignPlant(ID, 'p1');
    expect(simulator.status('other')).toEqual(other);
    expect(simulator.list().map(({ config }) => config.sensorId)).toEqual([ID, 'other']);
  });

  it('no comparte la configuración con quien lo crea', () => {
    const conditions = { ...input.initialConditions };
    simulator.create({ ...input, initialConditions: conditions });
    conditions.moisture = 1;
    expect(simulator.status(ID).config.initialConditions.moisture).toBe(50);
  });

  it('informa de ids inexistentes y repetidos', () => {
    simulator.create(input);
    expectError('SENSOR_ALREADY_EXISTS', () => simulator.create(input));
    simulator.remove(ID);
    expectError('SENSOR_NOT_FOUND', () => simulator.status(ID));
    expectError('SENSOR_NOT_FOUND', () => simulator.remove(ID));
  });

  it('rechaza argumentos no válidos sin cambiar el estado', () => {
    const before = simulator.create(input);
    expectError('INVALID_INPUT', () => simulator.create({ ...input, sensorId: '' }));
    expectError('INVALID_INPUT', () => simulator.setBatteryLevel(ID, 101));
    expectError('INVALID_INPUT', () => simulator.overrideMetric(ID, 'moisture', -1));
    expectError('INVALID_INPUT', () => simulator.overrideMetric(ID, 'ph' as never, 7));
    expectError('INVALID_INPUT', () => simulator.simulateWatering(ID, NaN));
    expectError('INVALID_INPUT', () => simulator.setSpeed(ID, 3 as never));
    expectError('INVALID_INPUT', () => simulator.setScenarioParameters(ID, undefined as never));
    expectError('INVALID_INPUT', () => simulator.assignPlant(ID, ''));
    expectError('INVALID_STATE_TRANSITION', () => simulator.simulateWatering(ID, 60));
    expect(simulator.status(ID)).toEqual(before);
  });
});
