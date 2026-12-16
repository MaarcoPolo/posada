import { Server } from 'socket.io';
import { invitadoPublico } from '../services/invitados.js';
import { obtenerPosada } from '../services/posadas.js';
import { snapshotBase, snapshotPara } from '../services/snapshot.js';
import { autenticarSocket, sala, salaInvitado } from './auth.js';
import { enviarEstado, registrarHandlers } from './handlers.js';
import { handlersVotacion, iniciarVotacionSockets } from './votacion.js';

/** Solo se aceptan conexiones del mismo origen (si el navegador manda Origin). */
function origenValido(req) {
  const origen = req.headers.origin;
  if (!origen) return true;
  try {
    return new URL(origen).host === req.headers.host;
  } catch {
    return false;
  }
}

/**
 * Difunde un snapshot nuevo a TV, admin e invitados de una posada.
 * Los invitados reciben cada uno el suyo (incluye yaVoto).
 */
export async function difundirEstado(ctx, posadaId) {
  const { io } = ctx;
  const base = snapshotBase(ctx, posadaId);
  if (!base) return;
  io.to(sala(posadaId, 'tv')).emit('estado', snapshotPara(base, 'tv'));
  io.to(sala(posadaId, 'admin')).emit('estado', snapshotPara(base, 'admin'));
  const sockets = await io.in(sala(posadaId, 'invitados')).fetchSockets();
  for (const s of sockets) s.emit('estado', snapshotPara(base, 'invitado', s.data.invitadoId));
}

export function iniciarSockets(ctx, servidorHttp) {
  const io = new Server(servidorHttp, {
    serveClient: true,
    maxHttpBufferSize: 10_000,
    allowRequest: (req, cb) => cb(null, origenValido(req)),
    pingInterval: 20_000,
    pingTimeout: 20_000,
  });
  ctx.io = io;
  ctx.handlersExtra = [...(ctx.handlersExtra ?? []), handlersVotacion];

  io.use(autenticarSocket(ctx));
  io.on('connection', (socket) => {
    const { rol, posadaId, invitadoId } = socket.data;
    socket.join(sala(posadaId, rol === 'invitado' ? 'invitados' : rol));
    if (invitadoId) socket.join(salaInvitado(invitadoId));
    registrarHandlers(ctx, socket);
    enviarEstado(ctx, socket);
  });

  // Varios cambios seguidos se agrupan: como mucho una difusión por posada cada INTERVALO_MS
  // (cuando 60 invitados votan a la vez no se mandan 60 × 60 snapshots).
  const INTERVALO_MS = ctx.tiempos?.difusionMs ?? 200;
  const pendientes = new Set();
  const ultima = new Map();
  const programar = (posadaId) => {
    if (pendientes.has(posadaId)) return;
    pendientes.add(posadaId);
    const espera = Math.max(0, (ultima.get(posadaId) ?? 0) + INTERVALO_MS - Date.now());
    const enviar = () => {
      pendientes.delete(posadaId);
      ultima.set(posadaId, Date.now());
      difundirEstado(ctx, posadaId).catch((err) => ctx.logger.error({ err, posadaId }, 'Error al difundir estado'));
    };
    if (espera === 0) setImmediate(enviar);
    else setTimeout(enviar, espera).unref();
  };
  ctx.difundir = programar;
  ctx.detenerConteo = iniciarVotacionSockets(ctx);

  const ev = ctx.eventos;
  ev.on('posada:cambio', programar);

  ev.on('invitado:nuevo', (posadaId, invitado) => {
    const datos = invitadoPublico(invitado);
    io.to(sala(posadaId, 'tv')).emit('invitado:nuevo', datos);
    io.to(sala(posadaId, 'admin')).emit('invitado:nuevo', datos);
    programar(posadaId);
  });

  ev.on('invitado:borrado', (posadaId, invitadoId) => {
    io.to(salaInvitado(invitadoId)).emit('invitado:eliminado');
    io.in(salaInvitado(invitadoId)).disconnectSockets(true);
  });

  ev.on('invitado:token-rotado', (posadaId, invitadoId) => {
    io.in(salaInvitado(invitadoId)).disconnectSockets(true);
  });

  ev.on('posada:tv-regenerada', (posadaId) => {
    io.to(sala(posadaId, 'tv')).emit('tv:llave-cambiada');
    io.in(sala(posadaId, 'tv')).disconnectSockets(true);
  });

  ev.on('posada:codigo-regenerado', (posadaId) => {
    const p = obtenerPosada(ctx.db, posadaId);
    if (!p) return;
    io.to(sala(posadaId, 'tv')).emit('posada:redirigir', { slug: p.slug });
    io.to(sala(posadaId, 'invitados')).emit('posada:redirigir', { slug: p.slug });
  });

  ev.on('posada:borrada', (posadaId) => {
    for (const tipo of ['tv', 'admin', 'invitados']) {
      io.to(sala(posadaId, tipo)).emit('posada:borrada');
      io.in(sala(posadaId, tipo)).disconnectSockets(true);
    }
  });

  return io;
}
