import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { ErrorHttp, conflicto, invalido, noEncontrado } from './errores.js';

// Palabras sin acentos ni ñ para que se puedan teclear en cualquier teclado.
const PALABRAS = [
  'Nieve', 'Ponche', 'Pinata', 'Estrella', 'Posada', 'Villancico', 'Esfera', 'Canela', 'Tamal', 'Bunuelo',
  'Pastora', 'Reno', 'Campana', 'Farol', 'Velita', 'Aguinaldo', 'Colacion', 'Tejocote', 'Guayaba', 'Cascabel',
  'Belen', 'Lucero', 'Abeto', 'Muerdago', 'Regalo', 'Chocolate', 'Rosca', 'Pastorela', 'Nochebuena', 'Turron',
  'Pino', 'Escarcha', 'Trineo', 'Galleta', 'Baston', 'Corona', 'Angel', 'Juguete', 'Calceta', 'Guirnalda',
  'Atole', 'Champurrado', 'Cohete', 'Bengala', 'Luces', 'Manta', 'Mazapan', 'Ponchera',
];

/** Contraseña temporal legible, p. ej. "Nieve-Ponche-4821". */
export function generarPasswordTemporal() {
  const a = PALABRAS[randomInt(PALABRAS.length)];
  let b = PALABRAS[randomInt(PALABRAS.length)];
  while (b === a) b = PALABRAS[randomInt(PALABRAS.length)];
  return `${a}-${b}-${String(randomInt(10000)).padStart(4, '0')}`;
}

/** Representación segura para la API: nunca incluye el hash. */
export function usuarioPublico(u) {
  return {
    id: u.id,
    rol: u.rol,
    usuario: u.usuario,
    nombre: u.nombre,
    telefono: u.telefono,
    activo: !!u.activo,
    debeCambiarPassword: !!u.debe_cambiar_password,
    creadoEn: u.creado_en,
    ultimoAcceso: u.ultimo_acceso,
  };
}

export const obtenerUsuario = (db, id) => db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);

// Hash de relleno para que un usuario inexistente tarde lo mismo que una contraseña equivocada.
let hashRelleno;

/**
 * Verifica credenciales. Devuelve el usuario o lanza 401 con mensaje genérico.
 * Si la contraseña es correcta pero la cuenta está desactivada, responde 403 (solo entonces se revela).
 */
export async function verificarLogin(db, costo, usuario, password) {
  const u = db.prepare('SELECT * FROM usuarios WHERE usuario = ?').get(usuario);
  hashRelleno ??= bcrypt.hashSync('relleno-para-tiempo-constante', costo);
  const ok = await bcrypt.compare(password, u?.password_hash ?? hashRelleno);
  if (!u || !ok) throw new ErrorHttp(401, 'Usuario o contraseña incorrectos', 'CREDENCIALES');
  if (!u.activo) {
    throw new ErrorHttp(403, 'Tu cuenta está desactivada. Contacta al administrador del sistema.', 'CUENTA_DESACTIVADA');
  }
  db.prepare('UPDATE usuarios SET ultimo_acceso = ? WHERE id = ?').run(Date.now(), u.id);
  return u;
}

export async function cambiarPassword(db, costo, id, actual, nueva) {
  const u = obtenerUsuario(db, id);
  if (!u) throw noEncontrado();
  if (!(await bcrypt.compare(actual, u.password_hash))) {
    throw invalido('Tu contraseña actual no es correcta', 'PASSWORD_ACTUAL');
  }
  if (actual === nueva) throw invalido('La nueva contraseña debe ser distinta a la actual', 'PASSWORD_IGUAL');
  const hash = await bcrypt.hash(nueva, costo);
  // Subir sesion_version cierra cualquier otra sesión abierta con la contraseña anterior.
  db.prepare(
    'UPDATE usuarios SET password_hash = ?, debe_cambiar_password = 0, sesion_version = sesion_version + 1 WHERE id = ?',
  ).run(hash, id);
  return obtenerUsuario(db, id);
}

export function listarAdmins(db) {
  return db
    .prepare(
      `SELECT u.*, (SELECT COUNT(*) FROM posadas p WHERE p.admin_id = u.id) AS posadas
       FROM usuarios u WHERE u.rol = 'admin' ORDER BY u.activo DESC, u.nombre COLLATE NOCASE`,
    )
    .all()
    .map((u) => ({ ...usuarioPublico(u), posadas: u.posadas }));
}

function obtenerAdmin(db, id) {
  const u = db.prepare("SELECT * FROM usuarios WHERE id = ? AND rol = 'admin'").get(id);
  if (!u) throw noEncontrado('No encontramos a ese admin');
  return u;
}

export async function crearAdmin(db, costo, { nombre, usuario, telefono }) {
  const passwordTemporal = generarPasswordTemporal();
  const hash = await bcrypt.hash(passwordTemporal, costo);
  try {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO usuarios (rol, usuario, nombre, telefono, password_hash, debe_cambiar_password)
         VALUES ('admin', ?, ?, ?, ?, 1)`,
      )
      .run(usuario, nombre, telefono ?? null, hash);
    return { admin: usuarioPublico(obtenerUsuario(db, lastInsertRowid)), passwordTemporal };
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') throw conflicto('Ese usuario ya existe, elige otro', 'USUARIO_DUPLICADO');
    throw e;
  }
}

export function actualizarAdmin(db, id, cambios) {
  const u = obtenerAdmin(db, id);
  const nombre = cambios.nombre ?? u.nombre;
  const telefono = cambios.telefono === undefined ? u.telefono : cambios.telefono;
  const activo = cambios.activo === undefined ? u.activo : Number(cambios.activo);
  // Al desactivar se invalida la sesión al instante.
  const sv = u.activo && !activo ? u.sesion_version + 1 : u.sesion_version;
  db.prepare('UPDATE usuarios SET nombre = ?, telefono = ?, activo = ?, sesion_version = ? WHERE id = ?').run(
    nombre,
    telefono,
    activo,
    sv,
    id,
  );
  return usuarioPublico(obtenerUsuario(db, id));
}

export async function restablecerPassword(db, costo, id) {
  obtenerAdmin(db, id);
  const passwordTemporal = generarPasswordTemporal();
  const hash = await bcrypt.hash(passwordTemporal, costo);
  db.prepare(
    'UPDATE usuarios SET password_hash = ?, debe_cambiar_password = 1, sesion_version = sesion_version + 1 WHERE id = ?',
  ).run(hash, id);
  return { admin: usuarioPublico(obtenerUsuario(db, id)), passwordTemporal };
}
