import { Router } from 'express';
import { cargarPosada } from '../middleware/propiedad.js';
import { validar } from '../middleware/validate.js';
import * as s from '../schemas/invitados.js';
import { paramsPosada } from '../schemas/posadas.js';
import * as inv from '../services/invitados.js';

/** Montado en /api/posadas/:id/invitados (sesión de admin ya verificada). */
export function rutasInvitados(ctx) {
  const r = Router({ mergeParams: true });
  const conPosada = (esquemas = {}) => [validar({ params: paramsPosada, ...esquemas }), cargarPosada(ctx)];
  const conInvitado = (esquemas = {}) => conPosada({ params: s.paramsInvitado, ...esquemas });

  r.get('/', conPosada(), (req, res) => {
    res.json({ invitados: inv.listarInvitados(ctx.db, req.posada.id).map(inv.invitadoParaAdmin) });
  });

  r.patch('/:invId', conInvitado({ body: s.actualizarInvitado }), (req, res) => {
    const i = inv.actualizarInvitado(ctx, req.posada, req.datos.params.invId, req.datos.body);
    res.json({ invitado: inv.invitadoParaAdmin(i) });
  });

  r.delete('/:invId', conInvitado(), (req, res) => {
    inv.borrarInvitado(ctx, req.posada, req.datos.params.invId);
    res.status(204).end();
  });

  r.delete('/:invId/foto', conInvitado(), (req, res) => {
    const i = inv.borrarFotoInvitado(ctx, req.posada, req.datos.params.invId);
    res.json({ invitado: inv.invitadoParaAdmin(i) });
  });

  r.post('/:invId/reingreso', conInvitado(), (req, res) => {
    res.json(inv.generarReingreso(ctx, req.posada, req.datos.params.invId));
  });

  return r;
}
