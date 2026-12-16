import { Router } from 'express';
import { requiereSesion } from '../middleware/auth.js';
import { validar } from '../middleware/validate.js';

// Fase 1: solo el listado de las posadas propias. El CRUD completo llega en la Fase 2.
export function rutasPosadas(ctx) {
  const r = Router();
  r.use(requiereSesion(ctx, { roles: ['admin'] }));

  r.get('/', validar(), (req, res) => {
    const posadas = ctx.db
      .prepare('SELECT id, nombre, estado, creado_en AS creadoEn FROM posadas WHERE admin_id = ? ORDER BY creado_en DESC')
      .all(req.usuario.id);
    res.json({ posadas });
  });

  return r;
}
