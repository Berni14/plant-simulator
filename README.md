# Plant Assistant: simulador de Flower Care

Simulador de sensores Xiaomi Flower Care para desarrollar y probar Plant Assistant
sin hardware. Genera lecturas de humedad, temperatura, luz y conductividad con el
mismo formato que un sensor físico.

**Estado:** están los contratos (Etapa 2), el motor de simulación en memoria (Etapa 3)
y el adaptador que lo conecta al resto de la app mediante `SensorAdapter`.

## Instalación en otro proyecto

```bash
npm install github:Berni14/plant-simulator
```

npm descarga el repositorio y lo compila. Para fijar una versión, añade `#` y una
etiqueta, rama o commit. El paquete usa módulos ESM e incluye los tipos.

## Desarrollo

```bash
npm install
```

## Uso

```ts
import { FlowerCareSimulator, FlowerCareSimulatorAdapter } from 'plant-assistant-flower-care-simulator';

const simulator = new FlowerCareSimulator();
simulator.create({
  sensorId: 'sensor-1',
  model: 'flower-care',
  scenario: 'LOW_MOISTURE',
  speed: 10,
  seed: 42,
  initialVirtualTime: '2026-01-15T08:00:00Z',
  initialConditions: { moisture: 50, temperature: 20, light: 1000, conductivity: 800 },
});
simulator.start('sensor-1');

// El resto de la app solo conoce el adaptador.
const adapter = new FlowerCareSimulatorAdapter(simulator);
await adapter.read('sensor-1');
```

## Scripts

| Orden | Qué hace |
| --- | --- |
| `npm run typecheck` | Comprueba los tipos |
| `npm test` | Ejecuta las pruebas una vez |
| `npm run test:watch` | Ejecuta las pruebas al guardar cambios |
| `npm run build` | Compila a `dist/`, sin las pruebas |

## Documentación

- Contratos: [src/contracts/](src/contracts/)
- Motor: [src/engine/](src/engine/)
- Adaptador: [src/adapter/](src/adapter/)
- Mejoras de la Etapa 2, pendientes de revisión: [MEJORAS-ETAPA-2.md](MEJORAS-ETAPA-2.md)
