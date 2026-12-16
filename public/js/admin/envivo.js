// Pestaña "En vivo": iniciar la votación y controlarla (tiempo, +30 s, forzar cierre, omitir, ausentes, conteo).
import { patch, post } from '../lib/api.js';
import { avatar } from '../lib/avatar.js';
import { cada, faseCategoria, formatoCuenta } from '../lib/cuenta.js';
import { confirmar, h, ocupado, reemplazar, toast } from '../lib/dom.js';
import { manejarError } from '../lib/sesion.js';
import { textoTiempo } from './campos.js';

/** Barra con ancho por CSSOM (la CSP no permite atributos style). */
function relleno(clase, fraccion) {
  const el = h('span', { class: clase });
  el.style.width = `${Math.round(Math.max(0, Math.min(1, fraccion)) * 100)}%`;
  return el;
}

const MOTIVOS = { todos: 'votaron todos', tiempo: 'se acabó el tiempo', forzado: 'cierre forzado' };

export function pestanaEnVivo(panel, editor) {
  const id = () => editor.posada.id;
  const contenido = h('div', { class: 'envivo' });
  panel.replaceChildren(contenido);

  let snap = editor.snap;
  let verConteo = false;
  let lote = null;
  let claveVista = '';
  const reloj = h('span', { class: 'chip reloj-admin', role: 'timer' });

  async function control(accion, boton, mensaje) {
    try {
      await ocupado(boton, async () => {
        const r = await post(`/api/posadas/${id()}/control`, { accion });
        editor.actualizar(r.posada);
      });
      if (mensaje) toast(mensaje, 'exito');
    } catch (e) {
      manejarError(e);
    }
  }

  function boton(texto, clase, fn) {
    const b = h('button', { class: `boton ${clase}`, type: 'button', on: { click: () => fn(b) } }, texto);
    return b;
  }

  // ---------- Antes de votar ----------

  function vistaPreparacion() {
    const p = editor.posada;
    const nInv = snap?.invitados.length ?? p.totales.invitados;
    const nCat = snap?.categorias.length ?? p.totales.categorias;
    const okInv = nInv >= 3;
    const okCat = nCat >= 1;
    const item = (ok, texto, ayuda) =>
      h('li', { class: ok ? 'ok' : 'falta' }, h('span', { 'aria-hidden': 'true' }, ok ? '✅' : '⬜'), h('div', {}, h('strong', { text: texto }), ayuda && h('small', { class: 'texto-suave', text: ayuda })));
    const iniciar = boton('🗳️ ¡Iniciar votación!', 'primario boton-grande', async (b) => {
      const ok = await confirmar({
        titulo: '¿Empezamos a votar? 🗳️',
        mensaje: `Se cierra el registro (ya no podrá entrar nadie más) y se abre la primera de ${nCat} categorías en la TV y en los celulares.`,
        aceptar: '¡A votar!',
      });
      if (ok) await control('iniciar_votacion', b, '¡Arrancó la votación! 🎉');
    });
    iniciar.disabled = !(okInv && okCat);
    return [
      h('div', { class: 'seccion-cabeza' }, h('h2', { text: '🗳️ Listos para votar' })),
      h(
        'ul',
        { class: 'checklist' },
        item(okInv, `${nInv} ${nInv === 1 ? 'invitado' : 'invitados'}`, okInv ? null : 'Se necesitan al menos 3.'),
        item(okCat, `${nCat} ${nCat === 1 ? 'categoría' : 'categorías'}`, okCat ? null : 'Agrega al menos una en la pestaña Categorías.'),
        item(p.estado === 'registro', p.estado === 'registro' ? 'Registro abierto' : 'Registro en pausa', 'Al iniciar se cierra: ya no podrá entrar nadie más.'),
      ),
      h('p', { class: 'texto-suave', text: 'Tip: pon la TV en la pestaña "QR y TV" → "Abrir pantalla" y presiona "Encender la posada" antes de empezar.' }),
      iniciar,
    ];
  }

  // ---------- Durante la votación ----------

  function tarjetaActual() {
    const v = snap.votacion;
    if (!v) return h('section', { class: 'tarjeta actual' }, h('p', { text: '❄️ Cambiando de categoría…' }));
    const votaron = new Set(v.votaron);
    const pendientes = snap.invitados.filter((i) => !i.ausente && !votaron.has(i.id));
    const presentes = snap.invitados.filter((i) => !i.ausente || votaron.has(i.id)).length;
    const listos = snap.invitados.filter((i) => votaron.has(i.id)).length;

    return h(
      'section',
      { class: 'tarjeta actual' },
      h(
        'div',
        { class: 'actual-cabeza' },
        h('span', { class: 'actual-emoji', 'aria-hidden': 'true' }, v.categoria.emoji),
        h('div', {}, h('p', { class: 'texto-suave', text: `Categoría ${v.numero} de ${v.total}` }), h('h2', { text: v.categoria.nombre })),
        reloj,
      ),
      h('div', { class: 'progreso-admin' }, relleno('progreso-relleno', presentes ? listos / presentes : 0)),
      h('p', {}, h('strong', { text: `${listos} de ${presentes}` }), ' ya votaron'),
      h(
        'div',
        { class: 'acciones-vivo' },
        boton('⏱️ +30 s', 'secundario', (b) => control('agregar_tiempo', b, '+30 segundos ⏱️')),
        boton('⏭️ Forzar cierre', 'contorno', async (b) => {
          const ok = await confirmar({
            titulo: '¿Cerrar esta categoría ya? ⏭️',
            mensaje: pendientes.length ? `Todavía faltan ${pendientes.length} por votar. Sus votos ya no contarán.` : 'Se pasa a la siguiente categoría.',
            aceptar: 'Cerrar',
          });
          if (ok) await control('forzar_cierre', b);
        }),
        boton('🚫 Omitir', 'peligro', async (b) => {
          const ok = await confirmar({
            titulo: '¿Omitir esta categoría? 🚫',
            mensaje: 'No contará para la ceremonia y se descartan los votos que ya tenga.',
            aceptar: 'Omitir',
            peligro: true,
          });
          if (ok) await control('omitir_categoria', b);
        }),
      ),
      pendientes.length > 0 &&
        h(
          'div',
          { class: 'faltan' },
          h('h3', { text: `⏳ Faltan ${pendientes.length}` }),
          h('p', { class: 'texto-suave', text: '¿Alguien ya se fue? Márcalo como ausente para no esperarlo.' }),
          h(
            'ul',
            { class: 'lista-faltan' },
            ...pendientes.map((i) => {
              const b = h(
                'button',
                {
                  class: 'boton contorno chico',
                  type: 'button',
                  'aria-label': `Marcar a ${i.nombre} como ausente`,
                  on: {
                    click: async () => {
                      try {
                        await ocupado(b, () => patch(`/api/posadas/${id()}/invitados/${i.id}`, { ausente: true }));
                      } catch (e) {
                        manejarError(e);
                      }
                    },
                  },
                },
                '🙈 Se fue',
              );
              return h('li', {}, avatar(i, 'avatar-mini'), h('span', { text: i.nombre }), b);
            }),
          ),
        ),
    );
  }

  function tarjetaConteo() {
    const interruptor = h('input', {
      type: 'checkbox',
      checked: verConteo,
      on: {
        change: (e) => {
          verConteo = e.target.checked;
          editor.socket?.emit('conteo:activar', { activo: verConteo });
          if (!verConteo) lote = null;
          pintar(true);
        },
      },
    });
    const v = snap.votacion;
    const nombres = new Map(snap.invitados.map((i) => [i.id, i]));
    const vigente = lote && v && lote.categoriaId === v.categoria.id;
    const maximo = vigente ? Math.max(1, ...lote.conteo.map((x) => x.votos)) : 1;
    return h(
      'section',
      { class: 'tarjeta conteo' },
      h('label', { class: 'interruptor' }, interruptor, h('span', { text: '👀 Ver conteo en vivo (spoiler)' })),
      verConteo &&
        (vigente
          ? h(
              'div',
              {},
              lote.conteo.length === 0
                ? h('p', { class: 'texto-suave', text: 'Todavía no hay votos.' })
                : h(
                    'ol',
                    { class: 'barras' },
                    ...lote.conteo.map((x) =>
                      h(
                        'li',
                        {},
                        h('span', { class: 'barra-nombre', text: nombres.get(x.nominadoId)?.nombre ?? '—' }),
                        h('span', { class: 'barra-pista' }, relleno('barra-valor', x.votos / maximo)),
                        h('strong', { text: String(x.votos) }),
                      ),
                    ),
                  ),
              h('small', { class: 'texto-suave', text: 'Se actualiza cada 10 segundos para que nadie adivine quién votó por quién.' }),
            )
          : h('p', { class: 'texto-suave', text: '⏳ El conteo llega en unos segundos…' })),
    );
  }

  function listaCategorias() {
    const iconos = { pendiente: '⏳', votando: '🗳️', cerrada: '✅', omitida: '🚫' };
    return h(
      'section',
      { class: 'tarjeta' },
      h('h3', { text: '📋 Categorías' }),
      h(
        'ol',
        { class: 'lista-vivo' },
        ...snap.categorias.map((c) => {
          const chip =
            c.estado === 'pendiente'
              ? h(
                  'button',
                  {
                    class: 'chip chip-tiempo',
                    type: 'button',
                    'aria-label': `Tiempo de ${c.nombre}: ${c.timerSegundos === 120 ? '2 minutos' : '1 minuto'}. Toca para cambiar.`,
                    on: {
                      click: async () => {
                        try {
                          await patch(`/api/posadas/${id()}/categorias/${c.id}`, { timerSegundos: c.timerSegundos === 120 ? 60 : 120 });
                        } catch (e) {
                          manejarError(e);
                        }
                      },
                    },
                  },
                  textoTiempo(c.timerSegundos),
                )
              : h('span', { class: 'texto-suave' }, c.estado === 'cerrada' ? MOTIVOS[c.cierreMotivo] ?? '' : c.estado === 'votando' ? 'votando ahora' : 'omitida');
          return h('li', { class: `cat-${c.estado}` }, h('span', { 'aria-hidden': 'true' }, iconos[c.estado]), h('span', { class: 'cat-nombre' }, `${c.emoji} ${c.nombre}`), chip);
        }),
      ),
      h('small', { class: 'texto-suave', text: 'Puedes cambiar el tiempo (1 o 2 min) de las que aún no empiezan.' }),
    );
  }

  // ---------- Pintado ----------

  function pintar(forzar = false) {
    const estado = snap?.estado ?? editor.posada.estado;
    const clave = JSON.stringify([estado, snap?.votacion, snap?.invitados, snap?.categorias, verConteo, lote?.generadoEn]);
    if (!forzar && clave === claveVista) return;
    claveVista = clave;
    if (estado === 'borrador' || estado === 'registro') reemplazar(contenido, ...vistaPreparacion());
    else if (estado === 'votacion' && snap) reemplazar(contenido, tarjetaActual(), tarjetaConteo(), listaCategorias());
    else if (estado === 'ceremonia') {
      reemplazar(contenido, h('section', { class: 'tarjeta mensaje-centro' }, h('p', { class: 'emoji-grande', text: '🏆' }), h('h2', { text: '¡Se acabó la votación!' }), h('p', { class: 'texto-suave', text: 'La ceremonia de premiación está lista.' })));
    } else {
      reemplazar(contenido, h('section', { class: 'tarjeta mensaje-centro' }, h('p', { class: 'emoji-grande', text: '🎄' }), h('h2', { text: '¡La posada terminó!' })));
    }
  }

  function tic() {
    const v = snap?.votacion;
    if (!v) return;
    const ahora = editor.ahora();
    const fase = faseCategoria(v.categoria, ahora);
    reloj.textContent = fase === 'preparando' ? '⏳ Abriendo…' : `⏱️ ${formatoCuenta(v.categoria.cierraEn - ahora)}`;
    reloj.classList.toggle('urgente', fase === 'abierta' && v.categoria.cierraEn - ahora <= 10_000);
  }

  editor.alEstado((s) => {
    snap = s;
    pintar();
    tic();
  });
  editor.alEvento('conteo:lote', (l) => {
    lote = l;
    if (verConteo) pintar();
  });
  editor.alLimpiar(cada(250, tic));
  editor.alLimpiar(() => verConteo && editor.socket?.emit('conteo:activar', { activo: false }));
  pintar(true);
}
