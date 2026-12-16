import { obtenerPosadaDeAdmin } from '../services/posadas.js';

/**
 * Carga en req.posada la posada :id si pertenece al admin de la sesión (404 si no).
 * Debe ir después de requiereSesion y de validar({ params }).
 */
export const cargarPosada = (ctx) => (req, res, next) => {
  req.posada = obtenerPosadaDeAdmin(ctx.db, req.usuario.id, req.datos.params.id);
  next();
};
