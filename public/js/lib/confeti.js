// Confeti para la TV (canvas-confetti servido desde el propio servidor). Sin Web Worker: la CSP no lo permite.
import confetti from '/vendor/confetti/confetti.module.mjs';
import { h } from './dom.js';

let lanzar = null;
const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function lanzador() {
  if (!lanzar) {
    const canvas = h('canvas', { class: 'confeti', 'aria-hidden': 'true' });
    document.body.append(canvas);
    lanzar = confetti.create(canvas, { resize: true, useWorker: false });
  }
  return lanzar;
}

const COLORES = ['#e63946', '#2a9d8f', '#f4c430', '#ffffff', '#ff6fb5', '#7bdcff'];

/** Un estallido desde el centro. */
export function estallido(intensidad = 1) {
  if (sinMovimiento()) return;
  lanzador()({
    particleCount: Math.round(140 * intensidad),
    spread: 100,
    startVelocity: 48,
    origin: { y: 0.55 },
    colors: COLORES,
    scalar: 1.3,
  });
}

/** Lluvia desde las dos esquinas durante `ms`. */
export function lluvia(ms = 3500) {
  if (sinMovimiento()) return;
  const fin = Date.now() + ms;
  const disparar = lanzador();
  (function cuadro() {
    disparar({ particleCount: 5, angle: 60, spread: 60, origin: { x: 0, y: 0.75 }, colors: COLORES, scalar: 1.2 });
    disparar({ particleCount: 5, angle: 120, spread: 60, origin: { x: 1, y: 0.75 }, colors: COLORES, scalar: 1.2 });
    if (Date.now() < fin) requestAnimationFrame(cuadro);
  })();
}
