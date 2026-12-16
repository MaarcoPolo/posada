import { snapshotBase, snapshotPara } from '../services/snapshot.js';

/** Límite simple por socket: como mucho `max` eventos por ventana de `ms`. */
export function limitador(max, ms) {
  let inicio = 0;
  let cuenta = 0;
  return () => {
    const ahora = Date.now();
    if (ahora - inicio > ms) {
      inicio = ahora;
      cuenta = 0;
    }
    return ++cuenta <= max;
  };
}

export function enviarEstado(ctx, socket) {
  const base = snapshotBase(ctx, socket.data.posadaId);
  if (base) socket.emit('estado', snapshotPara(base, socket.data.rol, socket.data.invitadoId));
}

/** Eventos cliente → servidor comunes a todos los roles. Los de votación se agregan en ctx.handlersExtra. */
export function registrarHandlers(ctx, socket) {
  const puedePedir = limitador(3, 1000);
  socket.on('estado:pedir', () => {
    if (puedePedir()) enviarEstado(ctx, socket);
  });
  for (const registrar of ctx.handlersExtra ?? []) registrar(ctx, socket);
}
