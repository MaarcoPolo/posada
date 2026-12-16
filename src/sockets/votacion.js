// Eventos de votación y ceremonia por socket: "votar" (invitado, con ack), conteo en vivo en lotes (admin)
// y avisos a la TV (progreso, transiciones y pasos de la ceremonia).
import { z } from 'zod';
import { estadoCeremonia } from '../services/ceremonia.js';
import { obtenerPosada } from '../services/posadas.js';
import { conteoEnVivo, errorParaAck, votar } from '../services/votacion.js';
import { sala } from './auth.js';
import { limitador } from './handlers.js';

export const LOTE_CONTEO_MS = 10_000;

const esquemaVoto = z.strictObject({
  categoriaId: z.number().int().positive(),
  nominadoId: z.number().int().positive(),
});
const esquemaConteo = z.strictObject({ activo: z.boolean() });

const salaConteo = (posadaId) => sala(posadaId, 'conteo');

function resumenCategoria(c) {
  if (!c) return null;
  return { id: c.id, nombre: c.nombre, emoji: c.emoji, estado: c.estado, cierreMotivo: c.cierre_motivo ?? null };
}

/** Handlers por socket (se agregan a ctx.handlersExtra). */
export function handlersVotacion(ctx, socket) {
  const { rol, posadaId, invitadoId } = socket.data;

  if (rol === 'invitado') {
    const puedeVotar = limitador(5, 1000);
    socket.on('votar', (datos, ack) => {
      if (typeof ack !== 'function') return;
      if (!puedeVotar()) return ack({ ok: false, error: 'Más despacio, por favor 🙏', codigo: 'DEMASIADO_RAPIDO' });
      const r = esquemaVoto.safeParse(datos);
      if (!r.success) return ack({ ok: false, error: 'Voto inválido', codigo: 'DATOS_INVALIDOS' });
      try {
        votar(ctx, { posadaId, votanteId: invitadoId }, r.data);
        ack({ ok: true });
      } catch (e) {
        if (!e.codigo) ctx.logger.error({ err: e }, 'Error al votar');
        ack(errorParaAck(e));
      }
    });
  }

  if (rol === 'admin') {
    const puede = limitador(4, 1000);
    socket.on('conteo:activar', (datos) => {
      const r = esquemaConteo.safeParse(datos);
      if (!r.success || !puede()) return;
      if (r.data.activo) {
        socket.join(salaConteo(posadaId));
        // Solo el último lote ya calculado (no uno nuevo): prender y apagar no da conteos voto por voto.
        const lote = ctx.ultimoLote?.get(posadaId);
        if (lote) socket.emit('conteo:lote', lote);
      } else {
        socket.leave(salaConteo(posadaId));
      }
    });
  }
}

/** Reacciones a eventos de los servicios + el ciclo de lotes del conteo. */
export function iniciarVotacionSockets(ctx) {
  const { io, eventos } = ctx;
  ctx.ultimoLote = new Map();

  eventos.on('voto:registrado', (posadaId, categoriaId, votanteId) => {
    // A la TV y al admin: quién ya votó (nunca por quién).
    const datos = { categoriaId, votanteId };
    io.to(sala(posadaId, 'tv')).emit('voto:progreso', datos);
    io.to(sala(posadaId, 'admin')).emit('voto:progreso', datos);
  });

  eventos.on('categoria:transicion', (posadaId, { anterior, siguiente }) => {
    const datos = { anterior: resumenCategoria(anterior), siguienteId: siguiente?.id ?? null };
    for (const tipo of ['tv', 'admin', 'invitados']) io.to(sala(posadaId, tipo)).emit('categoria:transicion', datos);
  });

  // Ceremonia: el paso nuevo (ya resuelto) a todos; la TV lo anima, el snapshot que sigue solo lo confirma.
  eventos.on('ceremonia:paso', (posadaId, direccion) => {
    const p = obtenerPosada(ctx.db, posadaId);
    if (!p) return;
    const fotos = new Map(
      ctx.db
        .prepare('SELECT id, foto_archivo FROM invitados WHERE posada_id = ?')
        .all(posadaId)
        .map((i) => [i.id, i.foto_archivo ? `/media/${i.foto_archivo}` : null]),
    );
    const datos = { ...estadoCeremonia(ctx, p, fotos), direccion };
    for (const tipo of ['tv', 'admin', 'invitados']) io.to(sala(posadaId, tipo)).emit('ceremonia:paso', datos);
  });

  const intervalo = setInterval(() => {
    for (const [nombre, sockets] of io.of('/').adapter.rooms) {
      const m = /^posada:(\d+):conteo$/.exec(nombre);
      if (!m || sockets.size === 0) continue;
      const posadaId = Number(m[1]);
      try {
        const lote = conteoEnVivo(ctx.db, posadaId);
        ctx.ultimoLote.set(posadaId, lote);
        io.to(nombre).emit('conteo:lote', lote);
      } catch (err) {
        ctx.logger.error({ err, posadaId }, 'Error al calcular el conteo en vivo');
      }
    }
  }, ctx.tiempos?.loteConteoMs ?? LOTE_CONTEO_MS);
  intervalo.unref();
  return () => clearInterval(intervalo);
}
