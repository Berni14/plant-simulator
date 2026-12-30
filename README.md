# Plant Assistant: simulador de Flower Care

Simulador de sensores Xiaomi Flower Care para desarrollar y probar Plant Assistant
sin hardware. Genera lecturas de humedad, temperatura, luz y conductividad con el
mismo formato que un sensor físico.

**Estado:** están los contratos (Etapa 2) y el motor de simulación en memoria (Etapa 3).
Falta el adaptador que lo conecta al resto de la app mediante `SensorAdapter`.

## Instalación

```bash
npm install
```

## Uso

```ts
import { FlowerCareSimulator } from './src/index.js';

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
simulator.readCurrent('sensor-1');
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
- Mejoras de la Etapa 2, pendientes de revisión: [MEJORAS-ETAPA-2.md](MEJORAS-ETAPA-2.md)
