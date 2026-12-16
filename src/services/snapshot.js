// Snapshots de estado por rol. Son completos e idempotentes: el cliente reemplaza todo lo que tiene.
// Regla de privacidad: ningún snapshot de invitado ni de TV lleva conteos de votos ni quién votó por quién
// antes de la ceremonia. El admin solo recibe conteos aparte (sala de conteo, en lotes).
import { categoriaPublica, listarCategorias } from './categorias.js';
import { estadoCeremonia, resumenFinal } from './ceremonia.js';
import { listarInvitados } from './invitados.js';
import { obtenerPosada, posadaPublica } from './posadas.js';

// Crece siempre, también después de reiniciar el servidor.
let version = Date.now();
export const siguienteVersion = () => ++version;

function invitadoEnSnapshot(i) {
  return { id: i.id, nombre: i.nombre, foto: i.foto_archivo ? `/media/${i.foto_archivo}` : null, ausente: !!i.ausente };
}

/** Estado de la categoría que se está votando (sin conteos por nominado). */
function estadoVotacion(db, p, categorias) {
  const actual = categorias.find((c) => c.estado === 'votando');
  if (p.estado !== 'votacion' || !actual) return null;
  const activas = categorias.filter((c) => c.estado !== 'omitida');
  // Ordenados por id (no por hora) para no dar pistas de quién votó cuándo.
  const votaron = db
    .prepare('SELECT votante_id FROM votos WHERE categoria_id = ? ORDER BY votante_id')
    .all(actual.id)
    .map((v) => v.votante_id);
  const quorum = db.prepare('SELECT COUNT(*) n FROM invitados WHERE posada_id = ? AND ausente = 0').get(p.id).n;
  return {
    categoria: categoriaPublica(actual),
    numero: activas.findIndex((c) => c.id === actual.id) + 1,
    total: activas.length,
    votaron,
    quorum,
  };
}

/** Partes comunes a todos los roles (se calcula una vez por difusión). */
export function snapshotBase(ctx, posadaId) {
  const { db } = ctx;
  const p = obtenerPosada(db, posadaId);
  if (!p) return null;
  const categorias = listarCategorias(db, p.id);
  const invitados = listarInvitados(db, p.id).map(invitadoEnSnapshot);
  const fotos = new Map(invitados.map((i) => [i.id, i.foto]));
  return {
    posadaId: p.id,
    posada: posadaPublica(ctx, p),
    estado: p.estado,
    invitados,
    categorias: categorias.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      emoji: c.emoji,
      descripcion: c.descripcion,
      orden: c.orden,
      estado: c.estado,
      timerSegundos: c.timer_segundos,
      cierreMotivo: c.cierre_motivo,
    })),
    votacion: estadoVotacion(db, p, categorias),
    ceremonia: estadoCeremonia(ctx, p, fotos),
    final: p.estado === 'finalizada' ? resumenFinal(p, fotos) : null,
  };
}

/** Snapshot final para un rol. invitadoId solo para rol invitado. */
export function snapshotPara(base, rol, invitadoId) {
  const snap = { ...base, rol, version: siguienteVersion(), serverNow: Date.now() };
  if (rol === 'invitado') {
    const yo = base.invitados.find((i) => i.id === invitadoId) ?? null;
    snap.yo = yo;
    snap.yaVoto = !!base.votacion?.votaron.includes(invitadoId);
  }
  return snap;
}
