// Escena "Lobby": título, QR grande, contador y mosaico de selfies que crece en vivo.
import { avatar } from '../lib/avatar.js';
import { h } from '../lib/dom.js';
import { fechaLarga, horaBonita } from '../lib/formato.js';
import { sfx } from '../lib/sfx.js';

/**
 * Busca el tamaño de cara más grande con el que caben n caras en el mosaico.
 * Devuelve { tam (px), conNombre }.
 */
function medirCaras(n, ancho, alto, vw) {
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

export function escenaLobby() {
  const titulo = h('h1', { class: 'titulo-display' });
  const datos = h('p', { class: 'lobby-datos' });
  const mensaje = h('p', { class: 'lobby-mensaje' });
  const contador = h('p', { class: 'contador' });
  const qrImg = h('img', { alt: 'Código QR para unirse' });
  const instruccion = h('p', { class: 'instruccion' });
  const url = h('p', { class: 'url' });
  const qr = h('div', { class: 'lobby-qr' }, qrImg, instruccion, url);
  const mosaico = h('div', { class: 'mosaico', 'aria-label': 'Invitados' });
  const raiz = h('section', { class: 'lobby' }, h('div', { class: 'lobby-info' }, titulo, datos, mensaje, contador), qr, mosaico);

  const caras = new Map(); // id → { el, firma }
  let primeraVez = true;
  let ultimoTotal = 0;
  let slugQr = '';
  const nuevos = new Set();
  let ultimoN = 0;

  /** Ajusta --tam al espacio disponible y oculta los nombres si no caben. */
  function ajustar(n) {
    ultimoN = n;
    const vw = innerWidth / 100;
    const { tam, conNombre } = medirCaras(n, mosaico.clientWidth || innerWidth * 0.5, mosaico.clientHeight || innerHeight * 0.3, vw);
    mosaico.style.setProperty('--tam', `${tam}px`);
    mosaico.classList.toggle('sin-nombres', !conNombre);
  }
  const alCambiarTamano = () => ajustar(ultimoN);
  addEventListener('resize', alCambiarTamano);

  function pintarContador(n) {
    contador.replaceChildren('🎅 ', h('strong', { text: String(n) }), n === 1 ? ' invitado' : ' invitados');
    if (n > ultimoTotal && !primeraVez) {
      contador.classList.remove('salto');
      void contador.offsetWidth;
      contador.classList.add('salto');
    }
    ultimoTotal = n;
  }

  return {
    raiz,
    actualizar(snap) {
      const p = snap.posada;
      titulo.textContent = p.titulo;
      datos.textContent = [p.fecha && `📅 ${fechaLarga(p.fecha)}`, p.hora && `🕖 ${horaBonita(p.hora)}`, p.lugar && `📍 ${p.lugar}`]
        .filter(Boolean)
        .join('   ');
      mensaje.textContent = p.mensajeBienvenida ?? '';
      if (slugQr !== p.slug) {
        slugQr = p.slug;
        qrImg.src = `/api/p/${p.slug}/qr.svg`;
        url.textContent = p.urlInvitado.replace(/^https?:\/\//, '');
      }
      const abierto = snap.estado === 'registro';
      qr.classList.toggle('pausado', !abierto);
      instruccion.textContent = abierto ? 'Escanea para unirte 📱' : '⏳ El registro abre en un momento';
      pintarContador(snap.invitados.length);

      // Diferencias del mosaico: agregar, quitar y actualizar sin re-animar a todos.
      const vivos = new Set();
      ajustar(snap.invitados.length);
      for (const inv of snap.invitados) {
        vivos.add(inv.id);
        const firma = `${inv.nombre}|${inv.foto}`;
        const actual = caras.get(inv.id);
        if (actual?.firma === firma) continue;
        const el = h('figure', { class: 'cara' }, avatar(inv), h('span', { text: inv.nombre }));
        if (!actual && !primeraVez && nuevos.has(inv.id)) el.classList.add('nueva');
        if (actual) actual.el.replaceWith(el);
        else mosaico.append(el);
        caras.set(inv.id, { el, firma });
      }
      for (const [id, { el }] of caras) {
        if (!vivos.has(id)) {
          el.remove();
          caras.delete(id);
        }
      }
      nuevos.clear();
      primeraVez = false;
      if (sfx.activo) sfx.iniciarMusica();
    },
    /** Evento invitado:nuevo: campanita y anuncio. */
    invitadoNuevo(inv) {
      nuevos.add(inv.id);
      sfx.tocar('campanita');
      const anuncio = h('div', { class: 'anuncio', role: 'status' }, `¡Llegó ${inv.nombre}! 🎉`);
      document.body.append(anuncio);
      setTimeout(() => anuncio.remove(), 3300);
    },
    destruir() {
      removeEventListener('resize', alCambiarTamano);
      sfx.detenerMusica();
    },
  };
}
