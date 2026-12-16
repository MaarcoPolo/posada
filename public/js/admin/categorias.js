// Pestaña "Categorías": CRUD, orden, tiempo (1 o 2 min) y sugerencias navideñas.
import { del, get, patch, post, put } from '../lib/api.js';
import { abrirDialogo, confirmar, h, mostrarError, ocupado, reemplazar, toast } from '../lib/dom.js';
import { manejarError } from '../lib/sesion.js';
import { OPCIONES_TIEMPO, antesDeVotar, campo, segmentado, textoTiempo, valorSegmentado } from './campos.js';

const MAX = 30;
const EMOJIS = [
  '🥃', '🪅', '🧶', '⏰', '🎉', '💃', '🕺', '🎤', '📸', '😴', '🎁', '🍗', '😂', '✨', '🎄', '⭐', '🎅', '🤶',
  '🦌', '⛄', '❄️', '🔔', '🕯️', '🍪', '☕', '🌮', '🫔', '🍬', '🎶', '🏆', '👑', '🤣', '😎', '🥳', '🍷', '🎊',
  '💬', '🙈', '🔥', '💤', '🧑‍🍳', '🧑‍🎄', '📱', '🎮', '⚽', '🐶', '❤️', '🤗',
];

export async function pestanaCategorias(panel, editor) {
  let categorias = (await get(`/api/posadas/${editor.posada.id}/categorias`)).categorias;
  const base = () => `/api/posadas/${editor.posada.id}/categorias`;

  async function refrescar(lista) {
    categorias = lista ?? (await get(base())).categorias;
    pintar();
    // Actualiza el contador de la pestaña.
    editor.actualizar({ ...editor.posada, totales: { ...editor.posada.totales, categorias: categorias.length } });
  }

  async function intentar(fn) {
    try {
      await fn();
    } catch (e) {
      manejarError(e);
    }
  }

  function pintar() {
    const p = editor.posada;
    const editable = antesDeVotar(p);
    const lleno = categorias.length >= MAX;

    const cabeza = h(
      'div',
      { class: 'seccion-cabeza' },
      h(
        'div',
        {},
        h('h2', { text: '🏆 Categorías' }),
        h('p', { text: `${categorias.length} de ${MAX}. Se votan en este orden, una tras otra.` }),
      ),
      editable &&
        h(
          'div',
          { class: 'acciones' },
          h('button', { class: 'boton contorno', type: 'button', disabled: lleno, on: { click: dialogoSugerencias } }, '🎁 Sugerencias navideñas'),
          h('button', { class: 'boton primario', type: 'button', disabled: lleno, on: { click: () => dialogoCategoria() } }, '+ Agregar'),
        ),
    );

    const cuerpo = categorias.length
      ? h('ol', { class: 'lista-categorias' }, ...categorias.map((c, i) => filaCategoria(c, i, editable)))
      : h(
          'div',
          { class: 'vacio' },
          h('span', { class: 'vacio-emoji', 'aria-hidden': 'true' }, '🏆'),
          h('p', { text: 'Aún no hay categorías. Empieza con las sugerencias navideñas y luego agrega las tuyas.' }),
          editable && h('button', { class: 'boton primario', type: 'button', on: { click: dialogoSugerencias } }, '🎁 Ver sugerencias'),
        );

    reemplazar(
      panel,
      !editable && h('p', { class: 'aviso aviso-info bloque', text: 'La votación ya empezó: solo puedes cambiar el tiempo de las categorías que aún no se votan.' }),
      cabeza,
      cuerpo,
    );
  }

  function filaCategoria(c, i, editable) {
    const tiempoEditable = editable || c.estado === 'pendiente';
    const chipTiempo = h(
      'button',
      {
        class: 'chip chip-tiempo',
        type: 'button',
        disabled: !tiempoEditable,
        title: tiempoEditable ? 'Cambiar entre 1 y 2 minutos' : null,
        'aria-label': `Tiempo: ${c.timerSegundos === 120 ? '2 minutos' : '1 minuto'}. Toca para cambiar.`,
        on: {
          click: () =>
            intentar(async () => {
              await patch(`${base()}/${c.id}`, { timerSegundos: c.timerSegundos === 120 ? 60 : 120 });
              await refrescar();
            }),
        },
      },
      textoTiempo(c.timerSegundos),
    );

    const mover = (delta) =>
      intentar(async () => {
        const ids = categorias.map((x) => x.id);
        [ids[i], ids[i + delta]] = [ids[i + delta], ids[i]];
        await refrescar((await put(`${base()}/orden`, { ids })).categorias);
      });

    return h(
      'li',
      { class: 'categoria' },
      h('span', { class: 'categoria-emoji', 'aria-hidden': 'true' }, c.emoji),
      h(
        'div',
        { class: 'categoria-texto' },
        h('span', { class: 'categoria-num', text: `Categoría ${i + 1}` }),
        h('strong', { text: c.nombre }),
        c.descripcion && h('small', { text: c.descripcion }),
      ),
      h(
        'div',
        { class: 'categoria-acciones' },
        chipTiempo,
        h('span', { class: 'separador' }),
        editable && [
          h('button', { class: 'boton-icono', type: 'button', 'aria-label': 'Subir', disabled: i === 0, on: { click: () => mover(-1) } }, '↑'),
          h(
            'button',
            { class: 'boton-icono', type: 'button', 'aria-label': 'Bajar', disabled: i === categorias.length - 1, on: { click: () => mover(1) } },
            '↓',
          ),
          h('button', { class: 'boton-icono', type: 'button', 'aria-label': `Editar ${c.nombre}`, on: { click: () => dialogoCategoria(c) } }, '✏️'),
          h(
            'button',
            {
              class: 'boton-icono',
              type: 'button',
              'aria-label': `Borrar ${c.nombre}`,
              on: {
                click: async () => {
                  const ok = await confirmar({ titulo: `¿Borrar "${c.nombre}"?`, aceptar: 'Borrar', peligro: true });
                  if (ok) intentar(async () => (await del(`${base()}/${c.id}`), refrescar()));
                },
              },
            },
            '🗑️',
          ),
        ],
      ),
    );
  }

  function dialogoCategoria(c) {
    const editar = !!c;
    const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
    let emojiElegido = c?.emoji ?? '🎄';
    const otro = h('input', { maxlength: 16, autocomplete: 'off', placeholder: 'o pega otro emoji', 'aria-label': 'Otro emoji' });
    const rejilla = h('div', { class: 'selector-emoji', role: 'group', 'aria-label': 'Emoji' });
    const pintarEmojis = () =>
      rejilla.replaceChildren(
        ...[...new Set([emojiElegido, ...EMOJIS])].map((e) =>
          h(
            'button',
            {
              type: 'button',
              'aria-pressed': String(e === emojiElegido),
              'aria-label': e,
              on: {
                click: () => {
                  emojiElegido = e;
                  otro.value = '';
                  pintarEmojis();
                },
              },
            },
            e,
          ),
        ),
      );
    pintarEmojis();
    otro.addEventListener('input', () => {
      if (otro.value.trim()) emojiElegido = otro.value.trim();
    });

    const nombre = h('input', { maxlength: 60, required: true, autocomplete: 'off', placeholder: 'Quien más bailó' });
    const descripcion = h('input', { maxlength: 120, autocomplete: 'off', placeholder: 'Opcional: una pista para votar' });
    nombre.value = c?.nombre ?? '';
    descripcion.value = c?.descripcion ?? '';
    const tiempo = segmentado('tiempo-cat', OPCIONES_TIEMPO, c?.timerSegundos ?? editor.posada.timerSegundos, { etiqueta: 'Tiempo' });
    const guardar = h('button', { class: 'boton primario', type: 'submit' }, editar ? 'Guardar' : 'Agregar');

    const form = h(
      'form',
      { novalidate: true },
      h('h2', { text: editar ? '✏️ Editar categoría' : '🏆 Nueva categoría' }),
      h('div', { class: 'campo' }, h('span', { text: 'Emoji' }), rejilla, otro),
      campo('Nombre', nombre),
      campo('Descripción', descripcion),
      h('div', { class: 'campo' }, h('span', { text: 'Tiempo para votar' }), tiempo),
      error,
      h(
        'div',
        { class: 'dialogo-acciones' },
        h('button', { class: 'boton contorno', type: 'button', on: { click: () => dlg.close() } }, 'Cancelar'),
        guardar,
      ),
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      mostrarError(error, null);
      const datos = {
        emoji: emojiElegido,
        nombre: nombre.value,
        descripcion: descripcion.value.trim(),
        timerSegundos: Number(valorSegmentado(tiempo)),
      };
      try {
        await ocupado(guardar, async () => {
          if (editar) await patch(`${base()}/${c.id}`, datos);
          else await post(base(), datos);
        });
        dlg.close();
        toast(editar ? 'Categoría actualizada ✨' : 'Categoría agregada 🏆', 'exito');
        await refrescar();
      } catch (err) {
        if (err.status === 401) return manejarError(err);
        mostrarError(error, err.message);
      }
    });
    const dlg = abrirDialogo(form, { etiqueta: 'Categoría' });
    nombre.focus();
  }

  async function dialogoSugerencias() {
    let sugerencias;
    try {
      ({ sugerencias } = await get('/api/categorias/sugerencias'));
    } catch (e) {
      return manejarError(e);
    }
    const existentes = new Set(categorias.map((c) => c.nombre.toLocaleLowerCase('es-MX')));
    const disponibles = sugerencias.filter((s) => !existentes.has(s.nombre.toLocaleLowerCase('es-MX')));
    const lugares = MAX - categorias.length;
    const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });

    if (!disponibles.length) {
      toast('Ya agregaste todas las sugerencias 🎉');
      return;
    }
    const casillas = disponibles.map(() => h('input', { type: 'checkbox', checked: true }));
    const agregar = h('button', { class: 'boton primario', type: 'submit' });
    const contar = () => {
      const n = casillas.filter((x) => x.checked).length;
      agregar.textContent = n ? `Agregar ${n}` : 'Agregar';
      agregar.disabled = n === 0;
    };
    casillas.forEach((x) => x.addEventListener('change', contar));
    contar();

    const form = h(
      'form',
      { novalidate: true },
      h('h2', { text: '🎁 Sugerencias navideñas' }),
      h('p', { class: 'texto-suave', text: 'Elige las que quieras; luego las puedes editar o reordenar.' }),
      h(
        'ul',
        { class: 'lista-sugerencias' },
        ...disponibles.map((s, i) => h('li', {}, h('label', {}, casillas[i], h('span', { class: 'emoji', 'aria-hidden': 'true' }, s.emoji), h('span', { text: s.nombre })))),
      ),
      h(
        'button',
        {
          class: 'enlace',
          type: 'button',
          on: {
            click: () => {
              const todas = casillas.every((x) => x.checked);
              casillas.forEach((x) => (x.checked = !todas));
              contar();
            },
          },
        },
        'Marcar / desmarcar todas',
      ),
      error,
      h(
        'div',
        { class: 'dialogo-acciones' },
        h('button', { class: 'boton contorno', type: 'button', on: { click: () => dlg.close() } }, 'Cancelar'),
        agregar,
      ),
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      mostrarError(error, null);
      const elegidas = disponibles.filter((_, i) => casillas[i].checked);
      if (elegidas.length > lugares) return mostrarError(error, `Solo caben ${lugares} categorías más (máximo ${MAX}).`);
      try {
        await ocupado(agregar, async () => {
          const r = await post(`${base()}/lote`, { categorias: elegidas });
          dlg.close();
          toast(`¡${elegidas.length} categorías agregadas! 🎉`, 'exito');
          await refrescar(r.categorias);
        });
      } catch (err) {
        if (err.status === 401) return manejarError(err);
        mostrarError(error, err.message);
      }
    });
    const dlg = abrirDialogo(form, { etiqueta: 'Sugerencias navideñas' });
  }

  pintar();
}
