import type { NormalizedReading } from './reading.js';
import type { SensorStatus } from './sensor-status.js';

/** Dispositivo encontrado durante una búsqueda (BLE o virtual). */
export interface DiscoveredDevice {
  readonly deviceId: string;
  readonly model: string;
}

/**
 * Driver común de sensores. Cada fabricante o modelo implementa esta interfaz.
 * El resto de la aplicación solo conoce este contrato, nunca el protocolo concreto.
 */
export interface SensorAdapter {
  /** Identificador estable del adaptador, por ejemplo 'flower-care-simulator'. */
  readonly adapterKey: string;

  discover(): Promise<readonly DiscoveredDevice[]>;

  read(deviceId: string): Promise<NormalizedReading>;

  getStatus(deviceId: string): Promise<SensorStatus>;
}
