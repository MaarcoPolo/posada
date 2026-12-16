// Escenas de votación, ceremonia y final (se completan en las fases 4 y 5).
import { h } from '../lib/dom.js';

function escenaSimple(emoji, titulo) {
  return () => {
    const raiz = h('section', { class: 'aviso-tv' });
    return {
      raiz,
      actualizar(snap) {
        raiz.replaceChildren(h('span', { class: 'emoji' }, emoji), h('h1', { class: 'titulo-display', text: snap.posada.titulo }), h('p', { text: titulo }));
      },
    };
  };
}

export const ESCENAS_EXTRA = {
  votacion: escenaSimple('🗳️', '¡Empezó la votación!'),
  ceremonia: escenaSimple('🏆', 'Ceremonia de premiación'),
  finalizada: escenaSimple('🎄', '¡Feliz Navidad!'),
};
