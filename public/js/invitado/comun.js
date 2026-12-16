// Piezas compartidas por las vistas del invitado.
import { avatar } from '../lib/avatar.js';
import { h } from '../lib/dom.js';
import { fechaLarga, horaBonita } from '../lib/formato.js';

export function portada(posada, { compacta = false } = {}) {
  const datos = [
    posada.fecha && `📅 ${fechaLarga(posada.fecha)}`,
    posada.hora && `🕖 ${horaBonita(posada.hora)}`,
    posada.lugar && `📍 ${posada.lugar}`,
  ].filter(Boolean);
  return h(
    'header',
    { class: 'portada' },
    h('h1', { class: 'titulo-display', text: posada.titulo }),
    !compacta && datos.length > 0 && h('ul', { class: 'portada-datos' }, ...datos.map((d) => h('li', { text: d }))),
    !compacta && posada.mensajeBienvenida && h('p', { class: 'portada-mensaje', text: posada.mensajeBienvenida }),
  );
}

export function mensajeEstado(emoji, titulo, texto, ...extra) {
  return h(
    'section',
    { class: 'tarjeta mensaje-estado', role: 'status' },
    h('span', { class: 'emoji-grande', 'aria-hidden': 'true' }, emoji),
    h('h2', { text: titulo }),
    texto && h('p', { text: texto }),
    ...extra,
  );
}

export function marcoSelfie(invitado, insignia) {
  return h('div', { class: 'selfie-marco' }, avatar(invitado), insignia && h('span', { class: 'insignia', 'aria-hidden': 'true' }, insignia));
}

export function aplicarTema(tema) {
  document.documentElement.dataset.tema = tema;
}
