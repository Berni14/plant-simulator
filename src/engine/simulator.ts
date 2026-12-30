import { SimulatorError } from '../contracts/errors.js';
import type { Metric } from '../contracts/metric.js';
import type { NormalizedReading } from '../contracts/reading.js';
import type {
  InitialConditions,
  Scenario,
  ScenarioParameters,
  SimulatedSensorConfig,
  SimulatedSensorStatus,
  SimulationSpeed,
  SimulationState,
} from '../contracts/simulated-sensor.js';
import type { CreateSimulatedSensorInput, SimulatorControl } from '../contracts/simulator-control.js';
import {
  validateBatteryLevel,
  validateCreateInput,
  validateMetricValue,
  type ValidationResult,
} from '../contracts/validation.js';
import { Environment } from './environment.js';
import { resolveParameters } from './scenarios.js';

const DEFAULT_BATTERY_LEVEL = 100;

interface Sensor {
  config: SimulatedSensorConfig;
  state: SimulationState;
  environment: Environment;
  virtualTime: number;
  /** Hora real de la última actualización de `virtualTime`. */
  syncedAt: number;
  readingsGenerated: number;
  batteryLevel: number;
  connected: boolean;
  /** Instante virtual de la desconexión. Solo se usa mientras `connected` es falso. */
  disconnectedAt: number | null;
  plantId: string | null;
  overrides: Partial<Record<Metric, number>>;
}

export interface FlowerCareSimulatorOptions {
  /** Reloj real en milisegundos. Por defecto, `Date.now`. */
  readonly now?: () => number;
}

/**
 * Motor de simulación en memoria. No usa temporizadores: cada sensor se pone al
 * día cuando se consulta, a partir del tiempo real transcurrido y su velocidad.
 */
export class FlowerCareSimulator implements SimulatorControl {
  private readonly sensors = new Map<string, Sensor>();
  private readonly now: () => number;

  constructor(options: FlowerCareSimulatorOptions = {}) {
    this.now = options.now ?? (() => Date.now());
  }

  create(input: CreateSimulatedSensorInput): SimulatedSensorStatus {
    assertValid(validateCreateInput(input));
    if (this.sensors.has(input.sensorId)) {
      throw new SimulatorError(
        'SENSOR_ALREADY_EXISTS',
        `Ya existe un sensor con el id ${input.sensorId}`,
        input.sensorId,
      );
    }

    const config = freezeConfig({
      sensorId: input.sensorId,
      model: input.model,
      scenario: input.scenario,
      speed: input.speed,
      seed: input.seed,
      initialVirtualTime: input.initialVirtualTime,
      initialConditions: input.initialConditions,
      initialBatteryLevel: input.initialBatteryLevel ?? DEFAULT_BATTERY_LEVEL,
      ...(input.scenarioParameters && { scenarioParameters: input.scenarioParameters }),
    });
    const sensor: Sensor = {
      config,
      state: 'stopped',
      ...initialSimulation(config),
      syncedAt: this.now(),
      readingsGenerated: 0,
      batteryLevel: config.initialBatteryLevel,
      connected: true,
      disconnectedAt: null,
      plantId: input.plantId ?? null,
      overrides: {},
    };
    this.sensors.set(config.sensorId, sensor);
    return toStatus(sensor);
  }

  remove(sensorId: string): void {
    this.find(sensorId);
    this.sensors.delete(sensorId);
  }

  start(sensorId: string): SimulatedSensorStatus {
    const sensor = this.transition(sensorId, 'start', ['stopped'], 'running');
    Object.assign(sensor, initialSimulation(sensor.config));
    // El reloj vuelve al inicio: una desconexión anterior quedaría en el futuro.
    sensor.disconnectedAt = null;
    return toStatus(sensor);
  }

  pause(sensorId: string): SimulatedSensorStatus {
    return toStatus(this.transition(sensorId, 'pause', ['running'], 'paused'));
  }

  resume(sensorId: string): SimulatedSensorStatus {
    return toStatus(this.transition(sensorId, 'resume', ['paused'], 'running'));
  }

  stop(sensorId: string): SimulatedSensorStatus {
    return toStatus(this.transition(sensorId, 'stop', ['running', 'paused'], 'stopped'));
  }

  reset(sensorId: string): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    Object.assign(sensor, initialSimulation(sensor.config));
    sensor.state = 'stopped';
    sensor.readingsGenerated = 0;
    sensor.batteryLevel = sensor.config.initialBatteryLevel;
    sensor.connected = true;
    sensor.overrides = {};
    return toStatus(sensor);
  }

  setScenario(
    sensorId: string,
    scenario: Scenario,
    params?: ScenarioParameters,
  ): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    const { scenarioParameters: _previous, ...rest } = sensor.config;
    updateConfig(sensor, {
      ...rest,
      scenario,
      ...(params !== undefined && { scenarioParameters: params }),
    });
    sensor.environment.setParameters(sensor.virtualTime, resolveParameters(sensor.config));
    return toStatus(sensor);
  }

  setScenarioParameters(sensorId: string, params: ScenarioParameters): SimulatedSensorStatus {
    const { scenario } = this.find(sensorId).config;
    // Se pasa `null` en lugar de `undefined` para que se rechace en vez de omitirse.
    return this.setScenario(sensorId, scenario, params ?? null);
  }

  setSpeed(sensorId: string, speed: SimulationSpeed): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    updateConfig(sensor, { ...sensor.config, speed });
    return toStatus(sensor);
  }

  setInitialConditions(sensorId: string, conditions: InitialConditions): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    updateConfig(sensor, { ...sensor.config, initialConditions: conditions });
    return toStatus(sensor);
  }

  assignPlant(sensorId: string, plantId: string | null): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    assertValid(validateCreateInput({ ...sensor.config, plantId }), sensorId);
    sensor.plantId = plantId;
    return toStatus(sensor);
  }

  simulateWatering(sensorId: string, targetMoisture: number): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    assertValid(validateMetricValue('moisture', targetMoisture), sensorId);
    if (sensor.state === 'stopped') throw invalidTransition(sensor, 'simulateWatering');
    sensor.environment.water(sensor.virtualTime, targetMoisture);
    return toStatus(sensor);
  }

  overrideMetric(sensorId: string, metric: Metric, value: number): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    assertValid(validateMetricValue(metric, value), sensorId);
    sensor.overrides = { ...sensor.overrides, [metric]: value };
    return toStatus(sensor);
  }

  clearOverride(sensorId: string, metric?: Metric): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    if (metric === undefined) {
      sensor.overrides = {};
    } else {
      const { [metric]: _removed, ...rest } = sensor.overrides;
      sensor.overrides = rest;
    }
    return toStatus(sensor);
  }

  simulateDisconnect(sensorId: string): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    if (sensor.connected) sensor.disconnectedAt = sensor.virtualTime;
    sensor.connected = false;
    return toStatus(sensor);
  }

  simulateReconnect(sensorId: string): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    sensor.connected = true;
    return toStatus(sensor);
  }

  setBatteryLevel(sensorId: string, level: number): SimulatedSensorStatus {
    const sensor = this.find(sensorId);
    assertValid(validateBatteryLevel(level), sensorId);
    sensor.batteryLevel = level;
    return toStatus(sensor);
  }

  readCurrent(sensorId: string): NormalizedReading {
    const sensor = this.find(sensorId);
    if (!sensor.connected) {
      throw new SimulatorError(
        'SENSOR_DISCONNECTED',
        `El sensor ${sensorId} está desconectado`,
        sensorId,
      );
    }
    sensor.readingsGenerated += 1;
    return {
      sensorId,
      source: 'simulated',
      measuredAt: toIso(sensor.virtualTime),
      values: { ...sensor.environment.measureAt(sensor.virtualTime), ...sensor.overrides },
    };
  }

  status(sensorId: string): SimulatedSensorStatus {
    return toStatus(this.find(sensorId));
  }

  list(): readonly SimulatedSensorStatus[] {
    return [...this.sensors.keys()].map((sensorId) => this.status(sensorId));
  }

  /** Busca el sensor y pone al día su reloj virtual. */
  private find(sensorId: string): Sensor {
    const sensor = this.sensors.get(sensorId);
    if (!sensor) {
      throw new SimulatorError('SENSOR_NOT_FOUND', `No existe el sensor ${sensorId}`, sensorId);
    }
    const now = this.now();
    if (sensor.state === 'running') {
      // Si el reloj del sistema retrocede, el tiempo virtual se detiene pero no retrocede.
      const elapsed = Math.max(0, now - sensor.syncedAt);
      sensor.virtualTime += Math.round(elapsed * sensor.config.speed);
    }
    sensor.syncedAt = now;
    return sensor;
  }

  private transition(
    sensorId: string,
    operation: string,
    from: readonly SimulationState[],
    to: SimulationState,
  ): Sensor {
    const sensor = this.find(sensorId);
    if (!from.includes(sensor.state)) throw invalidTransition(sensor, operation);
    sensor.state = to;
    return sensor;
  }
}

function initialSimulation(
  config: SimulatedSensorConfig,
): Pick<Sensor, 'virtualTime' | 'environment'> {
  const virtualTime = Date.parse(config.initialVirtualTime);
  return {
    virtualTime,
    environment: new Environment(
      config.seed,
      resolveParameters(config),
      virtualTime,
      config.initialConditions,
    ),
  };
}

function updateConfig(sensor: Sensor, config: SimulatedSensorConfig): void {
  assertValid(validateCreateInput(config), config.sensorId);
  sensor.config = freezeConfig(config);
}

/** Copia y congela la configuración para que nadie la modifique desde fuera. */
function freezeConfig(config: SimulatedSensorConfig): SimulatedSensorConfig {
  return Object.freeze({
    ...config,
    initialConditions: Object.freeze({ ...config.initialConditions }),
    ...(config.scenarioParameters && {
      scenarioParameters: Object.freeze({ ...config.scenarioParameters }),
    }),
  });
}

function toStatus(sensor: Sensor): SimulatedSensorStatus {
  const lastSeenAt = sensor.connected ? sensor.virtualTime : sensor.disconnectedAt;
  return {
    config: sensor.config,
    state: sensor.state,
    virtualTime: toIso(sensor.virtualTime),
    readingsGenerated: sensor.readingsGenerated,
    batteryLevel: sensor.batteryLevel,
    connected: sensor.connected,
    lastSeenAt: lastSeenAt === null ? null : toIso(lastSeenAt),
    plantId: sensor.plantId,
    overrides: { ...sensor.overrides },
  };
}

function toIso(time: number): string {
  return new Date(time).toISOString();
}

function invalidTransition(sensor: Sensor, operation: string): SimulatorError {
  const { sensorId } = sensor.config;
  return new SimulatorError(
    'INVALID_STATE_TRANSITION',
    `No se puede ejecutar ${operation} con el sensor ${sensorId} en estado ${sensor.state}`,
    sensorId,
  );
}

function assertValid(result: ValidationResult, sensorId?: string): void {
  if (!result.ok) throw new SimulatorError('INVALID_INPUT', result.errors.join('; '), sensorId);
}
