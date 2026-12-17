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
 * Verifica la sesión y el rol y conecta el menú de cuenta. Devuelve el usuario.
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
    dialogoCambiarPassword();
  });

  return usuario;
}

async function salir() {
  try {
    await post('/api/auth/logout');
  } finally {
    location.replace('/');
  }
}

function dialogoCambiarPassword() {
  const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
  const actual = h('input', { type: 'password', name: 'actual', autocomplete: 'current-password', required: true });
  const nueva = h('input', { type: 'password', name: 'nueva', autocomplete: 'new-password', minlength: 6, required: true });
  const confirma = h('input', { type: 'password', name: 'confirma', autocomplete: 'new-password', required: true });
  const enviar = h('button', { class: 'boton primario', type: 'submit' }, 'Guardar contraseña');

  const form = h(
    'form',
    { novalidate: true },
    h('h2', { text: '🔐 Cambiar contraseña' }),
    h('label', { class: 'campo' }, h('span', { text: 'Contraseña actual' }), actual),
    h(
      'label',
      { class: 'campo' },
      h('span', { text: 'Contraseña nueva' }),
      nueva,
      h('small', { class: 'ayuda', text: 'Mínimo 6 caracteres.' }),
    ),
    h('label', { class: 'campo' }, h('span', { text: 'Repite la contraseña nueva' }), confirma),
    error,
    h(
      'div',
      { class: 'dialogo-acciones' },
      h('button', { class: 'boton contorno', type: 'button', on: { click: () => dlg.close() } }, 'Cancelar'),
      enviar,
    ),
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    mostrarError(error, null);
    if (nueva.value.length < 6) return mostrarError(error, 'La contraseña nueva debe tener al menos 6 caracteres');
    if (nueva.value !== confirma.value) return mostrarError(error, 'Las contraseñas nuevas no coinciden');
    try {
      await ocupado(enviar, async () => {
        await post('/api/auth/cambiar-password', { actual: actual.value, nueva: nueva.value });
      });
      toast('¡Listo! Tu contraseña quedó guardada 🎉', 'exito');
      dlg.close();
    } catch (err) {
      if (err.status === 401) return manejarError(err);
      mostrarError(error, err.message);
    }
  });

  const dlg = abrirDialogo(form, { etiqueta: 'Cambiar contraseña' });
  actual.focus();
}
