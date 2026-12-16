import { Router } from 'express';
import { validar } from '../middleware/validate.js';
import { obtenerWhatsappContacto } from '../services/configuracion.js';

export function rutasPublico(ctx) {
  const r = Router();

  r.get('/contacto', validar(), (req, res) => {
    res.json({ whatsapp: obtenerWhatsappContacto(ctx.db) });
  });

  return r;
}
