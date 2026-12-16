// Vistas del invitado para votación, ceremonia y final (ceremonia y final se completan en la fase 5).
import { h } from '../lib/dom.js';
import { mensajeEstado, portada } from './comun.js';
import { vistaVotacion } from './votacion.js';

function vistaSimple(emoji, titulo, texto) {
  return () => {
    const raiz = h('div');
    return {
      raiz,
      actualizar(snap) {
        raiz.replaceChildren(portada(snap.posada, { compacta: true }), mensajeEstado(emoji, titulo, texto));
      },
    };
  };
}

export const VISTAS_EXTRA = {
  votacion: vistaVotacion,
  ceremonia: vistaSimple('📺', '¡Mira la pantalla!', 'Está por empezar la ceremonia de premiación.'),
  finalizada: vistaSimple('🎄', '¡Feliz Navidad!', 'Gracias por venir a la posada.'),
};
