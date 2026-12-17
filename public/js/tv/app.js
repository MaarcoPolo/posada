// Pantalla TV: /tv (pide el código), /tv/<código de 4 números> o la dirección larga anterior, /tv/:slug?k=<llave>
import { $, h } from '../lib/dom.js';
import { mantenerDespierta } from '../lib/despierta.js';
import { iniciarNieve } from '../lib/nieve.js';
import { sfx } from '../lib/sfx.js';
import { conectarPosada } from '../lib/socket.js';
import { canjearCodigo, esCodigo, pedirCodigo } from './codigo.js';
import { CON_MUSICA, ESCENAS_EXTRA } from './escenas.js';
import { escenaLobby } from './lobby.js';

const ruta = location.pathname.split('/')[2] ?? '';
const llave = new URLSearchParams(location.search).get('k') ?? '';
const contenedor = $('#escena');

iniciarNieve($('.nieve'), { densidad: 1.2 });

const ESCENAS = { borrador: escenaLobby, registro: escenaLobby, ...ESCENAS_EXTRA };
let escena = null;
let tipo = null;
let estadoActual = null;
const ctx = { conexion: null };
let sinAcceso = false; // tras "posada borrada" el aviso ya no se reemplaza

function avisoTv(emoji, titulo, texto) {
  sinAcceso = true;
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

async function encender() {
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
}
$('#btn-encender').addEventListener('click', encender);

// Doble clic: alternar pantalla completa.
document.addEventListener('dblclick', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
});

// ---------- Conexión ----------

function conectar({ slug, key }) {
  // Con la llave en la dirección, recargar la página no vuelve a pedir el código.
  history.replaceState(null, '', `/tv/${slug}?k=${encodeURIComponent(key)}`);
  ctx.conexion = conectarPosada({
    auth: { rol: 'tv', slug, key },
    alEstado(snap) {
      document.documentElement.dataset.tema = snap.posada.tema;
      document.title = `📺 ${snap.posada.titulo}`;
      const primero = estadoActual === null;
      estadoActual = snap.estado;
      const crear = ESCENAS[snap.estado];
      if (crear !== tipo) {
        escena?.destruir?.();
        tipo = crear;
        escena = crear(ctx);
        contenedor.replaceChildren(escena.raiz);
      }
      escena.actualizar(snap);
      // Si entró con el teclado, "encender" corrió antes de saber el estado: la música empieza aquí.
      if (primero && $('#encender').hidden && CON_MUSICA.has(estadoActual)) sfx.iniciarMusica();
    },
    eventos: {
      'invitado:nuevo': (inv) => escena?.invitadoNuevo?.(inv),
      'voto:progreso': (datos) => escena?.votoProgreso?.(datos),
      'categoria:transicion': (datos) => escena?.transicion?.(datos),
      'ceremonia:paso': (datos) => escena?.pasoCeremonia?.(datos),
      'posada:redirigir': ({ slug: nuevo }) => location.replace(`/tv/${nuevo}?k=${encodeURIComponent(key)}`),
      'posada:borrada': () => avisoTv('🎄', 'Esta posada ya no existe', '¡Gracias por celebrar con nosotros!'),
    },
    // Llave cambiada o dirección vieja: se pide el código de nuevo.
    alRechazo: () => !sinAcceso && abrirConTeclado('Esta pantalla ya no tiene acceso. Escribe el código que aparece en el panel.'),
    alConexion: (ok) => ($('#reconectando').hidden = ok),
  });
  ctx.ahora = () => ctx.conexion.ahora();
}

async function abrirConTeclado(error) {
  $('#encender').hidden = true;
  $('#reconectando').hidden = true;
  escena?.destruir?.();
  escena = null;
  tipo = null;
  estadoActual = null;
  history.replaceState(null, '', '/tv');
  const acceso = await pedirCodigo(contenedor, error);
  contenedor.replaceChildren();
  conectar(acceso);
  // Teclear el código ya cuenta como interacción: se enciende sin pedir otro clic.
  encender();
}

async function abrirConCodigo(codigo) {
  try {
    conectar(await canjearCodigo(codigo));
  } catch (e) {
    abrirConTeclado(e.message);
  }
}

if (llave) conectar({ slug: ruta, key: llave });
else if (esCodigo(ruta)) abrirConCodigo(ruta);
else abrirConTeclado();
