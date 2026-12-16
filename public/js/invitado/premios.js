// Celular durante la ceremonia ("📺 ¡Mira la pantalla!") y al final ("🎁 Tus premios").
import { get } from '../lib/api.js';
import { avatar } from '../lib/avatar.js';
import { h, reemplazar } from '../lib/dom.js';
import { vibrar } from '../lib/sfx.js';
import { mensajeEstado, portada } from './comun.js';

// Mismos tiempos que la coreografía de la TV: el celular no debe adelantarse a la pantalla.
const T = { inicioGrupoMs: 600, entreLugaresMs: 1600, redobleMs: 2200, redobleCampeonMs: 3800 };
const MEDALLAS = { 1: '🥇', 2: '🥈', 3: '🥉' };
const ORDINALES = { 1: '1.er', 2: '2.º', 3: '3.er' };
const ordinal = (n) => ORDINALES[n] ?? `${n}.º`;

function queSeVe(paso) {
  const quien = paso.ambito === 'general' ? '🏆 el Ranking General' : `${paso.categoria?.emoji} ${paso.categoria?.nombre}`;
  return paso.tipo === 'apertura' ? 'Está por empezar la ceremonia de premiación.' : `Ahora: ${quien}`;
}

/** Cuánto tarda la TV en revelar al invitado `id` dentro del paso (o null si no sale). */
function demoraRevelacion(paso, id) {
  if (paso.tipo === 'podio') {
    if (!paso.lugares.some((l) => l.id === id)) return null;
    return paso.posicion === 1 ? T.redobleCampeonMs : T.redobleMs;
  }
  if (paso.tipo === 'grupo') {
    const yo = paso.lugares.find((l) => l.id === id);
    if (!yo) return null;
    const posiciones = [...new Set(paso.lugares.map((l) => l.posicion))];
    return T.inicioGrupoMs + posiciones.indexOf(yo.posicion) * T.entreLugaresMs;
  }
  return null;
}

export function vistaCeremonia() {
  const raiz = h('div');
  const celebracion = h('div', { class: 'celebracion', role: 'status', hidden: true });
  let pasoVisto = null;
  let temporizador = 0;

  return {
    raiz,
    actualizar(snap) {
      const c = snap.ceremonia;
      if (!c) return;
      const primera = pasoVisto === null;
      if (c.paso === pasoVisto) return;
      pasoVisto = c.paso;
      clearTimeout(temporizador);
      celebracion.hidden = true;
      reemplazar(raiz, portada(snap.posada, { compacta: true }), mensajeEstado('📺', '¡Mira la pantalla!', queSeVe(c.actual)), celebracion);

      const yo = snap.yo?.id;
      const demora = demoraRevelacion(c.actual, yo);
      if (demora === null) return;
      const mio = c.actual.lugares.find((l) => l.id === yo);
      const donde = c.actual.ambito === 'general' ? 'el Ranking General' : c.actual.categoria.nombre;
      temporizador = setTimeout(
        () => {
          reemplazar(
            celebracion,
            h('span', { class: 'emoji-grande', 'aria-hidden': 'true' }, MEDALLAS[mio.posicion] ?? '🎉'),
            h('h2', { text: '¡Eres tú! 🎉' }),
            h('p', { text: `${ordinal(mio.posicion)} lugar en ${donde}` }),
          );
          celebracion.hidden = false;
          vibrar([80, 50, 80, 50, 160]);
        },
        primera ? 0 : demora,
      );
    },
    destruir() {
      clearTimeout(temporizador);
    },
  };
}

export function vistaFinal(ctx) {
  const raiz = h('div', { class: 'final-cel' });
  const misPremios = h('section', { class: 'tarjeta premios' }, h('p', { class: 'texto-suave', text: 'Calentando el ponche… 🍵' }));
  let pedido = false;
  let firma = '';

  async function cargarPremios() {
    try {
      const r = await get(`/api/p/${ctx.slug}/mis-premios`, { token: ctx.token });
      const lista = [...r.premios].sort((a, b) => a.posicion - b.posicion);
      if (!lista.length && !r.general) {
        reemplazar(
          misPremios,
          h('h2', { text: '🎁 Tus premios' }),
          h('p', { text: 'Esta vez no te tocó premio, ¡pero fuiste parte de la mejor posada! 🎄' }),
        );
        return;
      }
      reemplazar(
        misPremios,
        h('h2', { text: '🎁 Tus premios' }),
        r.general &&
          h(
            'p',
            { class: 'premio-general' },
            h('span', { 'aria-hidden': 'true' }, MEDALLAS[r.general.posicion] ?? '🏆'),
            ` ${ordinal(r.general.posicion)} lugar en el Ranking General (${r.general.votos} votos)`,
          ),
        lista.length > 0 &&
          h(
            'ul',
            { class: 'lista-premios' },
            ...lista.map((p) =>
              h(
                'li',
                {},
                h('span', { class: 'premio-medalla', 'aria-hidden': 'true' }, MEDALLAS[p.posicion] ?? `#${p.posicion}`),
                h('span', { class: 'premio-texto' }, h('strong', { text: `${p.categoria.emoji} ${p.categoria.nombre}` }), h('small', { text: `${ordinal(p.posicion)} lugar · ${p.votos} ${p.votos === 1 ? 'voto' : 'votos'}` })),
              ),
            ),
          ),
      );
      if (lista.some((p) => p.posicion === 1) || r.general?.posicion === 1) vibrar([60, 40, 60]);
    } catch {
      reemplazar(misPremios, h('p', { class: 'texto-suave', text: 'No pudimos cargar tus premios; recarga la página para intentar de nuevo.' }));
    }
  }

  return {
    raiz,
    actualizar(snap) {
      const nueva = JSON.stringify(snap.final);
      if (nueva !== firma) {
        firma = nueva;
        const f = snap.final;
        reemplazar(
          raiz,
          portada(snap.posada, { compacta: true }),
          mensajeEstado('🎄', '¡Feliz Navidad!', 'Gracias por venir a la posada.'),
          misPremios,
          f &&
            h(
              'section',
              { class: 'tarjeta ganadores-cel' },
              h('h2', { text: '🏆 Los ganadores' }),
              f.campeones.length > 0 &&
                h('p', { class: 'campeon-cel' }, ...f.campeones.map((c) => h('span', { class: 'final-ganador' }, avatar(c, 'avatar-mini'), c.nombre)), ' 👑'),
              h(
                'ul',
                { class: 'lista-premios' },
                ...f.categorias.map(({ categoria, ganadores }) =>
                  h(
                    'li',
                    {},
                    h('span', { class: 'premio-medalla', 'aria-hidden': 'true' }, categoria.emoji),
                    h('span', { class: 'premio-texto' }, h('small', { text: categoria.nombre }), h('strong', { text: ganadores.map((g) => g.nombre).join(', ') || 'Sin votos' })),
                  ),
                ),
              ),
            ),
        );
      }
      if (!pedido) {
        pedido = true;
        cargarPremios();
      }
    },
  };
}
