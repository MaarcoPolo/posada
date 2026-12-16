// Votación: categorías en secuencia, votos definitivos y anónimos, cierre por quórum, tiempo o a mano.
// El servidor es la fuente de verdad de estados y temporizadores. Las funciones de cierre son idempotentes.
import { congelarCeremonia } from './ceremonia.js';
import { conflicto, ErrorHttp, invalido, noEncontrado } from './errores.js';
import { obtenerPosada } from './posadas.js';

export const MINIMO_INVITADOS = 3;
export const EXTRA_SEGUNDOS = 30;
/** "+30 s" no puede dejar la categoría abierta más de esto (desde ahora). */
export const MAXIMO_RESTANTE_SEGUNDOS = 10 * 60;

/** Tiempos configurables (las pruebas los aceleran). */
export function tiempos(ctx) {
  return { transicionMs: 3500, segundoMs: 1000, ...ctx.tiempos };
}

const claveTimer = (categoriaId) => `categoria:${categoriaId}`;

function categoriaVotando(db, posadaId) {
  return db.prepare("SELECT * FROM categorias WHERE posada_id = ? AND estado = 'votando'").get(posadaId);
}

/** Cuántos invitados presentes (no ausentes) faltan por votar en la categoría. */
export function faltanPorVotar(db, posadaId, categoriaId) {
  return db
    .prepare(
      `SELECT COUNT(*) n FROM invitados
       WHERE posada_id = ? AND ausente = 0
         AND id NOT IN (SELECT votante_id FROM votos WHERE categoria_id = ?)`,
    )
    .get(posadaId, categoriaId).n;
}

function programarCierre(ctx, posadaId, c) {
  ctx.timers.programar(claveTimer(c.id), c.cierra_en, () => alVencer(ctx, posadaId, c.id));
}

/** El timer venció: si alguien sumó tiempo se reprograma; si no, se cierra por tiempo. */
function alVencer(ctx, posadaId, categoriaId) {
  try {
    const c = ctx.db.prepare("SELECT * FROM categorias WHERE id = ? AND estado = 'votando'").get(categoriaId);
    if (!c) return;
    if (c.cierra_en > Date.now() + 25) return programarCierre(ctx, posadaId, c);
    cerrarCategoria(ctx, posadaId, categoriaId, 'tiempo');
  } catch (err) {
    ctx.logger.error({ err, categoriaId }, 'Error al cerrar la categoría por tiempo');
  }
}

/**
 * Abre la siguiente categoría pendiente (con la pausa de transición) o, si ya no hay,
 * pasa la posada a ceremonia. Debe llamarse dentro de una transacción. Devuelve la categoría abierta o null.
 */
function abrirSiguiente(ctx, posadaId, ahora) {
  const { db } = ctx;
  const t = tiempos(ctx);
  const siguiente = db
    .prepare("SELECT * FROM categorias WHERE posada_id = ? AND estado = 'pendiente' ORDER BY orden, id LIMIT 1")
    .get(posadaId);
  if (!siguiente) {
    // Se acabaron las categorías: la ceremonia se calcula y se congela en la misma transacción.
    db.prepare("UPDATE posadas SET estado = 'ceremonia', actualizado_en = ? WHERE id = ?").run(ahora, posadaId);
    congelarCeremonia(db, posadaId);
    return null;
  }
  const abierta = ahora + t.transicionMs;
  const cierra = abierta + siguiente.timer_segundos * t.segundoMs;
  db.prepare("UPDATE categorias SET estado = 'votando', abierta_en = ?, cierra_en = ? WHERE id = ?").run(abierta, cierra, siguiente.id);
  return { ...siguiente, estado: 'votando', abierta_en: abierta, cierra_en: cierra };
}

/** Después de abrir/cerrar: timers, eventos y difusión. */
function despuesDeAvanzar(ctx, posadaId, anterior, siguiente) {
  if (anterior) ctx.timers.cancelar(claveTimer(anterior.id));
  if (siguiente) programarCierre(ctx, posadaId, siguiente);
  ctx.eventos.emit('categoria:transicion', posadaId, { anterior, siguiente });
  if (!siguiente) ctx.eventos.emit('votacion:terminada', posadaId);
  ctx.eventos.emit('posada:cambio', posadaId);
}

// ---------- Acciones del admin ----------

/** registro (o borrador) → votacion: cierra el registro y abre la primera categoría. */
export function iniciarVotacion(ctx, p) {
  const { db } = ctx;
  if (p.estado !== 'registro' && p.estado !== 'borrador') {
    throw conflicto('La votación ya empezó', 'TRANSICION_INVALIDA');
  }
  const invitados = db.prepare('SELECT COUNT(*) n FROM invitados WHERE posada_id = ?').get(p.id).n;
  if (invitados < MINIMO_INVITADOS) {
    throw conflicto(`Se necesitan al menos ${MINIMO_INVITADOS} invitados para votar (hay ${invitados})`, 'FALTAN_INVITADOS');
  }
  const categorias = db.prepare('SELECT COUNT(*) n FROM categorias WHERE posada_id = ?').get(p.id).n;
  if (categorias < 1) throw conflicto('Agrega al menos una categoría antes de votar', 'FALTAN_CATEGORIAS');

  const ahora = Date.now();
  const siguiente = db.transaction(() => {
    db.prepare("UPDATE posadas SET estado = 'votacion', actualizado_en = ? WHERE id = ?").run(ahora, p.id);
    return abrirSiguiente(ctx, p.id, ahora);
  })();
  despuesDeAvanzar(ctx, p.id, null, siguiente);
  return obtenerPosada(db, p.id);
}

/**
 * Cierra la categoría si sigue votando (idempotente) y abre la siguiente.
 * Devuelve true si la cerró esta llamada.
 */
export function cerrarCategoria(ctx, posadaId, categoriaId, motivo) {
  const { db } = ctx;
  const ahora = Date.now();
  const resultado = db.transaction(() => {
    const cambio = db
      .prepare("UPDATE categorias SET estado = 'cerrada', cerrada_en = ?, cierre_motivo = ? WHERE id = ? AND posada_id = ? AND estado = 'votando'")
      .run(ahora, motivo, categoriaId, posadaId);
    if (cambio.changes === 0) return null;
    const anterior = db.prepare('SELECT * FROM categorias WHERE id = ?').get(categoriaId);
    return { anterior, siguiente: abrirSiguiente(ctx, posadaId, ahora) };
  })();
  if (!resultado) return false;
  despuesDeAvanzar(ctx, posadaId, resultado.anterior, resultado.siguiente);
  return true;
}

function exigirVotando(ctx, p) {
  if (p.estado !== 'votacion') throw conflicto('No hay una votación en curso', 'SIN_VOTACION');
  const c = categoriaVotando(ctx.db, p.id);
  if (!c) throw conflicto('No hay una categoría abierta', 'SIN_VOTACION');
  return c;
}

export function forzarCierre(ctx, p) {
  const c = exigirVotando(ctx, p);
  cerrarCategoria(ctx, p.id, c.id, 'forzado');
  return obtenerPosada(ctx.db, p.id);
}

/** La categoría actual no cuenta (sus votos se descartan) y se pasa a la siguiente. */
export function omitirCategoria(ctx, p) {
  const { db } = ctx;
  const c = exigirVotando(ctx, p);
  const ahora = Date.now();
  const resultado = db.transaction(() => {
    const cambio = db
      .prepare("UPDATE categorias SET estado = 'omitida', cerrada_en = ? WHERE id = ? AND estado = 'votando'")
      .run(ahora, c.id);
    if (cambio.changes === 0) return null;
    db.prepare('DELETE FROM votos WHERE categoria_id = ?').run(c.id);
    return { anterior: { ...c, estado: 'omitida', cerrada_en: ahora }, siguiente: abrirSiguiente(ctx, p.id, ahora) };
  })();
  if (resultado) despuesDeAvanzar(ctx, p.id, resultado.anterior, resultado.siguiente);
  return obtenerPosada(db, p.id);
}

/** "+30 s": mueve cierra_en y reprograma el timer. */
export function agregarTiempo(ctx, p) {
  const { db } = ctx;
  const c = exigirVotando(ctx, p);
  const t = tiempos(ctx);
  const ahora = Date.now();
  const tope = Math.max(ahora, c.abierta_en) + MAXIMO_RESTANTE_SEGUNDOS * t.segundoMs;
  const nuevo = Math.max(c.cierra_en, ahora) + EXTRA_SEGUNDOS * t.segundoMs;
  if (nuevo > tope) throw conflicto('Ya tiene tiempo de sobra ⏳ (máximo 10 minutos)', 'TIEMPO_MAXIMO');
  db.prepare("UPDATE categorias SET cierra_en = ? WHERE id = ? AND estado = 'votando'").run(nuevo, c.id);
  programarCierre(ctx, p.id, { ...c, cierra_en: nuevo });
  ctx.eventos.emit('posada:cambio', p.id);
  return obtenerPosada(db, p.id);
}

// ---------- Votos ----------

/**
 * Registra el voto de un invitado. Reglas (§4.5): posada en votación, categoría abierta (ya pasó la
 * transición y no se acabó el tiempo), nominado de la misma posada, sin autovoto si está desactivado,
 * un voto por categoría. Después evalúa el quórum.
 */
export function votar(ctx, { posadaId, votanteId }, { categoriaId, nominadoId }) {
  const { db } = ctx;
  const p = obtenerPosada(db, posadaId);
  if (!p || p.estado !== 'votacion') throw conflicto('La votación no está abierta', 'SIN_VOTACION');
  const c = categoriaVotando(db, p.id);
  if (!c || c.id !== categoriaId) throw conflicto('Esa categoría ya no está abierta', 'CATEGORIA_NO_ACTIVA');
  const ahora = Date.now();
  if (ahora < c.abierta_en) throw conflicto('La categoría todavía no abre, espera tantito ⏳', 'AUN_NO_ABRE');
  if (ahora > c.cierra_en) throw conflicto('Se acabó el tiempo de esta categoría ⏰', 'TIEMPO_AGOTADO');
  const votante = db.prepare('SELECT id FROM invitados WHERE id = ? AND posada_id = ?').get(votanteId, p.id);
  if (!votante) throw noEncontrado('No encontramos tu registro');
  const nominado = db.prepare('SELECT id FROM invitados WHERE id = ? AND posada_id = ?').get(nominadoId, p.id);
  if (!nominado) throw invalido('Esa persona no está en la posada', 'NOMINADO_INVALIDO');
  if (!p.permitir_autovoto && nominadoId === votanteId) {
    throw invalido('En esta posada no se vale votar por uno mismo 😉', 'AUTOVOTO');
  }

  try {
    db.transaction(() => {
      db.prepare('INSERT INTO votos (posada_id, categoria_id, votante_id, nominado_id, creado_en) VALUES (?, ?, ?, ?, ?)').run(
        p.id,
        c.id,
        votanteId,
        nominadoId,
        ahora,
      );
      // Quien vota está presente: si estaba marcado como ausente, vuelve al quórum.
      db.prepare('UPDATE invitados SET ausente = 0 WHERE id = ? AND ausente = 1').run(votanteId);
    })();
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') throw conflicto('Ya votaste en esta categoría 🌟', 'YA_VOTASTE');
    throw e;
  }

  ctx.eventos.emit('voto:registrado', p.id, c.id, votanteId);
  if (!evaluarQuorum(ctx, p.id)) ctx.eventos.emit('posada:cambio', p.id);
}

/** Si ya votaron todos los presentes, cierra la categoría ('todos'). Devuelve true si cerró. */
export function evaluarQuorum(ctx, posadaId) {
  const c = categoriaVotando(ctx.db, posadaId);
  if (!c) return false;
  if (faltanPorVotar(ctx.db, posadaId, c.id) > 0) return false;
  // Si todos están ausentes (nadie presente) no se cierra solo: lo decide el tiempo o el admin.
  const presentes = ctx.db.prepare('SELECT COUNT(*) n FROM invitados WHERE posada_id = ? AND ausente = 0').get(posadaId).n;
  if (presentes === 0) return false;
  return cerrarCategoria(ctx, posadaId, c.id, 'todos');
}

// ---------- Arranque ----------

/** Al arrancar: cierra las categorías vencidas y reprograma las que siguen abiertas. */
export function recuperarTimers(ctx) {
  const abiertas = ctx.db
    .prepare("SELECT c.* FROM categorias c JOIN posadas p ON p.id = c.posada_id WHERE c.estado = 'votando' AND p.estado = 'votacion'")
    .all();
  for (const c of abiertas) {
    if (c.cierra_en <= Date.now()) cerrarCategoria(ctx, c.posada_id, c.id, 'tiempo');
    else programarCierre(ctx, c.posada_id, c);
  }
  return abiertas.length;
}

/** Conteo por nominado de la categoría abierta (solo para el admin que lo pidió, en lotes). */
export function conteoEnVivo(db, posadaId) {
  const c = categoriaVotando(db, posadaId);
  if (!c) return null;
  const conteo = db
    .prepare('SELECT nominado_id AS nominadoId, COUNT(*) AS votos FROM votos WHERE categoria_id = ? GROUP BY nominado_id ORDER BY votos DESC, nominado_id')
    .all(c.id);
  return { categoriaId: c.id, conteo, total: conteo.reduce((s, x) => s + x.votos, 0), generadoEn: Date.now() };
}

/** Errores de dominio → ack del socket. */
export function errorParaAck(e) {
  if (e instanceof ErrorHttp) return { ok: false, error: e.message, codigo: e.codigo };
  return { ok: false, error: 'Algo salió mal, intenta de nuevo', codigo: 'ERROR' };
}
