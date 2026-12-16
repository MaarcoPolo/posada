// Pestaña "En vivo": iniciar la votación y controlarla (tiempo, +30 s, forzar cierre, omitir, ausentes, conteo).
import { patch, post } from '../lib/api.js';
import { avatar } from '../lib/avatar.js';
import { cada, faseCategoria, formatoCuenta } from '../lib/cuenta.js';
import { confirmar, h, ocupado, reemplazar, toast } from '../lib/dom.js';
import { manejarError } from '../lib/sesion.js';
import { segmentado, textoTiempo, valorSegmentado } from './campos.js';

/** Barra con ancho por CSSOM (la CSP no permite atributos style). */
function relleno(clase, fraccion) {
  const el = h('span', { class: clase });
  el.style.width = `${Math.round(Math.max(0, Math.min(1, fraccion)) * 100)}%`;
  return el;
}

const ORDINALES = { 1: '1.er', 2: '2.º', 3: '3.er' };

/** Igual que etiquetaPaso del servidor: qué se ve en la TV. */
function etiquetaPaso(paso) {
  const quien = paso.ambito === 'general' ? '🏆 General' : `${paso.categoria?.emoji ?? ''} ${paso.categoria?.nombre ?? ''}`.trim();
  if (paso.tipo === 'apertura') return '🎬 Apertura';
  if (paso.tipo === 'intro') return paso.ambito === 'general' ? '🏆 Gran Ranking General' : `${quien} (presentación)`;
  if (paso.tipo === 'grupo') return paso.desde === paso.hasta ? `${quien}: ${paso.desde}.º lugar` : `${quien}: lugares ${paso.desde}→${paso.hasta}`;
  if (paso.tipo === 'podio') return `${quien}: ${ORDINALES[paso.posicion]} lugar`;
  return '';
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
    const clave = JSON.stringify([estado, snap?.votacion, snap?.invitados, snap?.categorias, snap?.ceremonia, snap?.final, verConteo, lote?.generadoEn]);
    if (!forzar && clave === claveVista) return;
    claveVista = clave;
    if (estado === 'borrador' || estado === 'registro') reemplazar(contenido, ...vistaPreparacion());
    else if (estado === 'votacion' && snap) reemplazar(contenido, tarjetaActual(), tarjetaConteo(), listaCategorias());
    else if (estado === 'ceremonia' && snap?.ceremonia) reemplazar(contenido, ...vistaCeremonia());
    else if (estado === 'finalizada' && snap) reemplazar(contenido, ...vistaFinal());
  }

  // ---------- Ceremonia ----------

  const autoCuenta = h('span', { class: 'texto-suave' });

  function vistaCeremonia() {
    const c = snap.ceremonia;
    const ultimo = c.paso >= c.total - 1;
    const anterior = boton('◀ Anterior', 'contorno', (b) => control('ceremonia_anterior', b));
    anterior.disabled = c.paso === 0;
    const siguiente = ultimo
      ? boton('🎄 Finalizar posada', 'primario boton-grande', async (b) => {
          const ok = await confirmar({
            titulo: '¿Terminamos la posada? 🎄',
            mensaje: 'La TV mostrará el resumen final y cada invitado verá sus premios en su celular.',
            aceptar: '¡Finalizar!',
          });
          if (ok) await control('finalizar', b, '¡Feliz Navidad! 🎄');
        })
      : boton('Siguiente ▶', 'primario boton-grande', (b) => control('ceremonia_siguiente', b));

    const segundos = segmentado(
      'auto-segundos',
      [5, 8, 12, 20].map((n) => ({ valor: n, texto: `${n} s` })),
      [5, 8, 12, 20].includes(c.autoSegundos) ? c.autoSegundos : 8,
      { etiqueta: 'Segundos entre pasos' },
    );
    const auto = h('input', { type: 'checkbox', checked: c.auto });
    const enviarAuto = async () => {
      try {
        const r = await post(`/api/posadas/${id()}/control`, {
          accion: 'ceremonia_auto',
          activo: auto.checked,
          segundos: Number(valorSegmentado(segundos)),
        });
        editor.actualizar(r.posada);
      } catch (e) {
        auto.checked = !auto.checked;
        manejarError(e);
      }
    };
    auto.addEventListener('change', enviarAuto);
    segundos.addEventListener('change', () => auto.checked && enviarAuto());

    return [
      h(
        'section',
        { class: 'tarjeta actual' },
        h('p', { class: 'texto-suave', text: `🏆 Ceremonia · paso ${c.paso + 1} de ${c.total}` }),
        h('div', { class: 'progreso-admin' }, relleno('progreso-relleno', (c.paso + 1) / c.total)),
        h('h2', { text: `En la TV: ${etiquetaPaso(c.actual)}` }),
        resumenPaso(c.actual),
        c.siguiente && h('p', { class: 'texto-suave', text: `Sigue: ${c.siguiente}` }),
        h('div', { class: 'acciones-ceremonia' }, anterior, siguiente),
      ),
      h(
        'section',
        { class: 'tarjeta conteo' },
        h('label', { class: 'interruptor' }, auto, h('span', { text: '⏯️ Modo automático (avanza solo)' })),
        h('div', { class: 'campo' }, h('span', { text: 'Pausa entre pasos (además de la animación)' }), segundos),
        c.auto && autoCuenta,
      ),
      !ultimo &&
        h(
          'details',
          { class: 'tarjeta terminar-ya' },
          h('summary', { text: '¿Terminar la ceremonia ya?' }),
          h('p', { class: 'texto-suave', text: 'Se salta lo que falte y la TV muestra el resumen final con todos los ganadores.' }),
          boton('🎄 Finalizar ahora', 'peligro', async (b) => {
            const ok = await confirmar({ titulo: '¿Finalizar sin terminar la ceremonia?', mensaje: 'Ya no se podrá regresar.', aceptar: 'Finalizar', peligro: true });
            if (ok) await control('finalizar', b);
          }),
        ),
    ];
  }

  /** Lo que la TV muestra en este paso (nombres y votos ya revelados). */
  function resumenPaso(paso) {
    const lugares = paso.tipo === 'podio' ? paso.podio : paso.lugares;
    if (!lugares?.length) return null;
    return h(
      'ol',
      { class: 'barras resumen-paso' },
      ...[...lugares]
        .sort((a, b) => a.posicion - b.posicion)
        .map((l) => h('li', {}, h('strong', { text: `#${l.posicion}` }), h('span', { class: 'barra-nombre', text: l.nombre }), h('span', { text: `${l.votos} ${l.votos === 1 ? 'voto' : 'votos'}` }))),
    );
  }

  function vistaFinal() {
    const f = snap.final;
    return [
      h(
        'section',
        { class: 'tarjeta mensaje-centro' },
        h('p', { class: 'emoji-grande', text: '🎄' }),
        h('h2', { text: '¡La posada terminó! ¡Feliz Navidad!' }),
        h('p', { class: 'texto-suave', text: 'La TV muestra el resumen y cada invitado ve "Tus premios" en su celular.' }),
      ),
      f &&
        h(
          'section',
          { class: 'tarjeta' },
          f.campeones.length > 0 && h('h3', { text: `🏆 ${f.campeones.map((c) => c.nombre).join(' y ')}` }),
          h(
            'ol',
            { class: 'lista-vivo' },
            ...f.categorias.map(({ categoria, ganadores }) =>
              h(
                'li',
                {},
                h('span', { 'aria-hidden': 'true' }, categoria.emoji),
                h('span', { class: 'cat-nombre', text: categoria.nombre }),
                h('strong', { text: ganadores.map((g) => g.nombre).join(', ') || '—' }),
              ),
            ),
          ),
        ),
    ];
  }

  function tic() {
    const proximo = snap?.ceremonia?.auto && snap.ceremonia.proximoEn;
    if (proximo) autoCuenta.textContent = `Avanza solo en ${Math.max(0, Math.ceil((proximo - editor.ahora()) / 1000))} s`;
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
