import { get, post } from './lib/api.js';
import { $, mostrarError, ocupado } from './lib/dom.js';
import { irAPanel } from './lib/sesion.js';
import { enlaceWhatsapp } from './lib/whatsapp.js';

const form = $('#form-login');
const error = $('#error-login');
const vistaLogin = $('#vista-login');
const vistaOlvide = $('#vista-olvide');

// Si ya hay sesión, directo al panel.
get('/api/auth/yo')
  .then(({ usuario }) => irAPanel(usuario))
  .catch(() => form.usuario.focus());

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  mostrarError(error, null);
  const usuario = form.usuario.value.trim();
  const password = form.password.value;
  if (!usuario || !password) return mostrarError(error, 'Escribe tu usuario y tu contraseña');
  try {
    await ocupado(form.querySelector('button[type=submit]'), async () => {
      const r = await post('/api/auth/login', { usuario, password });
      irAPanel(r.usuario);
    });
  } catch (err) {
    mostrarError(error, err.message);
    form.password.value = '';
    form.password.focus();
  }
});

// ---------- ¿Olvidaste tu contraseña? ----------

const MENSAJE = 'Hola, necesito restablecer mi contraseña de Los Premios de la Posada. Mi usuario es: ';
let numeroContacto = null;

function actualizarEnlace() {
  $('#btn-whatsapp').href = enlaceWhatsapp(numeroContacto, MENSAJE + $('#olvide-usuario').value.trim());
}

$('#btn-olvide').addEventListener('click', async () => {
  vistaLogin.hidden = true;
  vistaOlvide.hidden = false;
  $('#olvide-usuario').value = form.usuario.value.trim();
  try {
    numeroContacto = (await get('/api/publico/contacto')).whatsapp;
  } catch {
    numeroContacto = null;
  }
  $('#con-contacto').hidden = !numeroContacto;
  $('#sin-contacto').hidden = !!numeroContacto;
  actualizarEnlace();
});

$('#olvide-usuario').addEventListener('input', actualizarEnlace);

$('#btn-volver').addEventListener('click', () => {
  vistaOlvide.hidden = true;
  vistaLogin.hidden = false;
  form.usuario.focus();
});
