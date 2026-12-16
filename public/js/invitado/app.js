// Celular del invitado: /p/:slug
import { get, post } from '../lib/api.js';
import { $, h, toast } from '../lib/dom.js';
import { iniciarNieve } from '../lib/nieve.js';
import { conectarPosada } from '../lib/socket.js';
import { aplicarTema, mensajeEstado, portada } from './comun.js';
import { vistaEspera } from './espera.js';
import { formularioRegistro } from './registro.js';
import { VISTAS_EXTRA } from './vistas.js';

const slug = location.pathname.split('/')[2] ?? '';
const claveToken = (s) => `posada:token:${s}`;
const app = $('#app');
const avisoConexion = $('#conexion');

iniciarNieve($('.nieve'), { densidad: 0.5 });

const avisoPendiente = sessionStorage.getItem('posada:aviso');
if (avisoPendiente) {
  sessionStorage.removeItem('posada:aviso');
  toast(avisoPendiente, 'info', 9000);
}

const mostrar = (...nodos) => app.replaceChildren(...nodos.filter(Boolean));

// ---------- Vistas por estado (con socket) ----------

const VISTAS = { borrador: vistaEspera, registro: vistaEspera, ...VISTAS_EXTRA };
let vista = null;
let tipoVista = null;

function conectar(token) {
  const ctx = { slug, token, conexion: null };
  ctx.conexion = conectarPosada({
    auth: { rol: 'invitado', slug, token },
    alEstado(snap) {
      aplicarTema(snap.posada.tema);
      document.title = snap.posada.titulo;
      const crear = VISTAS[snap.estado];
      // Registro y borrador comparten la misma vista.
      if (crear !== tipoVista) {
        vista?.destruir?.();
        tipoVista = crear;
        vista = crear(ctx);
        mostrar(vista.raiz);
      }
      vista.actualizar(snap);
    },
    eventos: {
      'posada:redirigir': ({ slug: nuevo }) => {
        localStorage.setItem(claveToken(nuevo), token);
        localStorage.removeItem(claveToken(slug));
        location.replace(`/p/${nuevo}`);
      },
      'invitado:eliminado': () => {
        localStorage.removeItem(claveToken(slug));
        ctx.conexion.cerrar();
        mostrar(mensajeEstado('👋', 'El anfitrión te quitó de la posada', 'Si fue un error, vuelve a escanear el QR para registrarte otra vez.'));
      },
      'posada:borrada': () => {
        localStorage.removeItem(claveToken(slug));
        ctx.conexion.cerrar();
        mostrar(mensajeEstado('🎄', 'Esta posada ya no existe', '¡Gracias por venir!'));
      },
    },
    alRechazo() {
      // El token ya no sirve (reingreso desde otro celular, posada borrada…).
      localStorage.removeItem(claveToken(slug));
      sessionStorage.setItem('posada:aviso', 'Tu sesión se cerró en este celular (¿entraste desde otro?). Si es un error, pídele al anfitrión un enlace de reingreso 🔗');
      location.reload();
    },
    alConexion(ok) {
      avisoConexion.hidden = ok;
    },
  });
}

// ---------- Sin registro ----------

let sondeo = 0;

function sinRegistro(info) {
  clearTimeout(sondeo);
  const { posada } = info;
  aplicarTema(posada.tema);
  document.title = posada.titulo;

  if (posada.estado === 'borrador') {
    mostrar(portada(posada), mensajeEstado('🎄', '¡Aún no abre la posada!', 'En cuanto el anfitrión abra el registro podrás entrar. Esta página se actualiza sola.'));
    // Revisa cada 10 s si ya abrió.
    sondeo = setTimeout(async () => {
      try {
        sinRegistro(await get(`/api/p/${slug}`));
      } catch {
        sinRegistro(info);
      }
    }, 10_000);
    return;
  }
  if (posada.estado !== 'registro') {
    mostrar(
      portada(posada, { compacta: true }),
      mensajeEstado('🗳️', 'La votación ya empezó', 'Ya no se pueden registrar más invitados, ¡pero disfruta la ceremonia en la pantalla! 📺'),
    );
    return;
  }
  if (info.lleno) {
    mostrar(portada(posada), mensajeEstado('🏠', '¡Ya no caben más invitados!', 'La posada llegó a su límite. Pregúntale al anfitrión.'));
    return;
  }
  const { form, enfocar } = formularioRegistro(slug, ({ token }) => {
    localStorage.setItem(claveToken(slug), token);
    toast('¡Ya estás en la posada! 🎉', 'exito');
    conectar(token);
  });
  mostrar(portada(posada), form);
  enfocar();
}

// ---------- Arranque ----------

async function arrancar() {
  // Enlace de reingreso: /p/:slug#r=<código>
  const reingreso = /^#r=([\w-]+)$/.exec(location.hash);
  if (reingreso) {
    history.replaceState(null, '', location.pathname);
    try {
      const { token, invitado } = await post(`/api/p/${slug}/reingreso`, { codigo: reingreso[1] });
      localStorage.setItem(claveToken(slug), token);
      toast(`¡Qué bueno que volviste, ${invitado.nombre}! 🎉`, 'exito');
    } catch (e) {
      toast(e.message, 'error', 6000);
    }
  }

  const token = localStorage.getItem(claveToken(slug));
  let info;
  try {
    info = await get(`/api/p/${slug}`);
  } catch (e) {
    if (e.status === 404 && token) {
      // ¿Cambió el código? Con el token encontramos la posada.
      try {
        const { slug: nuevo } = await get('/api/p/ubicar', { token });
        localStorage.setItem(claveToken(nuevo), token);
        localStorage.removeItem(claveToken(slug));
        location.replace(`/p/${nuevo}`);
        return;
      } catch {
        /* no estaba registrado en ninguna */
      }
    }
    mostrar(
      e.status === 404 || e.status === 400
        ? mensajeEstado('🤔', 'Este código ya no es válido', 'Pídele al anfitrión el QR nuevo.')
        : mensajeEstado('🕯️', 'No pudimos conectar', e.message, h('button', { class: 'boton primario', type: 'button', on: { click: () => location.reload() } }, 'Reintentar')),
    );
    return;
  }

  if (token) {
    try {
      await get(`/api/p/${slug}/yo`, { token });
      conectar(token);
      return;
    } catch (e) {
      if (e.status === 401) localStorage.removeItem(claveToken(slug));
      else {
        mostrar(mensajeEstado('🕯️', 'No pudimos conectar', e.message));
        return;
      }
    }
  }
  sinRegistro(info);
}

arrancar();
