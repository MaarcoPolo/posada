import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const responder = (mensaje) => (req, res, next, opciones) =>
  res.status(opciones.statusCode).json({ error: mensaje, codigo: 'DEMASIADOS_INTENTOS' });

/** Login: 5 intentos fallidos cada 15 min por usuario + IP. Se crea por app (cada prueba tiene su propio contador). */
export function limiteLogin() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const usuario = typeof req.body?.usuario === 'string' ? req.body.usuario.trim().toLowerCase().slice(0, 64) : '';
      return `${ipKeyGenerator(req.ip)}|${usuario}`;
    },
    handler: responder('Demasiados intentos 🥶 Espera unos minutos y vuelve a intentar.'),
  });
}

/** Código de la TV: son solo 4 dígitos, así que se permiten 10 errores cada 15 min por IP. */
export function limiteCodigoTv() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: responder('Demasiados códigos equivocados 🥶 Espera unos minutos y vuelve a intentar.'),
  });
}
