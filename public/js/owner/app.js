import { del, get, patch, post, put } from '../lib/api.js';
import { $, abrirDialogo, confirmar, copiar, fechaHora, h, iniciales, mostrarError, ocupado, toast } from '../lib/dom.js';
import { ESTADOS, fechaLarga } from '../lib/formato.js';
import { iniciarPanel, manejarError } from '../lib/sesion.js';
import { enlaceWhatsapp } from '../lib/whatsapp.js';

const contenido = $('#contenido');
const listaAdmins = h('div', { class: 'lista-tarjetas', 'aria-live': 'polite' });

/** "525512345678" → "+52 55 1234 5678" (otros países: "+<número>"). */
function telefonoBonito(n) {
  if (!n) return '';
  const m = /^52(1?)(\d{2})(\d{4})(\d{4})$/.exec(n);
  return m ? `+52 ${m[1] ? '1 ' : ''}${m[2]} ${m[3]} ${m[4]}` : `+${n}`;
}

// ---------- Admins ----------

async function cargarAdmins() {
  try {
    const { admins } = await get('/api/owner/admins');
    listaAdmins.replaceChildren(
      ...(admins.length
        ? admins.map(tarjetaAdmin)
        : [
            h(
              'div',
              { class: 'vacio' },
              h('span', { class: 'vacio-emoji', 'aria-hidden': 'true' }, '🎅'),
              h('p', { text: 'Todavía no hay anfitriones. Crea el primero para que pueda organizar su posada.' }),
            ),
          ]),
    );
  } catch (e) {
    manejarError(e);
  }
}

function tarjetaAdmin(a) {
  return h(
    'article',
    { class: `persona${a.activo ? '' : ' inactiva'}` },
    h(
      'div',
      { class: 'persona-cabeza' },
      h('span', { class: 'iniciales', 'aria-hidden': 'true' }, iniciales(a.nombre)),
      h('div', {}, h('p', { class: 'persona-nombre', text: a.nombre }), h('p', { class: 'persona-usuario', text: `@${a.usuario}` })),
    ),
    (!a.activo || a.debeCambiarPassword) &&
      h(
        'div',
        { class: 'persona-chips' },
        !a.activo && h('span', { class: 'chip apagado' }, '⛔ Desactivado'),
        a.debeCambiarPassword && h('span', { class: 'chip alerta' }, '🔑 Contraseña temporal'),
      ),
    h(
      'p',
      { class: 'persona-meta' },
      h('span', { text: `📱 ${a.telefono ? telefonoBonito(a.telefono) : 'Sin teléfono'}` }),
      h('span', { text: `🎄 ${a.posadas === 1 ? '1 posada' : `${a.posadas} posadas`}` }),
      h('span', { text: `🕯️ Último acceso: ${a.ultimoAcceso ? fechaHora(a.ultimoAcceso) : 'nunca'}` }),
    ),
    h(
      'div',
      { class: 'persona-acciones' },
      h('button', { class: 'boton contorno chico', type: 'button', on: { click: () => dialogoAdmin(a) } }, '✏️ Editar'),
      h('button', { class: 'boton contorno chico', type: 'button', on: { click: () => restablecer(a) } }, '🔑 Restablecer contraseña'),
      h(
        'button',
        { class: 'boton contorno chico', type: 'button', on: { click: () => alternarActivo(a) } },
        a.activo ? '⛔ Desactivar' : '✅ Activar',
      ),
    ),
  );
}

/** Crear (sin admin) o editar (con admin). */
function dialogoAdmin(admin) {
  const editar = !!admin;
  const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
  const nombre = h('input', { name: 'nombre', required: true, maxlength: 60, autocomplete: 'off' });
  const usuario = h('input', {
    name: 'usuario',
    required: !editar,
    disabled: editar,
    maxlength: 32,
    autocapitalize: 'none',
    spellcheck: 'false',
    autocomplete: 'off',
  });
  const telefono = h('input', { name: 'telefono', type: 'tel', inputmode: 'tel', autocomplete: 'off' });
  nombre.value = admin?.nombre ?? '';
  usuario.value = admin?.usuario ?? '';
  telefono.value = admin?.telefono ? telefonoBonito(admin.telefono) : '';

  // Sugerir usuario a partir del nombre (solo al crear y si no lo han tocado).
  let usuarioTocado = false;
  usuario.addEventListener('input', () => (usuarioTocado = true));
  nombre.addEventListener('input', () => {
    if (editar || usuarioTocado) return;
    usuario.value = nombre.value
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .join('.')
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 32);
  });

  const guardar = h('button', { class: 'boton primario', type: 'submit' }, editar ? 'Guardar cambios' : 'Crear admin');
  const form = h(
    'form',
    { novalidate: true },
    h('h2', { text: editar ? `Editar a ${admin.nombre}` : '🎅 Nuevo admin' }),
    !editar &&
      h('p', {
        class: 'texto-suave',
        text: 'Le generaremos una contraseña temporal que podrás copiar o mandarle por WhatsApp.',
      }),
    h('label', { class: 'campo' }, h('span', { text: 'Nombre' }), nombre),
    h(
      'label',
      { class: 'campo' },
      h('span', { text: 'Usuario' }),
      usuario,
      h('small', { class: 'ayuda', text: editar ? 'El usuario no se puede cambiar.' : 'Con el que va a entrar. Sin espacios ni acentos.' }),
    ),
    h(
      'label',
      { class: 'campo' },
      h('span', { text: 'Teléfono (opcional)' }),
      telefono,
      h('small', { class: 'ayuda', text: '10 dígitos o con lada internacional. Sirve para mandarle su acceso por WhatsApp.' }),
    ),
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
    const datos = { nombre: nombre.value, telefono: telefono.value.trim() };
    if (!editar) datos.usuario = usuario.value.trim();
    try {
      await ocupado(guardar, async () => {
        if (editar) {
          await patch(`/api/owner/admins/${admin.id}`, datos);
          dlg.close();
          toast('Cambios guardados ✨', 'exito');
        } else {
          const r = await post('/api/owner/admins', datos);
          dlg.close();
          mostrarPasswordTemporal(r, 'nuevo');
        }
      });
      cargarAdmins();
    } catch (err) {
      if (err.status === 401) return manejarError(err);
      mostrarError(error, err.message);
    }
  });

  const dlg = abrirDialogo(form, { etiqueta: editar ? 'Editar admin' : 'Nuevo admin' });
  nombre.focus();
}

/** La contraseña temporal solo se muestra aquí, una vez. */
function mostrarPasswordTemporal({ admin, passwordTemporal }, motivo) {
  const url = location.origin;
  const saludo =
    motivo === 'nuevo'
      ? `¡Hola ${admin.nombre}! 🎄\nYa tienes tu cuenta en Los Premios de la Posada.`
      : `¡Hola ${admin.nombre}! 🎄\nTe restablecimos la contraseña de Los Premios de la Posada.`;
  const mensaje = `${saludo}\n\nEntra en: ${url}\nUsuario: ${admin.usuario}\nContraseña temporal: ${passwordTemporal}\n\nAl entrar te pediremos elegir tu propia contraseña.`;

  const dlg = abrirDialogo(
    [
      h('h2', { text: motivo === 'nuevo' ? '🎉 ¡Admin creado!' : '🔑 Contraseña restablecida' }),
      h('dl', { class: 'datos-acceso' }, h('dt', { text: 'Nombre' }), h('dd', { text: admin.nombre }), h('dt', { text: 'Usuario' }), h('dd', { text: admin.usuario })),
      h('p', { text: 'Contraseña temporal:' }),
      h('code', { class: 'clave-temporal' }, passwordTemporal),
      h('p', { class: 'aviso aviso-info', text: '⚠️ Solo se muestra esta vez. Cópiala o envíala ahora; al entrar le pediremos cambiarla.' }),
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
                  await copiar(mensaje);
                  toast('Copiado: usuario, contraseña y enlace 📋', 'exito');
                } catch {
                  toast('No se pudo copiar; selecciónala y cópiala a mano', 'error');
                }
              },
            },
          },
          '📋 Copiar',
        ),
        h(
          'a',
          { class: 'boton whatsapp', href: enlaceWhatsapp(admin.telefono, mensaje), target: '_blank', rel: 'noopener noreferrer' },
          '💬 Enviar por WhatsApp',
        ),
        h('button', { class: 'boton primario', type: 'button', on: { click: () => dlg.close() } }, 'Listo'),
      ),
    ],
    { cerrable: false, etiqueta: 'Contraseña temporal' },
  );
}

async function restablecer(a) {
  const ok = await confirmar({
    titulo: `¿Restablecer la contraseña de ${a.nombre}?`,
    mensaje: 'Se generará una contraseña temporal nueva y se cerrarán sus sesiones abiertas. La actual dejará de funcionar.',
    aceptar: 'Restablecer',
    peligro: true,
  });
  if (!ok) return;
  try {
    mostrarPasswordTemporal(await post(`/api/owner/admins/${a.id}/restablecer-password`), 'restablecer');
    cargarAdmins();
  } catch (e) {
    manejarError(e);
  }
}

async function alternarActivo(a) {
  if (a.activo) {
    const ok = await confirmar({
      titulo: `¿Desactivar a ${a.nombre}?`,
      mensaje: 'Ya no podrá entrar y se cerrarán sus sesiones. Sus posadas se conservan y puedes reactivarlo cuando quieras.',
      aceptar: 'Desactivar',
      peligro: true,
    });
    if (!ok) return;
  }
  try {
    await patch(`/api/owner/admins/${a.id}`, { activo: !a.activo });
    toast(a.activo ? `${a.nombre} quedó desactivado` : `${a.nombre} ya puede entrar de nuevo ✅`, 'exito');
    cargarAdmins();
  } catch (e) {
    manejarError(e);
  }
}

// ---------- Posadas ----------

const listaPosadas = h('div', { class: 'lista-tarjetas', 'aria-live': 'polite' });

async function cargarPosadas() {
  try {
    const { posadas } = await get('/api/owner/posadas');
    listaPosadas.replaceChildren(
      ...(posadas.length
        ? posadas.map(tarjetaPosada)
        : [h('div', { class: 'vacio' }, h('span', { class: 'vacio-emoji', 'aria-hidden': 'true' }, '🎄'), h('p', { text: 'Todavía no hay posadas en el servidor.' }))]),
    );
  } catch (e) {
    manejarError(e);
  }
}

function tarjetaPosada(p) {
  return h(
    'article',
    { class: 'persona' },
    h('div', {}, h('p', { class: 'persona-nombre', text: p.tituloEfectivo }), h('p', { class: 'persona-usuario', text: `de ${p.admin.nombre} (@${p.admin.usuario})` })),
    h('div', { class: 'persona-chips' }, h('span', { class: 'chip chip-estado', 'data-estado': p.estado }, ESTADOS[p.estado])),
    h(
      'p',
      { class: 'persona-meta' },
      p.fecha && h('span', { text: `📅 ${fechaLarga(p.fecha, { conAnio: true })}` }),
      h('span', { text: `🎅 ${p.invitados} invitados · 🏆 ${p.categorias} categorías` }),
      h('span', { text: `🕯️ Creada: ${fechaHora(p.creadoEn)}` }),
    ),
    h('div', { class: 'persona-acciones' }, h('button', { class: 'boton contorno chico', type: 'button', on: { click: () => dialogoBorrar(p) } }, '🗑️ Borrar posada')),
  );
}

function dialogoBorrar(p) {
  const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
  const confirmacion = h('input', { autocomplete: 'off', spellcheck: 'false' });
  const borrar = h('button', { class: 'boton peligro', type: 'submit', disabled: true }, 'Borrar para siempre');
  confirmacion.addEventListener('input', () => {
    borrar.disabled = confirmacion.value.trim().toLocaleLowerCase('es-MX') !== p.nombre.toLocaleLowerCase('es-MX');
  });
  const form = h(
    'form',
    { novalidate: true },
    h('h2', { text: `🗑️ ¿Borrar "${p.tituloEfectivo}"?` }),
    h('p', {
      class: 'texto-suave',
      text: `Se borrarán sus ${p.categorias} categorías, sus ${p.invitados} invitados con sus selfies y todos los votos. No se puede deshacer.`,
    }),
    h('label', { class: 'campo' }, h('span', {}, 'Escribe ', h('strong', { text: p.nombre }), ' para confirmar'), confirmacion),
    error,
    h(
      'div',
      { class: 'dialogo-acciones' },
      h('button', { class: 'boton contorno', type: 'button', on: { click: () => dlg.close() } }, 'Cancelar'),
      borrar,
    ),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await ocupado(borrar, () => del(`/api/owner/posadas/${p.id}`, { confirmacion: confirmacion.value }));
      dlg.close();
      toast('Posada borrada', 'exito');
      cargarPosadas();
      cargarAdmins();
    } catch (err) {
      if (err.status === 401) return manejarError(err);
      mostrarError(error, err.message);
    }
  });
  const dlg = abrirDialogo(form, { etiqueta: 'Borrar posada' });
  confirmacion.focus();
}

// ---------- Configuración ----------

function seccionConfiguracion() {
  const input = h('input', { type: 'tel', inputmode: 'tel', id: 'whatsapp-contacto', autocomplete: 'off', placeholder: '55 1234 5678' });
  const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
  const guardar = h('button', { class: 'boton primario', type: 'submit' }, 'Guardar');
  const form = h(
    'form',
    { class: 'tarjeta', novalidate: true },
    h('h3', { text: '💬 WhatsApp de contacto' }),
    h('p', {
      class: 'texto-suave',
      text: 'A este número escribirán los admins que olviden su contraseña (botón "¿Olvidaste tu contraseña?" del inicio). Déjalo vacío para ocultar el botón.',
    }),
    h(
      'div',
      { class: 'form-fila' },
      h('label', { class: 'campo' }, h('span', { text: 'Número' }), input),
      guardar,
    ),
    error,
  );

  get('/api/owner/configuracion')
    .then(({ whatsappContacto }) => (input.value = telefonoBonito(whatsappContacto)))
    .catch(manejarError);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    mostrarError(error, null);
    try {
      await ocupado(guardar, async () => {
        const { whatsappContacto } = await put('/api/owner/configuracion', { whatsappContacto: input.value.trim() });
        input.value = telefonoBonito(whatsappContacto);
        toast(whatsappContacto ? 'Número de contacto guardado 💬' : 'Número de contacto eliminado', 'exito');
      });
    } catch (err) {
      if (err.status === 401) return manejarError(err);
      mostrarError(error, err.message);
    }
  });

  return h(
    'section',
    { class: 'seccion', 'aria-labelledby': 'titulo-config' },
    h('div', { class: 'seccion-cabeza' }, h('h2', { id: 'titulo-config', text: '⚙️ Configuración' })),
    form,
  );
}

// ---------- Arranque ----------

try {
  await iniciarPanel('owner');
  contenido.replaceChildren(
    h(
      'section',
      { class: 'seccion', 'aria-labelledby': 'titulo-admins' },
      h(
        'div',
        { class: 'seccion-cabeza' },
        h(
          'div',
          {},
          h('h2', { id: 'titulo-admins', text: '🎅 Anfitriones' }),
          h('p', { text: 'Los admins organizan sus posadas. Solo tú puedes crear sus cuentas.' }),
        ),
        h('button', { class: 'boton primario', type: 'button', on: { click: () => dialogoAdmin() } }, '+ Nuevo admin'),
      ),
      listaAdmins,
    ),
    h(
      'section',
      { class: 'seccion', 'aria-labelledby': 'titulo-posadas' },
      h(
        'div',
        { class: 'seccion-cabeza' },
        h('div', {}, h('h2', { id: 'titulo-posadas', text: '🎄 Posadas' }), h('p', { text: 'Todas las posadas del servidor. Solo tú puedes borrarlas.' })),
      ),
      listaPosadas,
    ),
    seccionConfiguracion(),
  );
  cargarAdmins();
  cargarPosadas();
} catch (e) {
  manejarError(e);
}
