// Escena "Votando" de la TV: categoría, temporizador circular, progreso y caras que se iluminan al votar.
// Incluye la transición entre categorías ("¡Categoría cerrada!" → siguiente) mientras ahora < abiertaEn.
import { avatar } from '../lib/avatar.js';
import { cada, faseCategoria, formatoCuenta } from '../lib/cuenta.js';
import { h, reemplazar } from '../lib/dom.js';
import { sfx } from '../lib/sfx.js';
import { ajustarMosaico } from './caras.js';

const CIRCUNFERENCIA = 2 * Math.PI * 45;

export function escenaVotacion(ctx) {
  // ---------- Estructura ----------
  const numero = h('p', { class: 'vt-numero' });
  const emoji = h('span', { class: 'vt-emoji', 'aria-hidden': 'true' });
  const nombre = h('h1', { class: 'vt-nombre' });
  const descripcion = h('p', { class: 'vt-descripcion' });

  const arco = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: 45, class: 'vt-arco', 'stroke-dasharray': CIRCUNFERENCIA })) arco.setAttribute(k, v);
  const pista = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: 45, class: 'vt-pista' })) pista.setAttribute(k, v);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(pista, arco);
  const tiempo = h('span', { class: 'vt-tiempo' });
  const reloj = h('div', { class: 'vt-reloj', role: 'timer' }, svg, tiempo);

  const progresoTexto = h('p', { class: 'vt-progreso-texto' });
  const barra = h('div', { class: 'vt-barra-relleno' });
  const progreso = h('div', { class: 'vt-progreso' }, progresoTexto, h('div', { class: 'vt-barra' }, barra));

  const mosaico = h('div', { class: 'mosaico vt-caras' });
  const transicion = h('div', { class: 'vt-transicion', hidden: true });

  const raiz = h(
    'section',
    { class: 'vt' },
    h('header', { class: 'vt-cabeza' }, h('div', { class: 'vt-titulo' }, numero, h('div', { class: 'vt-categoria' }, emoji, nombre), descripcion), reloj),
    progreso,
    mosaico,
    transicion,
  );

  // ---------- Estado ----------
  let snap = null;
  let categoriaId = null;
  let anterior = null; // resumen de la categoría que acaba de cerrar (evento categoria:transicion)
  const caras = new Map(); // id → { el, firma }
  const votaron = new Set();
  let ultimoTic = null;
  let ultimoPop = 0;
  let pasoTransicion = '';

  function pintarCaras() {
    const presentes = snap.invitados;
    ajustarMosaico(mosaico, presentes.length);
    const vivos = new Set();
    for (const inv of presentes) {
      vivos.add(inv.id);
      const firma = `${inv.nombre}|${inv.foto}`;
      let c = caras.get(inv.id);
      if (c?.firma !== firma) {
        const el = h('figure', { class: 'cara' }, avatar(inv), h('span', { text: inv.nombre }), h('b', { class: 'palomita', 'aria-hidden': 'true' }, '✔'));
        if (c) c.el.replaceWith(el);
        else mosaico.append(el);
        c = { el, firma };
        caras.set(inv.id, c);
      }
      c.el.classList.toggle('voto', votaron.has(inv.id));
      c.el.classList.toggle('ausente', inv.ausente && !votaron.has(inv.id));
    }
    for (const [id, { el }] of caras) {
      if (!vivos.has(id)) {
        el.remove();
        caras.delete(id);
      }
    }
  }

  function pintarProgreso() {
    // Quien vota deja de estar ausente, así que cuenta aunque estuviera marcado.
    const presentes = snap.invitados.filter((i) => !i.ausente || votaron.has(i.id)).length;
    const listos = snap.invitados.filter((i) => votaron.has(i.id)).length;
    progresoTexto.replaceChildren(h('strong', { text: String(listos) }), ` de ${presentes} ya votaron`);
    barra.style.width = `${presentes ? (listos / presentes) * 100 : 0}%`;
  }

  function pintarTransicion(v, ahora) {
    const fase = faseCategoria(v.categoria, ahora);
    if (fase !== 'preparando') {
      if (!transicion.hidden) {
        transicion.hidden = true;
        sfx.tocar('campanita');
      }
      pasoTransicion = '';
      return;
    }
    const resta = v.categoria.abiertaEn - ahora;
    const paso = anterior && resta > 1900 ? 'cerrada' : `siguiente:${Math.ceil(resta / 1000)}`;
    if (paso === pasoTransicion) return;
    pasoTransicion = paso;
    transicion.hidden = false;
    if (paso === 'cerrada') {
      reemplazar(
        transicion,
        h('p', { class: 'vt-tr-chico', text: anterior.estado === 'omitida' ? 'Categoría omitida' : '¡Categoría cerrada! ❄️' }),
        h('p', { class: 'vt-tr-emoji', text: anterior.emoji }),
        h('h2', { class: 'vt-tr-nombre', text: anterior.nombre }),
        h('p', { class: 'vt-tr-chico', text: 'Los resultados, en la ceremonia… 🤫' }),
      );
    } else {
      reemplazar(
        transicion,
        h('p', { class: 'vt-tr-chico', text: v.numero === 1 ? '¡Empieza la votación! 🗳️' : 'Siguiente categoría' }),
        h('p', { class: 'vt-tr-emoji', text: v.categoria.emoji }),
        h('h2', { class: 'vt-tr-nombre', text: v.categoria.nombre }),
        h('p', { class: 'vt-tr-cuenta', text: String(Math.max(1, Math.ceil(resta / 1000))) }),
      );
    }
  }

  function tic() {
    if (!snap?.votacion) return;
    const v = snap.votacion;
    const ahora = ctx.ahora();
    pintarTransicion(v, ahora);
    const fase = faseCategoria(v.categoria, ahora);
    const total = v.categoria.cierraEn - v.categoria.abiertaEn;
    const resta = fase === 'preparando' ? total : Math.max(0, v.categoria.cierraEn - ahora);
    tiempo.textContent = formatoCuenta(resta);
    arco.setAttribute('stroke-dashoffset', String(CIRCUNFERENCIA * (1 - Math.min(1, resta / total))));
    const urgente = fase === 'abierta' && resta <= 10_000;
    reloj.classList.toggle('urgente', urgente);
    reloj.classList.toggle('critico', fase === 'abierta' && resta <= 5_000);
    // Tic en cada uno de los últimos 5 segundos.
    const segundo = Math.ceil(resta / 1000);
    if (fase === 'abierta' && segundo <= 5 && segundo >= 1 && segundo !== ultimoTic) {
      ultimoTic = segundo;
      sfx.tocar('tic', { urgente: true });
    }
  }

  const detener = cada(200, tic);
  const alCambiarTamano = () => snap && ajustarMosaico(mosaico, snap.invitados.length);
  addEventListener('resize', alCambiarTamano);

  return {
    raiz,
    actualizar(nuevo) {
      snap = nuevo;
      const v = nuevo.votacion;
      if (!v) return;
      if (v.categoria.id !== categoriaId) {
        categoriaId = v.categoria.id;
        ultimoTic = null;
      }
      // El snapshot siempre es posterior a los voto:progreso ya recibidos: manda él.
      votaron.clear();
      for (const id of v.votaron) votaron.add(id);
      numero.textContent = `Categoría ${v.numero} de ${v.total}`;
      emoji.textContent = v.categoria.emoji;
      nombre.textContent = v.categoria.nombre;
      descripcion.textContent = v.categoria.descripcion ?? '';
      pintarCaras();
      pintarProgreso();
      tic();
    },
    /** voto:progreso — se ilumina la cara al instante (sin decir por quién votó). */
    votoProgreso({ categoriaId: cat, votanteId }) {
      if (cat !== categoriaId || votaron.has(votanteId)) return;
      votaron.add(votanteId);
      const c = caras.get(votanteId);
      if (c) {
        c.el.classList.add('voto', 'recien');
        c.el.classList.remove('ausente');
        setTimeout(() => c.el.classList.remove('recien'), 900);
      }
      if (Date.now() - ultimoPop > 140) {
        ultimoPop = Date.now();
        sfx.tocar('pop');
      }
      if (snap) pintarProgreso();
    },
    /** categoria:transicion — guarda la que cerró para la animación. */
    transicion(datos) {
      anterior = datos.anterior;
      if (anterior) sfx.tocar('cierre');
      pasoTransicion = '';
    },
    destruir() {
      detener();
      removeEventListener('resize', alCambiarTamano);
    },
  };
}
