// Conexión en tiempo real con reconexión robusta y corrección del desfase de reloj.
import { io } from '/socket.io/socket.io.esm.min.js';

/**
 * Conecta a la posada. Al (re)conectar el servidor manda el snapshot completo; además se pide
 * explícitamente con "estado:pedir". Solo se aplican snapshots con versión mayor a la última.
 */
export function conectarPosada({ auth, alEstado, eventos = {}, alRechazo, alConexion }) {
  const socket = io({
    auth,
    transports: ['websocket', 'polling'],
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });
  let ultimaVersion = 0;
  let desfase = 0;

  socket.on('connect', () => {
    alConexion?.(true);
    socket.emit('estado:pedir');
  });
  socket.on('disconnect', (motivo) => {
    alConexion?.(false);
    // Si el servidor nos sacó (llave nueva, token rotado…), se reintenta una vez: el handshake dirá si seguimos dentro.
    if (motivo === 'io server disconnect') setTimeout(() => socket.connect(), 800);
  });
  socket.on('connect_error', (e) => {
    if (e.message === 'NO_AUTORIZADO') {
      socket.disconnect();
      alRechazo?.();
    } else {
      alConexion?.(false);
    }
  });
  socket.on('estado', (snap) => {
    if (snap.version <= ultimaVersion) return;
    ultimaVersion = snap.version;
    desfase = snap.serverNow - Date.now();
    alEstado(snap);
  });
  for (const [evento, fn] of Object.entries(eventos)) socket.on(evento, fn);

  return {
    socket,
    /** Hora del servidor estimada (para temporizadores). */
    ahora: () => Date.now() + desfase,
    cerrar: () => socket.close(),
  };
}

/** Emite con acuse y tiempo límite. Resuelve con la respuesta del servidor. */
export function emitirConAck(socket, evento, datos, ms = 8000) {
  return new Promise((resolve) => {
    socket.timeout(ms).emit(evento, datos, (err, respuesta) => {
      if (err) resolve({ ok: false, error: 'No hubo respuesta del servidor. Revisa tu conexión e intenta de nuevo.' });
      else resolve(respuesta);
    });
  });
}
