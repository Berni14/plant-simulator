import type { NormalizedReading } from '../contracts/reading.js';
import type { DiscoveredDevice, SensorAdapter } from '../contracts/sensor-adapter.js';
import type { SensorStatus } from '../contracts/sensor-status.js';
import type { SimulatorControl } from '../contracts/simulator-control.js';

/**
 * Presenta los sensores simulados como cualquier otro sensor de Plant Assistant.
 * El `deviceId` es el `sensorId` del simulador. Los fallos llegan como promesas
 * rechazadas con `SimulatorError`.
 */
export class FlowerCareSimulatorAdapter implements SensorAdapter {
  readonly adapterKey = 'flower-care-simulator';

  constructor(private readonly simulator: SimulatorControl) {}

  /** Solo encuentra sensores conectados, como una búsqueda por radio. */
  async discover(): Promise<readonly DiscoveredDevice[]> {
    return this.simulator
      .list()
      .filter(({ connected }) => connected)
      .map(({ config }) => ({ deviceId: config.sensorId, model: config.model }));
  }

  async read(deviceId: string): Promise<NormalizedReading> {
    return this.simulator.readCurrent(deviceId);
  }

  /** Funciona también con el sensor desconectado. `lastSeenAt` es tiempo virtual. */
  async getStatus(deviceId: string): Promise<SensorStatus> {
    const { connected, batteryLevel, lastSeenAt } = this.simulator.status(deviceId);
    return {
      sensorId: deviceId,
      connection: connected ? 'connected' : 'disconnected',
      batteryLevel,
      lastSeenAt,
    };
  }
}
