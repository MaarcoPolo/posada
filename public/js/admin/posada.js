// Editor de una posada: cabecera con estado y acción principal + pestañas.
import { get, post } from '../lib/api.js';
import { confirmar, h, ocupado, toast } from '../lib/dom.js';
import { ESTADOS } from '../lib/formato.js';
import { manejarError } from '../lib/sesion.js';
import { pestanaCategorias } from './categorias.js';
import { pestanaDatos } from './datos.js';
import { pestanaQr } from './qr.js';

const PESTANAS = [
  { id: 'datos', etiqueta: '📝 Datos', render: pestanaDatos },
  { id: 'categorias', etiqueta: '🏆 Categorías', contador: (p) => p.totales.categorias, render: pestanaCategorias },
  { id: 'qr', etiqueta: '📱 QR y TV', render: pestanaQr },
];

export async function vistaPosada(contenido, id, pestanaId) {
  let posada = (await get(`/api/posadas/${id}`)).posada;
  const pestana = PESTANAS.find((p) => p.id === pestanaId) ?? PESTANAS[0];
  const cabeza = h('header', { class: 'editor-cabeza' });
  const nav = h('nav', { class: 'pestanas', 'aria-label': 'Secciones de la posada' });
  const panel = h('section', { 'aria-live': 'polite' });
  const limpiezas = [];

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
  };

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
      return b;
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
