import { borrarFotos, guardarSelfie } from './fotos.js';
import { ErrorHttp, conflicto, noEncontrado } from './errores.js';
import { ANTES_DE_VOTAR } from './posadas.js';
import { sha256, tokenAleatorio } from './tokens.js';

export const REINGRESO_MS = 15 * 60 * 1000;

/** "  María   José " → "María José" */
export const limpiarNombre = (s) => s.trim().replace(/\s+/g, ' ');

/** Para comparar nombres sin mayúsculas ni acentos: "MARÍA  josé" → "maria jose". */
export const normalizarNombre = (s) =>
  limpiarNombre(s)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es-MX');

export function invitadoPublico(i) {
  return { id: i.id, nombre: i.nombre, foto: i.foto_archivo ? `/media/${i.foto_archivo}` : null };
}

/** Para el admin: incluye si está ausente. */
export const invitadoParaAdmin = (i) => ({ ...invitadoPublico(i), ausente: !!i.ausente, creadoEn: i.creado_en });

export const listarInvitados = (db, posadaId) =>
  db.prepare('SELECT * FROM invitados WHERE posada_id = ? ORDER BY creado_en, id').all(posadaId);

export const contarInvitados = (db, posadaId) =>
  db.prepare('SELECT COUNT(*) n FROM invitados WHERE posada_id = ?').get(posadaId).n;

function obtenerInvitado(db, posadaId, id) {
  const i = db.prepare('SELECT * FROM invitados WHERE id = ? AND posada_id = ?').get(id, posadaId);
  if (!i) throw noEncontrado('No encontramos a ese invitado');
  return i;
}

/** El invitado dueño del token, solo si pertenece a esa posada. */
export function invitadoPorToken(db, posadaId, token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  return db.prepare('SELECT * FROM invitados WHERE token_hash = ? AND posada_id = ?').get(sha256(token), posadaId) ?? null;
}

function nombreDisponible(db, posadaId, nombre, exceptoId = 0) {
  const existe = db
    .prepare('SELECT 1 FROM invitados WHERE posada_id = ? AND nombre_normalizado = ? AND id != ?')
    .get(posadaId, normalizarNombre(nombre), exceptoId);
  if (existe) {
    throw conflicto('Ese nombre ya está en la posada, prueba con tu apellido o un apodo 😉', 'NOMBRE_DUPLICADO');
  }
}

function exigirRegistroAbierto(db, p) {
  if (p.estado === 'borrador') throw conflicto('¡Aún no abre la posada! 🎄 Espera a que el anfitrión abra el registro.', 'REGISTRO_CERRADO');
  if (p.estado !== 'registro') throw conflicto('El registro ya cerró: la votación ya empezó 🗳️', 'REGISTRO_CERRADO');
  if (contarInvitados(db, p.id) >= p.max_invitados) {
    throw conflicto('¡Ya no caben más invitados en esta posada! 🏠', 'POSADA_LLENA');
  }
}

/**
 * Registra a un invitado. La foto (opcional) se procesa antes de insertar; si el insert falla,
 * se borra. Devuelve { invitado, token } (el token solo se entrega aquí).
 */
export async function registrarInvitado(ctx, p, { nombre }, foto) {
  const { db, config } = ctx;
  nombre = limpiarNombre(nombre);
  // Validar antes de procesar la foto para no gastar CPU en vano.
  exigirRegistroAbierto(db, p);
  nombreDisponible(db, p.id, nombre);

  const archivo = foto ? await guardarSelfie(config, foto) : null;
  const token = tokenAleatorio(32);
  try {
    const invitado = db.transaction(() => {
      // Se repite la validación: pudo cambiar mientras se procesaba la foto.
      const actual = db.prepare('SELECT * FROM posadas WHERE id = ?').get(p.id);
      exigirRegistroAbierto(db, actual);
      nombreDisponible(db, p.id, nombre);
      const { lastInsertRowid } = db
        .prepare('INSERT INTO invitados (posada_id, nombre, nombre_normalizado, foto_archivo, token_hash) VALUES (?, ?, ?, ?, ?)')
        .run(p.id, nombre, normalizarNombre(nombre), archivo, sha256(token));
      return obtenerInvitado(db, p.id, lastInsertRowid);
    })();
    ctx.eventos.emit('invitado:nuevo', p.id, invitado);
    return { invitado, token };
  } catch (e) {
    borrarFotos(config, [archivo]);
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw conflicto('Ese nombre ya está en la posada, prueba con tu apellido o un apodo 😉', 'NOMBRE_DUPLICADO');
    }
    throw e;
  }
}

/** El invitado cambia su selfie (solo mientras el registro está abierto). */
export async function cambiarFoto(ctx, p, invitado, foto) {
  const { db, config } = ctx;
  if (!ANTES_DE_VOTAR.has(p.estado)) throw conflicto('La foto ya no se puede cambiar: la votación ya empezó', 'VOTACION_INICIADA');
  const archivo = await guardarSelfie(config, foto);
  db.prepare('UPDATE invitados SET foto_archivo = ? WHERE id = ?').run(archivo, invitado.id);
  borrarFotos(config, [invitado.foto_archivo]);
  ctx.eventos.emit('posada:cambio', p.id);
  return obtenerInvitado(db, p.id, invitado.id);
}

// ---------- Acciones del admin ----------

const ANTES_DE_CEREMONIA = new Set(['borrador', 'registro', 'votacion']);

export function actualizarInvitado(ctx, p, id, { nombre, ausente }) {
  const { db } = ctx;
  const i = obtenerInvitado(db, p.id, id);
  if (!ANTES_DE_CEREMONIA.has(p.estado)) throw conflicto('La votación ya terminó: los invitados ya no se pueden editar', 'POSADA_CERRADA');
  if (nombre !== undefined) {
    nombre = limpiarNombre(nombre);
    nombreDisponible(db, p.id, nombre, i.id);
    db.prepare('UPDATE invitados SET nombre = ?, nombre_normalizado = ? WHERE id = ?').run(nombre, normalizarNombre(nombre), i.id);
  }
  if (ausente !== undefined) {
    db.prepare('UPDATE invitados SET ausente = ? WHERE id = ?').run(Number(ausente), i.id);
    // La votación reevalúa el quórum (marcar ausente al último que faltaba cierra la categoría).
    ctx.eventos.emit('invitado:ausente', p.id, i.id, ausente);
  }
  ctx.eventos.emit('posada:cambio', p.id);
  return obtenerInvitado(db, p.id, i.id);
}

export function borrarInvitado(ctx, p, id) {
  const { db, config } = ctx;
  const i = obtenerInvitado(db, p.id, id);
  if (!ANTES_DE_VOTAR.has(p.estado)) throw conflicto('Ya no se pueden borrar invitados: la votación ya empezó', 'VOTACION_INICIADA');
  db.prepare('DELETE FROM invitados WHERE id = ?').run(i.id);
  borrarFotos(config, [i.foto_archivo]);
  ctx.eventos.emit('invitado:borrado', p.id, i.id);
  ctx.eventos.emit('posada:cambio', p.id);
}

/** El admin quita una selfie inapropiada (en cualquier momento antes de finalizar). */
export function borrarFotoInvitado(ctx, p, id) {
  const { db, config } = ctx;
  const i = obtenerInvitado(db, p.id, id);
  if (p.estado === 'finalizada') throw conflicto('La posada ya terminó', 'POSADA_FINALIZADA');
  db.prepare('UPDATE invitados SET foto_archivo = NULL WHERE id = ?').run(i.id);
  borrarFotos(config, [i.foto_archivo]);
  ctx.eventos.emit('posada:cambio', p.id);
  return obtenerInvitado(db, p.id, i.id);
}

// ---------- Reingreso (invitado que perdió su sesión) ----------

export function generarReingreso(ctx, p, id) {
  const { db, config } = ctx;
  const i = obtenerInvitado(db, p.id, id);
  if (p.estado === 'finalizada') throw conflicto('La posada ya terminó', 'POSADA_FINALIZADA');
  const codigo = tokenAleatorio(18);
  const expira = Date.now() + REINGRESO_MS;
  db.prepare('UPDATE invitados SET reingreso_hash = ?, reingreso_expira = ? WHERE id = ?').run(sha256(codigo), expira, i.id);
  // El código va en el fragmento (#) para que nunca llegue a los logs del servidor.
  return { url: `${config.publicUrl}/p/${p.slug}#r=${codigo}`, expiraEn: expira, invitado: invitadoPublico(i) };
}

/** Canjea un código de reingreso por un token nuevo; el anterior deja de servir. Los votos se conservan. */
export function canjearReingreso(ctx, p, codigo) {
  const { db } = ctx;
  if (p.estado === 'finalizada') throw conflicto('La posada ya terminó', 'POSADA_FINALIZADA');
  const i = db
    .prepare('SELECT * FROM invitados WHERE posada_id = ? AND reingreso_hash = ?')
    .get(p.id, sha256(codigo));
  if (!i || i.reingreso_expira < Date.now()) {
    throw new ErrorHttp(400, 'Ese enlace ya no sirve 😕 Pídele al anfitrión uno nuevo.', 'REINGRESO_INVALIDO');
  }
  const token = tokenAleatorio(32);
  db.prepare('UPDATE invitados SET token_hash = ?, reingreso_hash = NULL, reingreso_expira = NULL WHERE id = ?').run(sha256(token), i.id);
  // Los sockets abiertos con el token anterior se desconectan.
  ctx.eventos.emit('invitado:token-rotado', p.id, i.id);
  return { invitado: obtenerInvitado(db, p.id, i.id), token };
}
