// Arranque común de los paneles (dueño y admin): sesión, menú de cuenta y cambio de contraseña.
import { get, post } from './api.js';
import { $, abrirDialogo, h, mostrarError, ocupado, toast } from './dom.js';

const nunca = () => new Promise(() => {});

export function irAPanel(usuario) {
  location.replace(usuario.rol === 'owner' ? '/owner' : '/admin');
}

/** Si la sesión expiró, vuelve al login; si no, muestra el error en un toast. */
export function manejarError(e) {
  if (e?.status === 401) {
    location.replace('/');
    return;
  }
  toast(e?.message ?? 'Algo salió mal, intenta de nuevo', 'error');
}

/**
 * Verifica la sesión y el rol, conecta el menú de cuenta y, si hay contraseña temporal,
 * obliga a cambiarla antes de seguir. Devuelve el usuario.
 */
export async function iniciarPanel(rol) {
  let usuario;
  try {
    ({ usuario } = await get('/api/auth/yo'));
  } catch (e) {
    if (e.status === 401) {
      location.replace('/');
      return nunca();
    }
    throw e;
  }
  if (usuario.rol !== rol) {
    irAPanel(usuario);
    return nunca();
  }

  $('#nombre-usuario').textContent = usuario.nombre;
  $('#menu-usuario').textContent = `${usuario.nombre} · @${usuario.usuario}`;
  $('#btn-salir').addEventListener('click', salir);
  $('#btn-cambiar-password').addEventListener('click', () => {
    $('.menu').open = false;
    dialogoCambiarPassword({ obligatorio: false });
  });

  if (usuario.debeCambiarPassword) usuario = await dialogoCambiarPassword({ obligatorio: true });
  return usuario;
}

async function salir() {
  try {
    await post('/api/auth/logout');
  } finally {
    location.replace('/');
  }
}

/** Diálogo de cambio de contraseña. Si es obligatorio no se puede cerrar. Resuelve con el usuario actualizado (o null). */
export function dialogoCambiarPassword({ obligatorio }) {
  return new Promise((resolver) => {
    const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
    const actual = h('input', { type: 'password', name: 'actual', autocomplete: 'current-password', required: true });
    const nueva = h('input', { type: 'password', name: 'nueva', autocomplete: 'new-password', minlength: 10, required: true });
    const confirma = h('input', { type: 'password', name: 'confirma', autocomplete: 'new-password', required: true });
    const enviar = h('button', { class: 'boton primario', type: 'submit' }, 'Guardar contraseña');
    let resultado = null;

    const form = h(
      'form',
      { novalidate: true },
      h('h2', { text: obligatorio ? '🔐 Elige tu contraseña' : '🔐 Cambiar contraseña' }),
      obligatorio &&
        h('p', {
          class: 'texto-suave',
          text: 'Estás usando una contraseña temporal. Elige una nueva para continuar: que tenga al menos 10 caracteres y que solo tú conozcas.',
        }),
      h('label', { class: 'campo' }, h('span', { text: obligatorio ? 'Contraseña temporal' : 'Contraseña actual' }), actual),
      h(
        'label',
        { class: 'campo' },
        h('span', { text: 'Contraseña nueva' }),
        nueva,
        h('small', { class: 'ayuda', text: 'Mínimo 10 caracteres. Una frase funciona muy bien: "ponche-con-canela-2026".' }),
      ),
      h('label', { class: 'campo' }, h('span', { text: 'Repite la contraseña nueva' }), confirma),
      error,
      h(
        'div',
        { class: 'dialogo-acciones' },
        !obligatorio && h('button', { class: 'boton contorno', type: 'button', on: { click: () => dlg.close() } }, 'Cancelar'),
        enviar,
      ),
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      mostrarError(error, null);
      if (nueva.value.length < 10) return mostrarError(error, 'La contraseña nueva debe tener al menos 10 caracteres');
      if (nueva.value !== confirma.value) return mostrarError(error, 'Las contraseñas nuevas no coinciden');
      try {
        await ocupado(enviar, async () => {
          const { usuario } = await post('/api/auth/cambiar-password', { actual: actual.value, nueva: nueva.value });
          resultado = usuario;
        });
        toast('¡Listo! Tu contraseña quedó guardada 🎉', 'exito');
        dlg.close();
      } catch (err) {
        if (err.status === 401) return manejarError(err);
        mostrarError(error, err.message);
      }
    });

    const dlg = abrirDialogo(form, { cerrable: !obligatorio, etiqueta: 'Cambiar contraseña' });
    dlg.addEventListener('close', () => resolver(resultado));
    actual.focus();
  });
}
