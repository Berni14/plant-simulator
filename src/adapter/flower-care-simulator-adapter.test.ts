import { beforeEach, describe, expect, it } from 'vitest';
import type { SensorAdapter } from '../contracts/sensor-adapter.js';
import type { CreateSimulatedSensorInput } from '../contracts/simulator-control.js';
import { validateReading } from '../contracts/validation.js';
import { FlowerCareSimulator } from '../engine/simulator.js';
import { FlowerCareSimulatorAdapter } from './flower-care-simulator-adapter.js';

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
  initialBatteryLevel: 80,
};

let now: number;
let simulator: FlowerCareSimulator;
let adapter: SensorAdapter;

beforeEach(() => {
  now = 0;
  simulator = new FlowerCareSimulator({ now: () => now });
  adapter = new FlowerCareSimulatorAdapter(simulator);
  simulator.create(input);
  simulator.start(ID);
});

describe('FlowerCareSimulatorAdapter', () => {
  it('encuentra solo los sensores conectados', async () => {
    simulator.create({ ...input, sensorId: 'other' });
    simulator.simulateDisconnect('other');
    expect(await adapter.discover()).toEqual([{ deviceId: ID, model: 'flower-care' }]);
  });

  it('devuelve lecturas normalizadas válidas', async () => {
    now += HOUR;
    const reading = await adapter.read(ID);
    expect(validateReading(reading)).toEqual({ ok: true });
    expect(reading).toMatchObject({
      sensorId: ID,
      source: 'simulated',
      measuredAt: '2026-01-15T09:00:00.000Z',
    });
  });

  it('rechaza la promesa si el sensor no existe o está desconectado', async () => {
    await expect(adapter.read('none')).rejects.toMatchObject({ code: 'SENSOR_NOT_FOUND' });
    await expect(adapter.getStatus('none')).rejects.toMatchObject({ code: 'SENSOR_NOT_FOUND' });
    simulator.simulateDisconnect(ID);
    await expect(adapter.read(ID)).rejects.toMatchObject({ code: 'SENSOR_DISCONNECTED' });
  });

  it('informa del estado de un sensor conectado', async () => {
    now += HOUR;
    expect(await adapter.getStatus(ID)).toEqual({
      sensorId: ID,
      connection: 'connected',
      batteryLevel: 80,
      lastSeenAt: '2026-01-15T09:00:00.000Z',
    });
  });

  it('conserva el último contacto mientras está desconectado', async () => {
    now += HOUR;
    simulator.simulateDisconnect(ID);
    now += HOUR;
    simulator.simulateDisconnect(ID);
    expect(await adapter.getStatus(ID)).toMatchObject({
      connection: 'disconnected',
      lastSeenAt: '2026-01-15T09:00:00.000Z',
    });
    simulator.simulateReconnect(ID);
    expect(await adapter.getStatus(ID)).toMatchObject({
      connection: 'connected',
      lastSeenAt: '2026-01-15T10:00:00.000Z',
    });
  });

  it('no tiene último contacto si la simulación arranca desconectada', async () => {
    now += HOUR;
    simulator.simulateDisconnect(ID);
    simulator.stop(ID);
    simulator.start(ID);
    expect(await adapter.getStatus(ID)).toMatchObject({ lastSeenAt: null });
  });
});
