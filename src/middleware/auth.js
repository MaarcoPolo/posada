import { parseCookie } from 'cookie';
import { ErrorHttp } from '../services/errores.js';
import { DURACION_SESION_MS, verificarSesion } from '../services/tokens.js';
import { obtenerUsuario } from '../services/usuarios.js';

export const COOKIE_SESION = 'posada_sesion';

export const opcionesCookie = (config) => ({
  httpOnly: true,
  secure: config.produccion,
  sameSite: 'lax',
  path: '/',
});

export function ponerCookieSesion(res, config, token) {
  res.cookie(COOKIE_SESION, token, { ...opcionesCookie(config), maxAge: DURACION_SESION_MS });
}

export function quitarCookieSesion(res, config) {
  res.clearCookie(COOKIE_SESION, opcionesCookie(config));
}

/**
 * Lee la cookie de sesión y devuelve el usuario si el JWT es válido, la cuenta está activa
 * y la versión de sesión coincide (restablecer o desactivar invalida las sesiones abiertas).
 * Se usa en REST y en el handshake de Socket.io.
 */
export function usuarioDesdeCookie(db, config, cabeceraCookie) {
  const token = cabeceraCookie ? parseCookie(cabeceraCookie)[COOKIE_SESION] : undefined;
  if (!token) return null;
  const payload = verificarSesion(config.jwtSecret, token);
  if (!payload) return null;
  const u = obtenerUsuario(db, Number(payload.sub));
  if (!u || !u.activo || u.rol !== payload.rol || u.sesion_version !== payload.sv) return null;
  return u;
}

/**
 * Exige sesión con alguno de los roles dados. Mientras el usuario tenga una contraseña temporal,
 * solo se permiten las rutas marcadas con permitirPasswordTemporal.
 */
export function requiereSesion(ctx, { roles = ['owner', 'admin'], permitirPasswordTemporal = false } = {}) {
  return (req, res, next) => {
    const u = usuarioDesdeCookie(ctx.db, ctx.config, req.headers.cookie);
    if (!u) {
      if (req.headers.cookie?.includes(COOKIE_SESION)) quitarCookieSesion(res, ctx.config);
      throw new ErrorHttp(401, 'Tu sesión terminó, vuelve a entrar', 'SIN_SESION');
    }
    if (!roles.includes(u.rol)) throw new ErrorHttp(403, 'No tienes permiso para hacer eso', 'PROHIBIDO');
    if (u.debe_cambiar_password && !permitirPasswordTemporal) {
      throw new ErrorHttp(403, 'Primero cambia tu contraseña temporal', 'DEBE_CAMBIAR_PASSWORD');
    }
    req.usuario = u;
    next();
  };
}

/**
 * Defensa extra contra CSRF (además de SameSite=Lax): si una petición que modifica algo trae
 * cabecera Origin, debe ser del mismo host.
 */
export function mismoOrigen(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origen = req.headers.origin;
  if (origen) {
    let host;
    try {
      host = new URL(origen).host;
    } catch {
      host = null;
    }
    if (host !== req.headers.host) throw new ErrorHttp(403, 'Origen no permitido', 'ORIGEN');
  }
  next();
}
