// Escena "Ceremonia" de la TV. Cada paso llega ya resuelto del servidor (ceremonia:paso) y se anima;
// si llega por snapshot (TV recargada, paso anterior) se muestra completo, sin animación.
// Tiempos iguales a COREOGRAFIA en src/services/ceremonia.js (el modo automático cuenta con ellos).
import { avatar } from '../lib/avatar.js';
import { estallido, lluvia } from '../lib/confeti.js';
import { h, reemplazar } from '../lib/dom.js';
import { sfx } from '../lib/sfx.js';

const T = { inicioGrupoMs: 600, entreLugaresMs: 1600, redobleMs: 2200, redobleCampeonMs: 3800 };
const MEDALLAS = { 1: '🥇', 2: '🥈', 3: '🥉' };
const LUGAR = { 1: 'Primer lugar', 2: 'Segundo lugar', 3: 'Tercer lugar' };
/** Ancho de cada cara del podio (vw) según cuántos comparten el escalón. */
function tamanoPodio(pos, n) {
  if (n <= 1) return pos === 1 ? 15 : 11;
  if (n === 2) return pos === 1 ? 11 : 8.5;
  if (n <= 4) return 6.5;
  if (n <= 6) return 5.2;
  if (n <= 9) return 4.4;
  return 3.4;
}
const votosTexto = (n) => `${n} ${n === 1 ? 'voto' : 'votos'}`;

export function escenaCeremonia() {
  const raiz = h('section', { class: 'cer' });
  let snap = null;
  let mostrado = null;
  const pendientes = new Set();

  const despues = (ms, fn) => {
    const t = setTimeout(() => {
      pendientes.delete(t);
      fn();
    }, ms);
    pendientes.add(t);
  };
  const cancelar = () => {
    for (const t of pendientes) clearTimeout(t);
    pendientes.clear();
  };

  function cabeza(paso, etiqueta) {
    const quien =
      paso.ambito === 'general'
        ? [h('span', { class: 'cer-cabeza-emoji', 'aria-hidden': 'true' }, '🏆'), h('span', { text: 'Ranking general' })]
        : [h('span', { class: 'cer-cabeza-emoji', 'aria-hidden': 'true' }, paso.categoria.emoji), h('span', { text: paso.categoria.nombre })];
    return h('header', { class: 'cer-cabeza' }, h('h1', {}, ...quien), h('span', { class: 'cer-etiqueta', text: etiqueta }));
  }

  // ---------- Pasos ----------

  function apertura(paso) {
    reemplazar(
      raiz,
      h(
        'div',
        { class: 'cer-centro' },
        h('p', { class: 'cer-chico', text: '🏆 Ceremonia de premiación' }),
        h('h1', { class: 'titulo-display cer-gran-titulo', text: snap?.posada.titulo ?? '' }),
        h('p', { class: 'cer-chico', text: `${paso.total} ${paso.total === 1 ? 'categoría' : 'categorías'} · ¡que empiece la fiesta! 🎉` }),
      ),
    );
  }

  function intro(paso, animar) {
    const general = paso.ambito === 'general';
    reemplazar(
      raiz,
      h(
        'div',
        { class: `cer-centro cer-intro${animar ? ' animar' : ''}` },
        h('p', { class: 'cer-chico', text: general ? 'Y ahora, lo que todos esperaban…' : `Categoría ${paso.numero} de ${paso.total}` }),
        h('p', { class: 'cer-emoji-gigante', 'aria-hidden': 'true' }, general ? '🏆' : paso.categoria.emoji),
        h('h1', { class: 'cer-titulo', text: general ? '¡El Gran Ranking General!' : paso.categoria.nombre }),
        general
          ? h('p', { class: 'cer-chico', text: 'La suma de todos los votos de la noche' })
          : paso.categoria.descripcion && h('p', { class: 'cer-chico', text: paso.categoria.descripcion }),
        paso.sinVotos && h('p', { class: 'cer-aviso', text: 'Nadie votó en esta categoría 🤷' }),
      ),
    );
    if (animar && !paso.sinVotos) sfx.tocar('redoble', { duracion: 2.4 });
  }

  function filaLugar(l) {
    return h(
      'li',
      { class: 'lugar' },
      h('span', { class: 'lugar-pos', text: `#${l.posicion}` }),
      avatar(l, 'lugar-avatar'),
      h('span', { class: 'lugar-nombre', text: l.nombre }),
      h('span', { class: 'lugar-votos', text: votosTexto(l.votos) }),
    );
  }

  function grupo(paso, animar) {
    const filas = paso.lugares.map((l) => ({ l, el: filaLugar(l) }));
    reemplazar(raiz, cabeza(paso, paso.desde === paso.hasta ? `${paso.desde}.º lugar` : `Lugares ${paso.desde} → ${paso.hasta}`), h('ol', { class: 'cer-lugares' }, ...filas.map((f) => f.el)));
    if (!animar) return;
    // Del lugar más alto al más bajo; los empatados aparecen juntos.
    const posiciones = [...new Set(paso.lugares.map((l) => l.posicion))];
    for (const f of filas) f.el.classList.add('oculto');
    posiciones.forEach((pos, i) => {
      despues(T.inicioGrupoMs + i * T.entreLugaresMs, () => {
        for (const f of filas) if (f.l.posicion === pos) f.el.classList.replace('oculto', 'revelado');
        sfx.tocar('golpe');
      });
    });
  }

  function columnaPodio(pos, lugares, { suspenso = false, nuevo = false } = {}) {
    const personas = lugares.filter((l) => l.posicion === pos);
    const revelada = personas.length > 0 && !suspenso;
    const columna = h(
      'div',
      {
        class: `columna pos-${pos}${revelada ? ' revelada' : ''}${nuevo ? ' nueva' : ''}${suspenso ? ' suspenso' : ''}`,
        'data-muchos': personas.length > 4 ? 'si' : null,
      },
      h(
        'div',
        { class: 'columna-personas' },
        revelada
          ? personas.map((l) =>
              h(
                'figure',
                { class: 'podio-persona' },
                pos === 1 && h('span', { class: 'corona', 'aria-hidden': 'true' }, '👑'),
                avatar(l, 'podio-avatar'),
                h('figcaption', {}, h('strong', { text: l.nombre }), h('span', { text: votosTexto(l.votos) })),
              ),
            )
          : h('span', { class: 'podio-incognita', 'aria-hidden': 'true' }, suspenso ? '🥁' : '❔'),
      ),
      h('div', { class: 'columna-base' }, h('span', { class: 'medalla', 'aria-hidden': 'true' }, MEDALLAS[pos]), h('span', { text: `${pos}.º` })),
    );
    // Con empates puede haber muchas personas en un mismo escalón: las caras se achican para caber.
    columna.style.setProperty('--tam-podio', `${tamanoPodio(pos, personas.length)}vw`);
    return columna;
  }

  function podio(paso, animar) {
    const columnas = (opciones) =>
      h('div', { class: 'podio' }, ...[2, 1, 3].map((pos) => columnaPodio(pos, paso.podio, pos === paso.posicion ? opciones : {})));
    const titulo = cabeza(paso, `${MEDALLAS[paso.posicion]} ${LUGAR[paso.posicion]}`);
    if (!animar) {
      reemplazar(raiz, titulo, columnas({}));
      return;
    }
    const campeon = paso.posicion === 1;
    const redoble = campeon ? T.redobleCampeonMs : T.redobleMs;
    reemplazar(raiz, titulo, columnas({ suspenso: true }));
    raiz.classList.toggle('tension', campeon);
    sfx.tocar('redoble', { duracion: redoble / 1000 });
    despues(redoble, () => {
      raiz.classList.remove('tension');
      reemplazar(raiz, titulo, columnas({ nuevo: true }));
      sfx.tocar(campeon ? 'fanfarria' : 'golpe');
      if (campeon) {
        estallido(1.4);
        lluvia(paso.ambito === 'general' ? 6000 : 3500);
        sfx.tocar('pop');
      } else {
        estallido(0.35);
      }
    });
  }

  function pintar(paso, animar) {
    cancelar();
    raiz.classList.remove('tension');
    raiz.dataset.tipo = paso.tipo;
    if (paso.tipo === 'apertura') apertura(paso);
    else if (paso.tipo === 'intro') intro(paso, animar);
    else if (paso.tipo === 'grupo') grupo(paso, animar);
    else if (paso.tipo === 'podio') podio(paso, animar);
  }

  return {
    raiz,
    actualizar(nuevo) {
      snap = nuevo;
      const c = nuevo.ceremonia;
      if (!c || c.paso === mostrado) return;
      mostrado = c.paso;
      pintar(c.actual, false);
    },
    /** ceremonia:paso — el paso nuevo se anima (hacia atrás solo se muestra). */
    pasoCeremonia(datos) {
      if (!datos?.actual) return;
      mostrado = datos.paso;
      pintar(datos.actual, datos.direccion === 'adelante');
    },
    destruir: cancelar,
  };
}
