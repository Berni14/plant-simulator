/**
 * Valor pseudoaleatorio en [-1, 1) que depende solo de sus argumentos.
 * Al no tener estado interno, consultarlo no altera los valores siguientes.
 *
 * @param channel Separa series independientes con la misma semilla.
 * @param index Entero; normalmente, un instante o un número de hora.
 */
export function signedNoise(seed: number, channel: number, index: number): number {
  let hash = mix(seed ^ 0x9e3779b9);
  hash = mix(hash ^ channel);
  hash = mix(hash ^ (index >>> 0));
  hash = mix(hash ^ Math.floor(index / 2 ** 32));
  return (hash / 2 ** 32) * 2 - 1;
}

/** Finalizador de MurmurHash3 con una suma previa para que el 0 también se mezcle. */
function mix(value: number): number {
  let h = (value + 0x6d2b79f5) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
