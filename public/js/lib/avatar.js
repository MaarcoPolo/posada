// Foto del invitado o, si no hay, avatar navideño: iniciales sobre un círculo de color con gorrito de Santa.
import { h, iniciales } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const COLORES = ['#c8102e', '#1f7a50', '#c98a12', '#2b6cb0', '#d6246e', '#6b3fa0', '#e06a00', '#0f8a7e'];

function colorDe(nombre) {
  let hash = 0;
  for (const c of nombre) hash = (hash * 31 + c.codePointAt(0)) >>> 0;
  return COLORES[hash % COLORES.length];
}

function svg(tag, atributos = {}, ...hijos) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, String(v));
  el.append(...hijos);
  return el;
}

export function avatarSvg(nombre) {
  const texto = svg(
    'text',
    {
      x: 50,
      y: 66,
      'text-anchor': 'middle',
      'font-family': 'Nunito, sans-serif',
      'font-weight': 900,
      'font-size': iniciales(nombre).length > 1 ? 34 : 40,
      fill: '#fff',
    },
  );
  texto.textContent = iniciales(nombre);
  return svg(
    'svg',
    { viewBox: '0 0 100 100', class: 'avatar avatar-generado', role: 'img', 'aria-label': nombre },
    svg('circle', { cx: 50, cy: 50, r: 50, fill: colorDe(nombre) }),
    svg('circle', { cx: 50, cy: 50, r: 46, fill: 'none', stroke: 'rgba(255,255,255,.25)', 'stroke-width': 3 }),
    texto,
    // Gorrito de Santa
    svg(
      'g',
      { transform: 'rotate(-18 50 18)' },
      svg('path', { d: 'M24 28 C30 6 62 0 76 14 L82 30 Z', fill: '#d42335' }),
      svg('rect', { x: 20, y: 25, width: 62, height: 10, rx: 5, fill: '#f6f6f6' }),
      svg('circle', { cx: 82, cy: 14, r: 6.5, fill: '#f6f6f6' }),
    ),
  );
}

/** Imagen del invitado ({ nombre, foto }) lista para insertar. */
export function avatar(invitado, clase = '') {
  if (invitado.foto) {
    return h('img', { class: `avatar ${clase}`, src: invitado.foto, alt: invitado.nombre, loading: 'lazy', decoding: 'async' });
  }
  const el = avatarSvg(invitado.nombre);
  if (clase) el.classList.add(...clase.split(' ').filter(Boolean));
  return el;
}
