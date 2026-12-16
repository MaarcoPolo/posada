// Editor de una posada: cabecera con estado y acción principal + pestañas.
import { get, post } from '../lib/api.js';
import { confirmar, h, ocupado, toast } from '../lib/dom.js';
import { ESTADOS } from '../lib/formato.js';
import { manejarError } from '../lib/sesion.js';
import { conectarPosada } from '../lib/socket.js';
import { pestanaCategorias } from './categorias.js';
import { pestanaDatos } from './datos.js';
import { pestanaEnVivo } from './envivo.js';
import { pestanaInvitados } from './invitados.js';
import { pestanaQr } from './qr.js';

const PESTANAS = [
  { id: 'datos', etiqueta: '📝 Datos', render: pestanaDatos },
  { id: 'categorias', etiqueta: '🏆 Categorías', contador: (p) => p.totales.categorias, render: pestanaCategorias },
  { id: 'invitados', etiqueta: '👥 Invitados', contador: (p) => p.totales.invitados, render: pestanaInvitados },
  { id: 'qr', etiqueta: '📱 QR y TV', render: pestanaQr },
  { id: 'envivo', etiqueta: '🔴 En vivo', render: pestanaEnVivo },
];

export async function vistaPosada(contenido, id, pestanaId) {
  let posada = (await get(`/api/posadas/${id}`)).posada;
  // Sin pestaña en la URL: durante la votación o la ceremonia se abre "En vivo".
  const porDefecto = ['votacion', 'ceremonia'].includes(posada.estado) ? 'envivo' : 'datos';
  const pestana = PESTANAS.find((p) => p.id === (pestanaId ?? porDefecto)) ?? PESTANAS[0];
  const cabeza = h('header', { class: 'editor-cabeza' });
  const nav = h('nav', { class: 'pestanas', 'aria-label': 'Secciones de la posada' });
  const panel = h('section', { 'aria-live': 'polite' });
  const limpiezas = [];
  const oyentes = new Set();
  let snap = null;

  const editor = {
    get posada() {
      return posada;
    },
    /** Reemplaza la posada en memoria y repinta cabecera y pestañas. */
    actualizar(p) {
      posada = p;
      document.documentElement.dataset.tema = p.tema;
      pintarCabeza();
      pintarPestanas();
    },
    async recargar() {
      editor.actualizar((await get(`/api/posadas/${id}`)).posada);
    },
    alLimpiar: (fn) => limpiezas.push(fn),
    /** Último snapshot en vivo del socket de admin (o null si aún no llega). */
    get snap() {
      return snap;
    },
    /** Suscribe fn(snap) a los snapshots en vivo; se da de baja sola al salir de la vista. */
    alEstado(fn) {
      oyentes.add(fn);
      limpiezas.push(() => oyentes.delete(fn));
      if (snap) fn(snap);
    },
    /** Suscribe fn a un evento del socket de admin; se da de baja sola al salir de la vista. */
    alEvento(evento, fn) {
      conexion.socket.on(evento, fn);
      limpiezas.push(() => conexion.socket.off(evento, fn));
    },
    /** Hora estimada del servidor (para cuentas regresivas). */
    ahora: () => conexion.ahora(),
    socket: null,
  };

  // Socket de admin: estado en vivo (registro de invitados, votación, ceremonia).
  let recargando = null;
  const conexion = conectarPosada({
    auth: { rol: 'admin', posadaId: id },
    alEstado(s) {
      snap = s;
      // Si cambió el estado o el número de invitados, se refresca la posada (cabecera y contadores).
      if ((s.estado !== posada.estado || s.invitados.length !== posada.totales.invitados) && !recargando) {
        recargando = editor
          .recargar()
          .catch(manejarError)
          .finally(() => (recargando = null));
      }
      for (const fn of oyentes) fn(s);
    },
    alRechazo: () => toast('Se perdió la conexión en vivo; recarga la página 🔄', 'error', 8000),
  });
  editor.socket = conexion.socket;
  limpiezas.push(() => conexion.cerrar());

  async function control(accion, boton) {
    try {
      await ocupado(boton, async () => {
        const r = await post(`/api/posadas/${id}/control`, { accion });
        editor.actualizar(r.posada);
      });
    } catch (e) {
      manejarError(e);
    }
  }

  function accionesEstado() {
    if (posada.estado === 'borrador') {
      const b = h(
        'button',
        {
          class: 'boton primario',
          type: 'button',
          on: {
            click: async () => {
              const ok = await confirmar({
                titulo: '¿Abrir el registro? 🚪',
                mensaje: 'Desde ahora cualquiera que escanee el QR podrá registrarse en tu posada.',
                aceptar: 'Abrir registro',
              });
              if (ok) {
                await control('abrir_registro', b);
                toast('¡El registro está abierto! Comparte el QR 🎉', 'exito');
              }
            },
          },
        },
        '🚪 Abrir registro',
      );
      return b;
    }
    if (posada.estado === 'registro') {
      const b = h(
        'button',
        { class: 'boton contorno', type: 'button', on: { click: () => control('pausar_registro', b) } },
        '⏸️ Pausar registro',
      );
      const votar = pestana.id !== 'envivo' && h('a', { class: 'boton primario', href: `#/posada/${id}/envivo` }, '🗳️ Ir a votar');
      return [b, votar];
    }
    return null;
  }

  function pintarCabeza() {
    cabeza.replaceChildren(
      h('a', { class: 'enlace volver', href: '#/' }, '← Mis posadas'),
      h('h1', { text: posada.tituloEfectivo }),
      h(
        'div',
        { class: 'editor-fila' },
        h('span', { class: 'chip chip-estado', 'data-estado': posada.estado }, ESTADOS[posada.estado]),
        h('div', { class: 'acciones' }, accionesEstado()),
      ),
    );
    document.title = `${posada.tituloEfectivo} · Los Premios de la Posada`;
  }

  function pintarPestanas() {
    nav.replaceChildren(
      ...PESTANAS.map((p) =>
        h(
          'a',
          { class: 'pestana', href: `#/posada/${id}/${p.id}`, 'aria-current': p.id === pestana.id ? 'page' : null },
          p.etiqueta,
          p.contador && h('span', { class: 'contador' }, String(p.contador(posada))),
        ),
      ),
    );
  }

  document.documentElement.dataset.tema = posada.tema;
  pintarCabeza();
  pintarPestanas();
  contenido.replaceChildren(cabeza, nav, panel);
  await pestana.render(panel, editor);

  return () => limpiezas.forEach((fn) => fn());
}
