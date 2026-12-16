// Vista de espera (registro abierto o pausado): ya estás dentro, aquí esperas a que empiece la votación.
import { post } from '../lib/api.js';
import { avatar } from '../lib/avatar.js';
import { h, toast } from '../lib/dom.js';
import { marcoSelfie, portada } from './comun.js';
import { inputSelfie, prepararSelfie } from './selfie.js';

export function vistaEspera(ctx) {
  const raiz = h('div');
  let subiendo = false;

  async function cambiarSelfie(archivo) {
    if (subiendo) return;
    subiendo = true;
    try {
      const datos = new FormData();
      datos.append('foto', await prepararSelfie(archivo), 'selfie.jpg');
      await post(`/api/p/${ctx.slug}/foto`, datos, { token: ctx.token });
      toast('¡Qué buena foto! 📸', 'exito');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      subiendo = false;
    }
  }

  return {
    raiz,
    actualizar(snap) {
      const yo = snap.yo;
      const n = snap.invitados.length;
      const otros = snap.invitados.filter((i) => i.id !== yo?.id).slice(-30);
      raiz.replaceChildren(
        portada(snap.posada, { compacta: true }),
        h(
          'section',
          { class: 'espera' },
          yo && marcoSelfie(yo, '🎅'),
          h('h2', { text: '¡Ya estás en la posada! 🎉' }),
          yo && h('p', { class: 'yo-nombre', text: yo.nombre }),
          snap.estado === 'registro' &&
            yo &&
            h('label', { class: 'boton contorno' }, yo.foto ? '🔄 Cambiar mi selfie' : '📸 Agregar una selfie', inputSelfie(cambiarSelfie)),
          h(
            'div',
            { class: 'tarjeta' },
            h('p', {}, h('strong', { text: `🎅 Ya somos ${n} ${n === 1 ? 'invitado' : 'invitados'}` })),
            otros.length > 0 && h('div', { class: 'mini-mosaico' }, ...otros.map((i) => avatar(i))),
            h('p', { class: 'texto-suave' }, snap.estado === 'borrador'
              ? 'El anfitrión pausó el registro un momento ⏸️'
              : 'Cuando empiece la votación, aquí aparecerán las categorías. ¡No cierres esta página! ',
            h('span', { class: 'pulso', 'aria-hidden': 'true' }, '⭐')),
          ),
        ),
      );
    },
  };
}
