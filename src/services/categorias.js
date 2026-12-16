import { ANTES_DE_VOTAR } from './posadas.js';
import { conflicto, invalido, noEncontrado } from './errores.js';

export const MAX_CATEGORIAS = 30;

export const SUGERENCIAS = [
  { emoji: '🥃', nombre: 'Quien más disfrutó el ponche' },
  { emoji: '🪅', nombre: 'Quien mejor rompe la piñata' },
  { emoji: '🧶', nombre: 'El suéter navideño más feo' },
  { emoji: '⏰', nombre: 'Quien llegó más tarde' },
  { emoji: '🎉', nombre: 'El alma de la fiesta' },
  { emoji: '💃', nombre: 'Quien más bailó' },
  { emoji: '🎤', nombre: 'La estrella del karaoke' },
  { emoji: '📸', nombre: 'Quien sale mejor en las fotos' },
  { emoji: '😴', nombre: 'Quien se duerme primero' },
  { emoji: '🎁', nombre: 'El mejor regalo del intercambio' },
  { emoji: '🍗', nombre: 'Quien más comió' },
  { emoji: '😂', nombre: 'Quien cuenta los mejores chistes' },
  { emoji: '✨', nombre: 'Quien se arregló más para la posada' },
];

export function categoriaPublica(c) {
  return {
    id: c.id,
    nombre: c.nombre,
    emoji: c.emoji,
    descripcion: c.descripcion,
    orden: c.orden,
    timerSegundos: c.timer_segundos,
    estado: c.estado,
    abiertaEn: c.abierta_en,
    cierraEn: c.cierra_en,
    cerradaEn: c.cerrada_en,
    cierreMotivo: c.cierre_motivo,
  };
}

export const listarCategorias = (db, posadaId) =>
  db.prepare('SELECT * FROM categorias WHERE posada_id = ? ORDER BY orden, id').all(posadaId);

function obtenerCategoria(db, posadaId, id) {
  const c = db.prepare('SELECT * FROM categorias WHERE id = ? AND posada_id = ?').get(id, posadaId);
  if (!c) throw noEncontrado('No encontramos esa categoría');
  return c;
}

function exigirEdicion(p) {
  if (!ANTES_DE_VOTAR.has(p.estado)) {
    throw conflicto('Las categorías ya no se pueden cambiar: la votación ya empezó', 'VOTACION_INICIADA');
  }
}

/** Crea una o varias categorías al final de la lista. */
export function crearCategorias(db, p, nuevas) {
  exigirEdicion(p);
  return db.transaction(() => {
    const { n, maxOrden } = db
      .prepare('SELECT COUNT(*) n, COALESCE(MAX(orden), -1) maxOrden FROM categorias WHERE posada_id = ?')
      .get(p.id);
    if (n + nuevas.length > MAX_CATEGORIAS) {
      throw invalido(`Una posada puede tener máximo ${MAX_CATEGORIAS} categorías (ya tienes ${n})`, 'MAX_CATEGORIAS');
    }
    const insertar = db.prepare(
      'INSERT INTO categorias (posada_id, nombre, emoji, descripcion, orden, timer_segundos) VALUES (?, ?, ?, ?, ?, ?)',
    );
    return nuevas.map((c, i) => {
      const { lastInsertRowid } = insertar.run(
        p.id,
        c.nombre,
        c.emoji,
        c.descripcion ?? null,
        maxOrden + 1 + i,
        c.timerSegundos ?? p.timer_segundos,
      );
      return obtenerCategoria(db, p.id, lastInsertRowid);
    });
  })();
}

/**
 * Antes de la votación se puede cambiar todo. Durante la votación solo el tiempo (1 o 2 min)
 * de categorías que siguen pendientes.
 */
export function actualizarCategoria(db, p, id, cambios) {
  const c = obtenerCategoria(db, p.id, id);
  if (!ANTES_DE_VOTAR.has(p.estado)) {
    const soloTiempo = Object.keys(cambios).every((k) => k === 'timerSegundos');
    if (p.estado !== 'votacion' || !soloTiempo) exigirEdicion(p);
    if (c.estado !== 'pendiente') throw conflicto('Esa categoría ya se votó; su tiempo ya no se puede cambiar', 'CATEGORIA_NO_PENDIENTE');
  }
  const nueva = {
    nombre: cambios.nombre ?? c.nombre,
    emoji: cambios.emoji ?? c.emoji,
    descripcion: cambios.descripcion === undefined ? c.descripcion : cambios.descripcion,
    timer_segundos: cambios.timerSegundos ?? c.timer_segundos,
  };
  db.prepare('UPDATE categorias SET nombre = ?, emoji = ?, descripcion = ?, timer_segundos = ? WHERE id = ?').run(
    nueva.nombre,
    nueva.emoji,
    nueva.descripcion,
    nueva.timer_segundos,
    id,
  );
  return obtenerCategoria(db, p.id, id);
}

export function borrarCategoria(db, p, id) {
  exigirEdicion(p);
  obtenerCategoria(db, p.id, id);
  db.prepare('DELETE FROM categorias WHERE id = ?').run(id);
}

/** Recibe todos los ids de la posada en el nuevo orden. */
export function reordenarCategorias(db, p, ids) {
  exigirEdicion(p);
  const actuales = listarCategorias(db, p.id).map((c) => c.id);
  const iguales = ids.length === actuales.length && new Set(ids).size === ids.length && ids.every((id) => actuales.includes(id));
  if (!iguales) throw invalido('La lista de categorías cambió; recarga e intenta de nuevo', 'ORDEN_INVALIDO');
  const actualizar = db.prepare('UPDATE categorias SET orden = ? WHERE id = ?');
  db.transaction(() => ids.forEach((id, i) => actualizar.run(i, id)))();
  return listarCategorias(db, p.id);
}
