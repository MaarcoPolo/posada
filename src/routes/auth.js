import { Router } from 'express';
import { ponerCookieSesion, quitarCookieSesion, requiereSesion } from '../middleware/auth.js';
import { limiteLogin } from '../middleware/rateLimits.js';
import { validar } from '../middleware/validate.js';
import * as s from '../schemas/auth.js';
import { firmarSesion } from '../services/tokens.js';
import { cambiarPassword, usuarioPublico, verificarLogin } from '../services/usuarios.js';

export function rutasAuth(ctx) {
  const { db, config } = ctx;
  const r = Router();

  r.post('/login', limiteLogin(), validar({ body: s.login }), async (req, res) => {
    const { usuario, password } = req.datos.body;
    const u = await verificarLogin(db, config.bcryptCosto, usuario, password);
    ponerCookieSesion(res, config, firmarSesion(config.jwtSecret, u));
    res.json({ usuario: usuarioPublico(u) });
  });

  r.post('/logout', validar(), (req, res) => {
    quitarCookieSesion(res, config);
    res.status(204).end();
  });

  const conSesion = requiereSesion(ctx, { permitirPasswordTemporal: true });

  r.get('/yo', conSesion, validar(), (req, res) => {
    res.json({ usuario: usuarioPublico(req.usuario) });
  });

  r.post('/cambiar-password', conSesion, validar({ body: s.cambiarPassword }), async (req, res) => {
    const { actual, nueva } = req.datos.body;
    const u = await cambiarPassword(db, config.bcryptCosto, req.usuario.id, actual, nueva);
    // Las demás sesiones quedan invalidadas; esta recibe una cookie nueva.
    ponerCookieSesion(res, config, firmarSesion(config.jwtSecret, u));
    res.json({ usuario: usuarioPublico(u) });
  });

  return r;
}
