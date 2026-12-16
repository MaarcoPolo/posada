// Vistas del invitado para votación, ceremonia y final (se completan en las fases 4 y 5).
import { h } from '../lib/dom.js';
import { mensajeEstado, portada } from './comun.js';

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
  votacion: vistaSimple('🗳️', '¡Empezó la votación!', 'Prepárate…'),
  ceremonia: vistaSimple('📺', '¡Mira la pantalla!', 'Está por empezar la ceremonia de premiación.'),
  finalizada: vistaSimple('🎄', '¡Feliz Navidad!', 'Gracias por venir a la posada.'),
};
