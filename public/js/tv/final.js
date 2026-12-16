// Escena final de la TV: "¡Feliz Navidad!", campeón general y el ganador de cada categoría.
import { avatar } from '../lib/avatar.js';
import { lluvia } from '../lib/confeti.js';
import { h, reemplazar } from '../lib/dom.js';
import { sfx } from '../lib/sfx.js';

export function escenaFinal() {
  const raiz = h('section', { class: 'final' });
  let firma = '';
  let celebrado = false;

  return {
    raiz,
    actualizar(snap) {
      const f = snap.final;
      const nueva = JSON.stringify([snap.posada.titulo, f]);
      if (nueva === firma) return;
      firma = nueva;
      const campeones = f?.campeones ?? [];
      const categorias = f?.categorias ?? [];
      raiz.dataset.cantidad = categorias.length <= 4 ? 'pocas' : categorias.length <= 9 ? 'medio' : 'muchas';
      reemplazar(
        raiz,
        h(
          'header',
          { class: 'final-cabeza' },
          h('h1', { class: 'titulo-display', text: '¡Feliz Navidad! 🎄' }),
          h('p', { text: `Gracias por venir a ${snap.posada.titulo}` }),
        ),
        h(
          'div',
          { class: 'final-cuerpo' },
          campeones.length > 0 &&
            h(
              'section',
              { class: 'final-campeon' },
              h('p', { class: 'cer-chico', text: campeones.length > 1 ? '🏆 Campeones de la posada' : '🏆 Campeón de la posada' }),
              h(
                'div',
                { class: 'final-campeones' },
                ...campeones.map((c) =>
                  h(
                    'figure',
                    { class: 'podio-persona' },
                    h('span', { class: 'corona', 'aria-hidden': 'true' }, '👑'),
                    avatar(c, 'podio-avatar'),
                    h('figcaption', {}, h('strong', { text: c.nombre }), h('span', { text: `${c.votos} votos en total` })),
                  ),
                ),
              ),
            ),
          h(
            'ol',
            { class: 'final-ganadores' },
            ...categorias.map(({ categoria, ganadores }) =>
              h(
                'li',
                {},
                h('span', { class: 'final-emoji', 'aria-hidden': 'true' }, categoria.emoji),
                h(
                  'div',
                  { class: 'final-texto' },
                  h('span', { class: 'final-categoria', text: categoria.nombre }),
                  ganadores.length
                    ? h('span', { class: 'final-nombres' }, ...ganadores.map((g) => h('span', { class: 'final-ganador' }, avatar(g, 'final-avatar'), g.nombre)))
                    : h('span', { class: 'final-nombres texto-suave', text: 'Sin votos 🤷' }),
                ),
              ),
            ),
          ),
        ),
      );
      if (!celebrado) {
        celebrado = true;
        lluvia(5000);
        sfx.tocar('fanfarria');
        sfx.iniciarMusica();
      }
    },
    destruir() {
      sfx.detenerMusica();
    },
  };
}
