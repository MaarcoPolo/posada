// Tarjeta imprimible con el QR y los datos de la posada.
import { get } from '../lib/api.js';
import { $, h } from '../lib/dom.js';
import { fechaLarga, horaBonita } from '../lib/formato.js';

const params = new URLSearchParams(location.search);
const id = params.get('id');
const tamano = params.get('tamano') === 'pantalla' ? 'pantalla' : 'media-carta';
const hoja = $('#hoja');

/** Decoración superior según el tema: guirnalda, copos o papel picado. */
function decoracion(tema) {
  if (tema === 'mexicana') {
    return h('div', { class: 'papel-picado', 'aria-hidden': 'true' }, ...Array.from({ length: 9 }, () => h('span')));
  }
  if (tema === 'nevada') {
    return h('div', { class: 'copos', 'aria-hidden': 'true' }, '❄ ✦ ❅ ✦ ❄ ✦ ❅ ✦ ❄');
  }
  return h('div', { class: 'guirnalda', 'aria-hidden': 'true' });
}

function dato(icono, texto) {
  return texto && h('li', {}, h('span', { 'aria-hidden': 'true' }, icono), h('span', { text: texto }));
}

try {
  const { posada: p } = await get(`/api/posadas/${encodeURIComponent(id)}`);
  document.documentElement.dataset.tema = p.tema;
  document.title = `Tarjeta · ${p.tituloEfectivo}`;
  hoja.className = `hoja ${tamano}`;

  const fecha = [p.fecha && fechaLarga(p.fecha), p.hora && horaBonita(p.hora)].filter(Boolean).join(' · ');
  hoja.replaceChildren(
    h(
      'article',
      { class: 'tarjeta-posada' },
      decoracion(p.tema),
      h(
        'div',
        { class: 'tarjeta-info' },
        h('p', { class: 'invitacion', text: 'Te invitamos a' }),
        h('h1', { class: 'titulo-display', text: p.tituloEfectivo }),
        h('ul', { class: 'datos' }, dato('📅', fecha), dato('📍', p.lugar), dato('🏠', p.anfitrion && `Anfitrión: ${p.anfitrion}`)),
        p.mensajeBienvenida && h('p', { class: 'mensaje', text: p.mensajeBienvenida }),
      ),
      h(
        'div',
        { class: 'tarjeta-qr' },
        h('img', { src: `/api/posadas/${p.id}/qr.svg`, alt: `Código QR para unirse: ${p.urlInvitado}` }),
        h('p', { class: 'instruccion', text: 'Escanea para unirte y votar 📱' }),
        h('p', { class: 'url', text: p.urlInvitado.replace(/^https?:\/\//, '') }),
      ),
    ),
  );

  const otro = tamano === 'pantalla' ? 'media-carta' : 'pantalla';
  const cambiar = $('#cambiar-tamano');
  cambiar.href = `?id=${encodeURIComponent(id)}&tamano=${otro}`;
  cambiar.textContent = otro === 'pantalla' ? '🖥️ Ver para pantalla' : '📄 Ver media carta';
  $('#imprimir').addEventListener('click', () => window.print());
} catch (e) {
  if (e.status === 401) location.replace('/');
  else hoja.replaceChildren(h('p', { class: 'aviso aviso-error', text: e.message }));
}
