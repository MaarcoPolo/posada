// Pestaña "Invitados": lista en vivo, renombrar, ausente, quitar foto, enlace de reingreso y borrar.
import { del, get, patch, post } from '../lib/api.js';
import { avatar } from '../lib/avatar.js';
import { abrirDialogo, confirmar, copiar, h, mostrarError, ocupado, toast } from '../lib/dom.js';
import { manejarError } from '../lib/sesion.js';
import { enlaceWhatsapp } from '../lib/whatsapp.js';
import { antesDeVotar, campo } from './campos.js';

const antesDeCeremonia = (p) => antesDeVotar(p) || p.estado === 'votacion';
const horaCorta = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit' });

export function pestanaInvitados(panel, editor) {
  const base = () => `/api/posadas/${editor.posada.id}/invitados`;
  let invitados = [];
  let filtro = '';

  const buscador = h('input', {
    type: 'search',
    placeholder: '🔎 Buscar invitado…',
    'aria-label': 'Buscar invitado',
    on: {
      input: (e) => {
        filtro = e.target.value.trim().toLowerCase();
        pintarLista();
      },
    },
  });
  const resumen = h('p', { class: 'texto-suave' });
  const lista = h('div', { class: 'lista-tarjetas lista-invitados' });

  async function intentar(boton, fn) {
    try {
      await ocupado(boton, fn);
    } catch (e) {
      manejarError(e);
    }
  }

  // ---------- Acciones ----------

  function dialogoRenombrar(inv) {
    const entrada = h('input', { type: 'text', value: inv.nombre, minlength: 2, maxlength: 24, required: true, autocomplete: 'off' });
    const error = h('p', { class: 'aviso-error', hidden: true, role: 'alert' });
    const guardar = h('button', { class: 'boton primario', type: 'submit' }, 'Guardar');
    const dlg = abrirDialogo(
      h(
        'form',
        {
          on: {
            submit: async (e) => {
              e.preventDefault();
              try {
                await ocupado(guardar, () => patch(`${base()}/${inv.id}`, { nombre: entrada.value }));
                dlg.close();
                toast('Nombre actualizado ✏️', 'exito');
              } catch (err) {
                mostrarError(error, err.message);
              }
            },
          },
        },
        h('h2', { text: '✏️ Cambiar nombre' }),
        campo('Nombre', entrada, 'Así aparecerá en la pantalla y en los premios.'),
        error,
        h(
          'div',
          { class: 'dialogo-acciones' },
          h('button', { class: 'boton contorno', type: 'button', on: { click: () => dlg.close() } }, 'Cancelar'),
          guardar,
        ),
      ),
      { etiqueta: 'Cambiar nombre' },
    );
    entrada.select();
  }

  async function reingreso(inv, boton) {
    await intentar(boton, async () => {
      const r = await post(`${base()}/${inv.id}/reingreso`);
      const mensaje = `🎄 ${inv.nombre}, con este enlace vuelves a entrar a la posada (sirve una sola vez y caduca en 15 minutos): ${r.url}`;
      const caja = h('code', { class: 'url-caja', text: r.url });
      const dlg = abrirDialogo(
        [
          h('h2', { text: `🔗 Reingreso de ${inv.nombre}` }),
          h('p', {
            class: 'texto-suave',
            text: 'Ábrelo en el celular de tu invitado o mándaselo. Sirve una sola vez, caduca en 15 minutos y conserva sus votos. Su sesión anterior se cerrará.',
          }),
          caja,
          h(
            'div',
            { class: 'dialogo-acciones' },
            h(
              'button',
              {
                class: 'boton contorno',
                type: 'button',
                on: {
                  click: async () => {
                    try {
                      await copiar(r.url);
                      toast('Enlace copiado 📋', 'exito');
                    } catch {
                      toast('No se pudo copiar; selecciónalo y cópialo a mano', 'error');
                    }
                  },
                },
              },
              '📋 Copiar',
            ),
            h('a', { class: 'boton whatsapp', href: enlaceWhatsapp(null, mensaje), target: '_blank', rel: 'noopener' }, '💬 WhatsApp'),
            h('button', { class: 'boton primario', type: 'button', on: { click: () => dlg.close() } }, 'Listo'),
          ),
        ],
        { etiqueta: 'Enlace de reingreso' },
      );
    });
  }

  async function borrar(inv, boton) {
    const ok = await confirmar({
      titulo: `¿Borrar a ${inv.nombre}? 🗑️`,
      mensaje: 'Se borra su registro y su foto. Si sigue en la fiesta podrá registrarse de nuevo.',
      aceptar: 'Borrar',
      peligro: true,
    });
    if (ok) await intentar(boton, () => del(`${base()}/${inv.id}`));
  }

  async function quitarFoto(inv, boton) {
    const ok = await confirmar({
      titulo: '¿Quitar su foto? 🖼️',
      mensaje: `${inv.nombre} se verá con su avatar navideño. Podrá subir otra desde su celular.`,
      aceptar: 'Quitar foto',
      peligro: true,
    });
    if (ok) await intentar(boton, () => del(`${base()}/${inv.id}/foto`));
  }

  // ---------- Pintado ----------

  function tarjeta(inv) {
    const p = editor.posada;
    const accion = (texto, fn, clase = 'contorno') => {
      const b = h('button', { class: `boton ${clase} chico`, type: 'button', on: { click: () => fn(inv, b) } }, texto);
      return b;
    };
    return h(
      'article',
      { class: `persona${inv.ausente ? ' inactiva' : ''}` },
      h(
        'div',
        { class: 'persona-cabeza' },
        avatar(inv, 'avatar-lista'),
        h(
          'div',
          {},
          h('p', { class: 'persona-nombre', text: inv.nombre }),
          inv.creadoEn && h('p', { class: 'persona-usuario', text: `Llegó a las ${horaCorta.format(new Date(inv.creadoEn))}` }),
        ),
      ),
      (inv.ausente || !inv.foto) &&
        h(
          'div',
          { class: 'persona-chips' },
          inv.ausente && h('span', { class: 'chip apagado' }, '🙈 Ausente'),
          !inv.foto && h('span', { class: 'chip' }, '🎅 Sin foto'),
        ),
      h(
        'div',
        { class: 'persona-acciones' },
        antesDeCeremonia(p) && accion('✏️ Nombre', dialogoRenombrar),
        antesDeCeremonia(p) &&
          accion(inv.ausente ? '🙋 Está aquí' : '🙈 Ausente', (i, b) =>
            intentar(b, () => patch(`${base()}/${i.id}`, { ausente: !i.ausente })),
          ),
        inv.foto && p.estado !== 'finalizada' && accion('🖼️ Quitar foto', quitarFoto),
        p.estado !== 'finalizada' && accion('🔗 Reingreso', reingreso),
        antesDeVotar(p) && accion('🗑️ Borrar', borrar, 'peligro'),
      ),
    );
  }

  function pintarLista() {
    const p = editor.posada;
    const visibles = filtro ? invitados.filter((i) => i.nombre.toLowerCase().includes(filtro)) : invitados;
    const ausentes = invitados.filter((i) => i.ausente).length;
    resumen.textContent =
      `${invitados.length} de ${p.maxInvitados} lugares` + (ausentes ? ` · ${ausentes} ausente${ausentes === 1 ? '' : 's'}` : '');
    buscador.hidden = invitados.length < 10;
    if (!invitados.length) {
      lista.replaceChildren(
        h(
          'div',
          { class: 'vacio' },
          h('p', { text: '🎅 Todavía no llega nadie.' }),
          h('p', {
            class: 'texto-suave',
            text: p.estado === 'borrador' ? 'Abre el registro y comparte el QR para que tus invitados se unan.' : 'Comparte el QR: aquí verás a cada invitado en cuanto se registre.',
          }),
        ),
      );
      return;
    }
    lista.replaceChildren(...visibles.map(tarjeta));
    if (!visibles.length) lista.replaceChildren(h('p', { class: 'vacio', text: 'Nadie se llama así 🤔' }));
  }

  panel.replaceChildren(
    h(
      'div',
      { class: 'seccion' },
      h('div', { class: 'seccion-cabeza' }, h('h2', { text: '👥 Invitados' }), resumen),
      h(
        'p',
        { class: 'texto-suave', text: 'Marca como ausente a quien ya se fue: así la votación no lo espera. ¿Alguien perdió su sesión? Usa 🔗 Reingreso.' },
      ),
      buscador,
      lista,
    ),
  );

  // Cada snapshot en vivo trae la lista resumida; si cambió algo, se pide la lista completa por REST.
  let firma = null;
  let pidiendo = false;
  let otraVez = false;
  async function refrescar() {
    if (pidiendo) {
      otraVez = true;
      return;
    }
    pidiendo = true;
    try {
      do {
        otraVez = false;
        invitados = (await get(base())).invitados;
      } while (otraVez);
      pintarLista();
    } catch (e) {
      manejarError(e);
    } finally {
      pidiendo = false;
    }
  }
  editor.alEstado((snap) => {
    const nueva = snap.estado + snap.invitados.map((i) => `${i.id}|${i.nombre}|${i.foto}|${i.ausente}`).join(',');
    if (nueva === firma) return;
    firma = nueva;
    refrescar();
  });
  if (!editor.snap) refrescar();
}
