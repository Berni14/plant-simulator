# Plant Assistant: simulador de Flower Care

Simulador de sensores Xiaomi Flower Care para desarrollar y probar Plant Assistant
sin hardware. Genera lecturas de humedad, temperatura, luz y conductividad con el
mismo formato que un sensor físico.

**Estado:** los contratos (Etapa 2) están definidos. El motor de simulación (Etapa 3)
todavía no existe.

## Instalación

```bash
npm install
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
- Mejoras de la Etapa 2, pendientes de revisión: [MEJORAS-ETAPA-2.md](MEJORAS-ETAPA-2.md)
