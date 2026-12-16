import { z } from 'zod';
import { usuarioDesdeCookie } from '../middleware/auth.js';
import { invitadoPorToken } from '../services/invitados.js';
import { obtenerPosadaPorSlug } from '../services/posadas.js';
import { igualesSeguro } from '../services/tokens.js';

const slug = z.string().regex(/^[a-z0-9]{10}$/);

const handshake = z.discriminatedUnion('rol', [
  z.strictObject({ rol: z.literal('admin'), posadaId: z.number().int().positive() }),
  z.strictObject({ rol: z.literal('invitado'), slug, token: z.string().min(20).max(100) }),
  z.strictObject({ rol: z.literal('tv'), slug, key: z.string().min(10).max(100) }),
]);

export const sala = (posadaId, tipo) => `posada:${posadaId}:${tipo}`;
export const salaInvitado = (invitadoId) => `invitado:${invitadoId}`;

const rechazo = () => Object.assign(new Error('NO_AUTORIZADO'), { data: { codigo: 'NO_AUTORIZADO' } });

/**
 * Middleware de Socket.io: valida el handshake de cada rol y deja en socket.data
 * { rol, posadaId, invitadoId?, usuarioId? }. Rechaza la conexión si algo no cuadra.
 */
export function autenticarSocket(ctx) {
  return (socket, next) => {
    const r = handshake.safeParse(socket.handshake.auth ?? {});
    if (!r.success) return next(rechazo());
    const auth = r.data;

    if (auth.rol === 'admin') {
      const u = usuarioDesdeCookie(ctx.db, ctx.config, socket.handshake.headers.cookie);
      if (!u || u.rol !== 'admin' || u.debe_cambiar_password) return next(rechazo());
      const p = ctx.db.prepare('SELECT id FROM posadas WHERE id = ? AND admin_id = ?').get(auth.posadaId, u.id);
      if (!p) return next(rechazo());
      socket.data = { rol: 'admin', posadaId: p.id, usuarioId: u.id };
      return next();
    }

    const p = obtenerPosadaPorSlug(ctx.db, auth.slug);
    if (!p) return next(rechazo());

    if (auth.rol === 'invitado') {
      const i = invitadoPorToken(ctx.db, p.id, auth.token);
      if (!i) return next(rechazo());
      socket.data = { rol: 'invitado', posadaId: p.id, invitadoId: i.id };
      return next();
    }

    if (!igualesSeguro(auth.key, p.tv_key)) return next(rechazo());
    socket.data = { rol: 'tv', posadaId: p.id };
    next();
  };
}
