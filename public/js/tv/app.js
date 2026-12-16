// Pantalla TV: /tv/:slug?k=<llave>
import { $, h } from '../lib/dom.js';
import { mantenerDespierta } from '../lib/despierta.js';
import { iniciarNieve } from '../lib/nieve.js';
import { sfx } from '../lib/sfx.js';
import { conectarPosada } from '../lib/socket.js';
import { CON_MUSICA, ESCENAS_EXTRA } from './escenas.js';
import { escenaLobby } from './lobby.js';

const slug = location.pathname.split('/')[2] ?? '';
const key = new URLSearchParams(location.search).get('k') ?? '';
const contenedor = $('#escena');

iniciarNieve($('.nieve'), { densidad: 1.2 });

const ESCENAS = { borrador: escenaLobby, registro: escenaLobby, ...ESCENAS_EXTRA };
let escena = null;
let tipo = null;
let estadoActual = null;
const ctx = { conexion: null };
let sinAcceso = false; // tras "llave cambiada" o "posada borrada" el aviso ya no se reemplaza

function avisoTv(emoji, titulo, texto, definitivo = false) {
  if (sinAcceso) return;
  sinAcceso = definitivo;
  escena?.destruir?.();
  escena = null;
  tipo = null;
  contenedor.replaceChildren(
    h('section', { class: 'aviso-tv' }, h('span', { class: 'emoji', 'aria-hidden': 'true' }, emoji), h('h1', { text: titulo }), texto && h('p', { text: texto })),
  );
}

// ---------- Controles ----------

const btnSonido = $('#btn-sonido');
const btnMusica = $('#btn-musica');
function pintarControles() {
  btnSonido.textContent = sfx.silencio ? '🔇' : '🔊';
  btnSonido.setAttribute('aria-label', sfx.silencio ? 'Activar sonido' : 'Silenciar');
  btnMusica.textContent = sfx.musicaActiva ? '🎵' : '🎶';
  btnMusica.style.opacity = sfx.musicaActiva ? '1' : '0.45';
  btnMusica.setAttribute('aria-label', sfx.musicaActiva ? 'Apagar música' : 'Encender música');
}
btnSonido.addEventListener('click', () => {
  sfx.setSilencio(!sfx.silencio);
  pintarControles();
});
btnMusica.addEventListener('click', () => {
  sfx.setMusica(!sfx.musicaActiva);
  if (sfx.musicaActiva && CON_MUSICA.has(estadoActual)) sfx.iniciarMusica();
  pintarControles();
});
pintarControles();

$('#btn-encender').addEventListener('click', async () => {
  $('#encender').hidden = true;
  await sfx.activar();
  sfx.tocar('campanita');
  mantenerDespierta(true);
  try {
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
  } catch {
    /* sin pantalla completa */
  }
  if (CON_MUSICA.has(estadoActual)) sfx.iniciarMusica();
});

// Doble clic: alternar pantalla completa.
document.addEventListener('dblclick', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
});

// ---------- Conexión ----------

if (!/^[a-z0-9]{10}$/.test(slug) || !key) {
  avisoTv('🔑', 'Falta la llave de la pantalla', 'Abre la dirección de la TV que aparece en el panel del anfitrión (pestaña "QR y TV").');
} else {
  ctx.conexion = conectarPosada({
    auth: { rol: 'tv', slug, key },
    alEstado(snap) {
      document.documentElement.dataset.tema = snap.posada.tema;
      document.title = `📺 ${snap.posada.titulo}`;
      estadoActual = snap.estado;
      const crear = ESCENAS[snap.estado];
      if (crear !== tipo) {
        escena?.destruir?.();
        tipo = crear;
        escena = crear(ctx);
        contenedor.replaceChildren(escena.raiz);
      }
      escena.actualizar(snap);
    },
    eventos: {
      'invitado:nuevo': (inv) => escena?.invitadoNuevo?.(inv),
      'voto:progreso': (datos) => escena?.votoProgreso?.(datos),
      'categoria:transicion': (datos) => escena?.transicion?.(datos),
      'ceremonia:paso': (datos) => escena?.pasoCeremonia?.(datos),
      'posada:redirigir': ({ slug: nuevo }) => location.replace(`/tv/${nuevo}?k=${encodeURIComponent(key)}`),
      'tv:llave-cambiada': () =>
        avisoTv('🔑', 'Esta pantalla ya no tiene acceso', 'El anfitrión generó una llave nueva. Abre la dirección nueva desde su panel.', true),
      'posada:borrada': () => avisoTv('🎄', 'Esta posada ya no existe', '¡Gracias por celebrar con nosotros!', true),
    },
    alRechazo: () => avisoTv('🔑', 'No pudimos abrir la pantalla', 'La dirección no es válida o la llave cambió. Cópiala de nuevo desde el panel del anfitrión.'),
    alConexion: (ok) => ($('#reconectando').hidden = ok),
  });
  ctx.ahora = () => ctx.conexion.ahora();
}
