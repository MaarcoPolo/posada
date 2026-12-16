// Registro libre: nombre + selfie opcional.
import { post } from '../lib/api.js';
import { avatar, avatarSvg } from '../lib/avatar.js';
import { h, mostrarError, ocupado, reemplazar } from '../lib/dom.js';
import { vibrar } from '../lib/sfx.js';
import { inputSelfie, prepararSelfie } from './selfie.js';

/** Formulario de registro. alRegistrar({ token, invitado }) se llama al terminar. */
export function formularioRegistro(slug, alRegistrar) {
  let foto = null;
  let urlFoto = null;
  const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
  const nombre = h('input', {
    name: 'nombre',
    maxlength: 24,
    autocomplete: 'nickname',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    required: true,
    placeholder: 'Tu nombre o apodo',
    'aria-label': 'Tu nombre',
  });
  const marco = h('div', { class: 'selfie-marco' });
  const acciones = h('div', { class: 'selfie-acciones' });
  const entrar = h('button', { class: 'boton primario ancho boton-grande', type: 'submit' }, '¡Entrar a la posada! 🎉');

  const input = inputSelfie(async (archivo) => {
    mostrarError(error, null);
    try {
      foto = await prepararSelfie(archivo);
      if (urlFoto) URL.revokeObjectURL(urlFoto);
      urlFoto = URL.createObjectURL(foto);
      pintarSelfie();
    } catch (e) {
      mostrarError(error, e.message);
    }
  });

  function pintarSelfie() {
    const texto = nombre.value.trim() || '?';
    marco.replaceChildren(
      foto ? avatar({ nombre: texto, foto: urlFoto }) : avatarSvg(texto),
      h('span', { class: 'insignia', 'aria-hidden': 'true' }, foto ? '✨' : '📷'),
    );
    reemplazar(acciones,
      h('label', { class: `boton ${foto ? 'contorno' : 'secundario'}` }, foto ? '🔄 Repetir selfie' : 'Tómate una selfie 🤳', input),
      foto &&
        h(
          'button',
          {
            class: 'boton contorno',
            type: 'button',
            on: {
              click: () => {
                foto = null;
                pintarSelfie();
              },
            },
          },
          'Quitar',
        ),
    );
  }
  nombre.addEventListener('input', () => {
    if (!foto) pintarSelfie();
  });
  pintarSelfie();

  const form = h(
    'form',
    { class: 'tarjeta registro', novalidate: true },
    h('h2', { text: '¡Únete a la posada! 🎄' }),
    h('label', { class: 'campo' }, h('span', { class: 'solo-lectores', text: 'Tu nombre' }), nombre),
    h('div', { class: 'selfie' }, marco, acciones, h('small', { class: 'ayuda texto-suave', text: 'La selfie es opcional: si no, te hacemos un avatar navideño.' })),
    error,
    entrar,
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    mostrarError(error, null);
    const valor = nombre.value.trim().replace(/\s+/g, ' ');
    if (valor.length < 2) {
      nombre.focus();
      return mostrarError(error, 'Escribe tu nombre (mínimo 2 letras) 😊');
    }
    const datos = new FormData();
    datos.append('nombre', valor);
    if (foto) datos.append('foto', foto, 'selfie.jpg');
    try {
      await ocupado(entrar, async () => {
        entrar.textContent = 'Entrando… 🛷';
        const r = await post(`/api/p/${slug}/registro`, datos);
        vibrar([30, 60, 30]);
        alRegistrar(r);
      });
    } catch (err) {
      entrar.textContent = '¡Entrar a la posada! 🎉';
      mostrarError(error, err.message);
      if (err.codigo === 'NOMBRE_DUPLICADO') nombre.focus();
    }
  });

  return { form, enfocar: () => nombre.focus() };
}
