import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';

const DURACION_SESION_S = 12 * 60 * 60;
export const DURACION_SESION_MS = DURACION_SESION_S * 1000;

export function firmarSesion(secreto, usuario) {
  return jwt.sign({ sub: String(usuario.id), rol: usuario.rol, sv: usuario.sesion_version }, secreto, {
    algorithm: 'HS256',
    expiresIn: DURACION_SESION_S,
  });
}

/** Devuelve el payload o null si el token no es válido o expiró. */
export function verificarSesion(secreto, token) {
  try {
    return jwt.verify(token, secreto, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

/** Token aleatorio para invitados (y códigos de un solo uso). Se guarda solo su sha256. */
export const tokenAleatorio = (bytes = 32) => randomBytes(bytes).toString('base64url');

export const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');

/** Comparación en tiempo constante de dos cadenas de cualquier longitud. */
export function igualesSeguro(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

// Alfabeto sin caracteres ambiguos (sin 0/O, 1/l/I) para slugs y llaves que alguien podría teclear.
const ALFABETO = 'abcdefghijkmnpqrstuvwxyz23456789';
export function cadenaAleatoria(longitud, alfabeto = ALFABETO) {
  let s = '';
  for (let i = 0; i < longitud; i++) s += alfabeto[randomInt(alfabeto.length)];
  return s;
}

/** Código de 4 dígitos para abrir la TV con el control remoto. Es único entre todas las posadas. */
export function codigoTvUnico(db) {
  for (;;) {
    const codigo = cadenaAleatoria(4, '0123456789');
    if (!db.prepare('SELECT 1 FROM posadas WHERE tv_codigo = ?').get(codigo)) return codigo;
  }
}
