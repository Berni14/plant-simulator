# Mejoras pendientes de la Etapa 2 (contratos)

Instrucciones para corregir los contratos antes de empezar la Etapa 3 (motor de simulación).
Aplica los cambios en orden y ejecuta `npm run typecheck` al terminar cada bloque.

---

## Bloque A — Errores reales

### 1. Añadir la operación `stop`

**Problema:** el estado `stopped` existe, pero no hay ninguna operación que lleve a él.

**Archivo:** `src/contracts/simulator-control.ts`

Añade junto a `start`, `pause`, `resume` y `reset`:

```ts
stop(sensorId: string): SimulatedSensorStatus;
```

Semántica que debe cumplir el motor:

| Operación | Desde | Hasta | Reloj virtual |
| --- | --- | --- | --- |
| `start` | `stopped` | `running` | Arranca desde las condiciones iniciales |
| `pause` | `running` | `paused` | Se congela |
| `resume` | `paused` | `running` | Continúa desde donde se congeló |
| `stop` | `running` o `paused` | `stopped` | Se detiene; el siguiente `start` empieza de cero |
| `reset` | cualquiera | `stopped` | Vuelve a las condiciones iniciales y pone el contador a 0 |

### 2. Separar configuración y estado

**Problema:** `SimulatedSensorConfig` mezcla lo que se configura con lo que cambia durante la simulación. Así `reset` no sabe qué restaurar.

**Archivo:** `src/contracts/simulated-sensor.ts`

- Quita de `SimulatedSensorConfig`: `batteryLevel`, `connected` y `plantId`.
- Añade a `SimulatedSensorConfig`: `initialBatteryLevel` (valor al que vuelve `reset`).
- Añade a `SimulatedSensorStatus`: `batteryLevel`, `connected` y `plantId`.

Resultado esperado:

```ts
export interface SimulatedSensorConfig {
  readonly sensorId: string;
  readonly model: string;
  readonly scenario: Scenario;
  readonly speed: SimulationSpeed;
  readonly seed: number;
  readonly initialConditions: InitialConditions;
  readonly initialBatteryLevel: number;
  readonly scenarioParameters?: ScenarioParameters; // ver punto 5
}

export interface SimulatedSensorStatus {
  readonly config: SimulatedSensorConfig;
  readonly state: SimulationState;
  readonly virtualTime: string;
  readonly readingsGenerated: number;
  readonly batteryLevel: number;
  readonly connected: boolean;
  readonly plantId: string | null;
}
```

Regla: `reset` restaura todo lo que sale de `config`. `plantId` **no** se reinicia, porque el vínculo con la planta no forma parte de la simulación.

### 3. Estado común en el driver

**Problema:** `SensorAdapter` no expone conexión ni batería. Si solo los sensores simulados los tienen, el resto del sistema acabará distinguiendo entre real y simulado.

**Nuevo archivo:** `src/contracts/sensor-status.ts`

```ts
export type ConnectionState = 'connected' | 'disconnected' | 'unknown';

/** Estado de un dispositivo, común a sensores físicos y simulados. */
export interface SensorStatus {
  readonly sensorId: string;
  readonly connection: ConnectionState;
  /** De 0 a 100. `null` si el dispositivo no lo informa. */
  readonly batteryLevel: number | null;
  /** Última comunicación correcta, ISO 8601 UTC. `null` si nunca se ha comunicado. */
  readonly lastSeenAt: string | null;
}
```

**Archivo:** `src/contracts/sensor-adapter.ts` — añade al contrato:

```ts
getStatus(deviceId: string): Promise<SensorStatus>;
```

Exporta el nuevo archivo en `src/contracts/index.ts`.

> No inventes de dónde sale la batería del Flower Care real. Eso se averiguará en la Fase 6. Por eso `batteryLevel` admite `null`.

---

## Bloque B — Huecos sin definir

### 4. Errores tipados

**Nuevo archivo:** `src/contracts/errors.ts`

```ts
export type SimulatorErrorCode =
  | 'SENSOR_NOT_FOUND'
  | 'SENSOR_ALREADY_EXISTS'
  | 'SENSOR_DISCONNECTED'
  | 'INVALID_STATE_TRANSITION'
  | 'INVALID_INPUT';

export class SimulatorError extends Error {
  constructor(
    readonly code: SimulatorErrorCode,
    message: string,
    readonly sensorId?: string,
  ) {
    super(message);
    this.name = 'SimulatorError';
  }
}
```

Reglas que debe cumplir el motor:

- Cualquier operación con un `sensorId` inexistente lanza `SENSOR_NOT_FOUND`.
- `create` con un `sensorId` repetido lanza `SENSOR_ALREADY_EXISTS`.
- `readCurrent` con el sensor desconectado lanza `SENSOR_DISCONNECTED`.
- `pause` sobre un sensor parado (y transiciones similares) lanza `INVALID_STATE_TRANSITION`.

Usa un código estable (`code`) para que el backend pueda traducirlo a respuestas HTTP sin comparar textos.

### 5. Parámetros de evolución (escenario CUSTOM)

**Problema:** la especificación pide configurar también cómo evolucionan las variables, no solo su valor inicial.

**Archivo:** `src/contracts/simulated-sensor.ts`

```ts
/** Parámetros de evolución. Cada escenario predefinido es un conjunto de estos valores. */
export interface ScenarioParameters {
  /** Puntos de humedad que se pierden por hora simulada a 20 °C. */
  readonly moistureLossPerHour: number;
  /** Temperatura media diaria en °C y amplitud del ciclo día–noche. */
  readonly temperatureMean: number;
  readonly temperatureAmplitude: number;
  /** Cambio de la temperatura media por día simulado (rampa). */
  readonly temperatureDriftPerDay: number;
  /** Luz máxima al mediodía en lux. */
  readonly lightPeak: number;
  /** Variación máxima de conductividad por hora, en µS/cm. */
  readonly conductivityVolatility: number;
  /** Ruido relativo de 0 a 1 que se añade a cada lectura. */
  readonly noise: number;
}
```

Regla: con `scenario: 'CUSTOM'`, `scenarioParameters` es obligatorio. Con cualquier otro escenario es opcional y, si se indica, sobrescribe los valores del escenario.

Añade también a `SimulatorControl`:

```ts
setScenarioParameters(sensorId: string, params: ScenarioParameters): SimulatedSensorStatus;
```

### 6. Aclarar `overrideMetric`

**Decisión:** el valor forzado se mantiene hasta que se quite. Así se puede probar una alerta sostenida.

**Archivo:** `src/contracts/simulator-control.ts`

```ts
/** Fuerza el valor de una métrica en todas las lecturas hasta llamar a clearOverride. */
overrideMetric(sensorId: string, metric: Metric, value: number): SimulatedSensorStatus;
/** Quita el valor forzado. Sin `metric`, quita todos. */
clearOverride(sensorId: string, metric?: Metric): SimulatedSensorStatus;
```

Añade a `SimulatedSensorStatus` el campo `overrides: Readonly<Partial<Record<Metric, number>>>`, para que el panel muestre qué valores están forzados.

### 7. Validación en tiempo de ejecución

**Problema:** los tipos de TypeScript desaparecen al compilar. No impiden una batería de 150 ni una humedad de -20.

**Nuevo archivo:** `src/contracts/validation.ts`

Define los límites físicos admitidos y una función por estructura:

```ts
import type { Metric } from './metric.js';

/** Límites físicos admisibles. Fuera de ellos, el valor es imposible, no "malo". */
export const METRIC_LIMITS: Readonly<Record<Metric, { min: number; max: number }>> = {
  moisture: { min: 0, max: 100 },
  temperature: { min: -20, max: 60 },
  light: { min: 0, max: 200_000 },
  conductivity: { min: 0, max: 10_000 },
};

export type ValidationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly errors: readonly string[] };

export function validateReading(reading: unknown): ValidationResult { /* … */ }
export function validateCreateInput(input: unknown): ValidationResult { /* … */ }
```

Notas:

- Los límites son **físicos**, no los rangos de cada especie. Los rangos de especie los evalúa Plant Health.
- Estos límites son una propuesta razonable, no especificaciones del Flower Care. Revísalos cuando tengamos la ficha técnica real.
- Sin dependencias por ahora. Si la validación crece, valoraremos Zod en la Fase 1 y la justificaremos entonces.

### 8. Una lectura no puede estar vacía

Dentro de `validateReading`, rechaza un `values` sin ninguna métrica. Comprueba además:

- `sensorId` es un texto no vacío.
- `source` es `physical` o `simulated`.
- `measuredAt` es una fecha ISO 8601 válida en UTC (termina en `Z`).
- Cada valor es un número finito (no `NaN` ni `Infinity`) dentro de `METRIC_LIMITS`.

---

## Bloque C — Proyecto

### 9. Git, `.gitignore` y README

En la raíz del proyecto:

```bash
git init
```

Crea `.gitignore`:

```gitignore
node_modules/
dist/
coverage/
.env
.env.*
!.env.example
```

Crea `README.md` con: qué es el simulador, cómo instalar (`npm install`), los scripts disponibles y un enlace a este archivo mientras esté pendiente.

Primer commit cuando el bloque A compile:

```bash
git add .
git commit -m "feat(contracts): contratos iniciales del simulador Flower Care"
```

### 10. Configurar Vitest

**Por qué Vitest:** funciona con TypeScript y módulos ESM sin configuración extra, y trae relojes falsos (`vi.useFakeTimers`) para que las pruebas no esperen tiempo real.

```bash
npm install --save-dev vitest
```

Añade en `package.json`:

```json
"scripts": {
  "typecheck": "tsc --noEmit",
  "test": "vitest run",
  "test:watch": "vitest"
}
```

Primera prueba, `src/contracts/validation.test.ts`, con al menos estos casos:

- Una lectura válida pasa.
- Una lectura sin métricas falla.
- Humedad de 150 falla.
- `measuredAt` sin zona horaria falla.
- `source` distinto de `physical` o `simulated` falla.

### 11. Documentar la semilla

**Archivo:** `src/contracts/simulated-sensor.ts`

```ts
/**
 * Semilla del generador pseudoaleatorio. Entero entre 0 y 2^32 - 1.
 * Misma semilla + mismos parámetros + mismo instante virtual = mismos valores.
 */
readonly seed: number;
```

Y en `validateCreateInput`, rechaza semillas que no sean enteras o estén fuera de ese rango.

---

## Comprobación final

Cuando termines los tres bloques:

```bash
npm install
npm run typecheck
npm test
```

Las tres órdenes deben terminar sin errores. Entonces la Etapa 2 queda lista para revisión y podemos empezar la Etapa 3.

## Resumen de archivos

| Archivo | Acción |
| --- | --- |
| `src/contracts/simulator-control.ts` | Modificar (puntos 1, 5, 6) |
| `src/contracts/simulated-sensor.ts` | Modificar (puntos 2, 5, 6, 11) |
| `src/contracts/sensor-adapter.ts` | Modificar (punto 3) |
| `src/contracts/index.ts` | Modificar (exportar archivos nuevos) |
| `src/contracts/sensor-status.ts` | Crear (punto 3) |
| `src/contracts/errors.ts` | Crear (punto 4) |
| `src/contracts/validation.ts` | Crear (puntos 7, 8) |
| `src/contracts/validation.test.ts` | Crear (punto 10) |
| `.gitignore`, `README.md` | Crear (punto 9) |
| `package.json` | Modificar (punto 10) |
