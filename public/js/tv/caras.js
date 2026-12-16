// Utilidades compartidas por las escenas que muestran caras en la TV.

/**
 * Busca el tamaño de cara más grande con el que caben n caras en el mosaico.
 * Devuelve { tam (px), conNombre }.
 */
export function medirCaras(n, ancho, alto, vw) {
  const hueco = 0.8 * vw;
  const maximo = 9 * vw;
  for (let tam = maximo; tam >= 2.2 * vw; tam -= 2) {
    const conNombre = tam >= 4.2 * vw;
    const alturaNombre = conNombre ? 1.9 * vw : 0;
    const columnas = Math.max(1, Math.floor((ancho + hueco) / (tam + hueco)));
    const filas = Math.ceil(n / columnas);
    if (filas * (tam + alturaNombre + hueco) - hueco <= alto) return { tam, conNombre };
  }
  return { tam: 2.2 * vw, conNombre: false };
}

/** Ajusta --tam de un mosaico al espacio que tiene y oculta los nombres si no caben. */
export function ajustarMosaico(mosaico, n) {
  const vw = innerWidth / 100;
  const { tam, conNombre } = medirCaras(n, mosaico.clientWidth || innerWidth * 0.5, mosaico.clientHeight || innerHeight * 0.3, vw);
  mosaico.style.setProperty('--tam', `${tam}px`);
  mosaico.classList.toggle('sin-nombres', !conNombre);
}
