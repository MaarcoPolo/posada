// Ceremonia de premiación: al terminar la votación se calcula y CONGELA la secuencia de pasos
// (posadas.ceremonia_pasos). El admin avanza/retrocede o activa el modo automático (timer del servidor).
// Lo congelado son posiciones, nombres y votos; las fotos se resuelven al mostrar, para que quitar una
// selfie inapropiada también se respete en la ceremonia.
import { conflicto, noEncontrado } from './errores.js';
import { obtenerPosada } from './posadas.js';
import { gruposDeRevelacion, rankingCategoria, rankingGeneral } from './ranking.js';

export const AUTO_SEGUNDOS_MIN = 3;
export const AUTO_SEGUNDOS_MAX = 60;

/**
 * Cuánto tarda la TV en revelar cada paso (la coreografía de js/tv/ceremonia.js usa los mismos tiempos).
 * El modo automático espera esto + N segundos antes de avanzar.
 */
export const COREOGRAFIA = {
  inicioGrupoMs: 600,
  entreLugaresMs: 1600,
  redobleMs: 2200,
  redobleCampeonMs: 3800,
};

export function duracionPaso(paso) {
  const c = COREOGRAFIA;
  switch (paso.tipo) {
    case 'grupo':
      return c.inicioGrupoMs + c.entreLugaresMs * new Set(paso.lugares.map((l) => l.posicion)).size;
    case 'podio':
      return paso.posicion === 1 ? c.redobleCampeonMs + 4000 : c.redobleMs + 1500;
    case 'intro':
      return paso.ambito === 'general' ? 4500 : 3500;
    default:
      return 3000;
  }
}

const claveTimer = (posadaId) => `ceremonia:${posadaId}`;

// ---------- Construcción (al pasar a ceremonia) ----------

function categoriaCorta(c) {
  return { id: c.id, nombre: c.nombre, emoji: c.emoji, descripcion: c.descripcion ?? null };
}

/** Calcula rankings y pasos con los datos actuales de la BD. */
export function construirCeremonia(db, posadaId) {
  const nombres = new Map(db.prepare('SELECT id, nombre FROM invitados WHERE posada_id = ?').all(posadaId).map((i) => [i.id, i.nombre]));
  const conNombre = (lugares) => lugares.map((l) => ({ id: l.id, nombre: nombres.get(l.id) ?? '—', votos: l.votos, posicion: l.posicion }));
  const categorias = db.prepare("SELECT * FROM categorias WHERE posada_id = ? AND estado = 'cerrada' ORDER BY orden, id").all(posadaId);
  const conteo = db.prepare('SELECT nominado_id AS id, COUNT(*) AS votos FROM votos WHERE categoria_id = ? GROUP BY nominado_id');

  const pasos = [{ tipo: 'apertura', total: categorias.length }];
  const rankings = [];
  const totales = new Map();
  categorias.forEach((c, i) => {
    const conteos = conteo.all(c.id);
    for (const { id, votos } of conteos) totales.set(id, (totales.get(id) ?? 0) + votos);
    const lugares = conNombre(rankingCategoria(conteos));
    const categoria = categoriaCorta(c);
    rankings.push({ categoria, lugares });
    pasos.push({ tipo: 'intro', ambito: 'categoria', categoria, numero: i + 1, total: categorias.length, sinVotos: lugares.length === 0 });
    pasos.push(...pasosDeRanking(lugares, 'categoria', categoria));
  });

  const general = conNombre(
    rankingGeneral(
      [...totales].map(([id, votos]) => ({ id, votos })),
      rankings.map((r) => r.lugares),
    ),
  );
  if (categorias.length > 0) {
    pasos.push({ tipo: 'intro', ambito: 'general', categoria: null, sinVotos: general.length === 0 });
    pasos.push(...pasosDeRanking(general, 'general', null));
  }
  return { pasos, rankings: { categorias: rankings, general } };
}

/** Grupos de revelación + el podio acumulado (en el 2.º lugar se sigue viendo al 3.º). */
function pasosDeRanking(lugares, ambito, categoria) {
  const podio = [];
  return gruposDeRevelacion(lugares).map((g) => {
    if (g.tipo === 'podio') {
      podio.push(...g.lugares);
      return { ...g, ambito, categoria, podio: [...podio] };
    }
    return { ...g, ambito, categoria };
  });
}

/** Congela la ceremonia (llamar dentro de la transacción que pasa la posada a 'ceremonia'). */
export function congelarCeremonia(db, posadaId) {
  const ceremonia = construirCeremonia(db, posadaId);
  db.prepare('UPDATE posadas SET ceremonia_pasos = ?, ceremonia_paso = 0, ceremonia_auto = 0 WHERE id = ?').run(
    JSON.stringify(ceremonia),
    posadaId,
  );
  return ceremonia;
}

export function leerCeremonia(p) {
  if (!p.ceremonia_pasos) return null;
  try {
    return JSON.parse(p.ceremonia_pasos);
  } catch {
    return null;
  }
}

// ---------- Presentación ----------

/** Agrega la foto actual (o null si se quitó) a cada invitado de un paso. */
function conFotos(paso, fotos) {
  const f = (l) => ({ ...l, foto: fotos.get(l.id) ?? null });
  return {
    ...paso,
    ...(paso.lugares && { lugares: paso.lugares.map(f) }),
    ...(paso.podio && { podio: paso.podio.map(f) }),
  };
}

const ORDINALES = { 1: '1.er', 2: '2.º', 3: '3.er' };

/** Etiqueta sin spoilers del paso (para "Siguiente: …" en el panel del admin). */
export function etiquetaPaso(paso) {
  if (!paso) return null;
  const quien = paso.ambito === 'general' ? '🏆 General' : `${paso.categoria?.emoji ?? ''} ${paso.categoria?.nombre ?? ''}`.trim();
  switch (paso.tipo) {
    case 'apertura':
      return '🎬 Apertura';
    case 'intro':
      return paso.ambito === 'general' ? '🏆 Gran Ranking General' : `${quien} (presentación)`;
    case 'grupo':
      return paso.desde === paso.hasta ? `${quien}: ${paso.desde}.º lugar` : `${quien}: lugares ${paso.desde}→${paso.hasta}`;
    case 'podio':
      return `${quien}: ${ORDINALES[paso.posicion]} lugar`;
    default:
      return '';
  }
}

/**
 * Estado de la ceremonia para el snapshot (lo que ya se ve en la TV; nunca los pasos siguientes).
 * fotos: Map id → url de la foto actual.
 */
export function estadoCeremonia(ctx, p, fotos) {
  if (p.estado !== 'ceremonia') return null;
  const c = leerCeremonia(p);
  if (!c) return null;
  const paso = Math.min(p.ceremonia_paso, c.pasos.length - 1);
  return {
    paso,
    total: c.pasos.length,
    actual: conFotos(c.pasos[paso], fotos),
    siguiente: etiquetaPaso(c.pasos[paso + 1]),
    auto: !!p.ceremonia_auto,
    autoSegundos: p.ceremonia_auto_segundos,
    proximoEn: ctx.ceremoniaProximo?.get(p.id) ?? null,
  };
}

/** Resumen para la escena final: ganadores de cada categoría y campeones generales. */
export function resumenFinal(p, fotos) {
  const c = leerCeremonia(p);
  if (!c) return null;
  const f = (l) => ({ id: l.id, nombre: l.nombre, votos: l.votos, foto: fotos.get(l.id) ?? null });
  return {
    categorias: c.rankings.categorias.map((r) => ({
      categoria: r.categoria,
      ganadores: r.lugares.filter((l) => l.posicion === 1).map(f),
    })),
    campeones: c.rankings.general.filter((l) => l.posicion === 1).map(f),
  };
}

/** "Tus premios": posiciones del invitado en cada categoría donde entró al top y en el general. */
export function misPremios(p, invitadoId) {
  const c = leerCeremonia(p);
  if (!c) return { premios: [], general: null };
  const premios = [];
  for (const r of c.rankings.categorias) {
    const l = r.lugares.find((x) => x.id === invitadoId);
    if (l) premios.push({ categoria: { nombre: r.categoria.nombre, emoji: r.categoria.emoji }, posicion: l.posicion, votos: l.votos });
  }
  const g = c.rankings.general.find((x) => x.id === invitadoId);
  return { premios, general: g ? { posicion: g.posicion, votos: g.votos } : null };
}

// ---------- Controles del admin ----------

function exigirCeremonia(p) {
  if (p.estado !== 'ceremonia') throw conflicto('La ceremonia no está en curso', 'SIN_CEREMONIA');
  const c = leerCeremonia(p);
  if (!c) throw noEncontrado('No encontramos la ceremonia');
  return c;
}

function irAPaso(ctx, p, c, nuevo, direccion) {
  ctx.db.prepare('UPDATE posadas SET ceremonia_paso = ?, actualizado_en = ? WHERE id = ?').run(nuevo, Date.now(), p.id);
  const actualizada = obtenerPosada(ctx.db, p.id);
  if (actualizada.ceremonia_auto) programarAuto(ctx, actualizada);
  ctx.eventos.emit('ceremonia:paso', p.id, direccion);
  ctx.eventos.emit('posada:cambio', p.id);
  return actualizada;
}

export function siguientePaso(ctx, p) {
  const c = exigirCeremonia(p);
  if (p.ceremonia_paso >= c.pasos.length - 1) throw conflicto('Ya es el último paso: ¡solo falta finalizar! 🎄', 'ULTIMO_PASO');
  return irAPaso(ctx, p, c, p.ceremonia_paso + 1, 'adelante');
}

export function pasoAnterior(ctx, p) {
  const c = exigirCeremonia(p);
  if (p.ceremonia_paso <= 0) throw conflicto('Ya estás en el inicio de la ceremonia', 'PRIMER_PASO');
  return irAPaso(ctx, p, c, p.ceremonia_paso - 1, 'atras');
}

/** Modo automático: avanza solo cada (duración del paso + N s). */
export function configurarAuto(ctx, p, { activo, segundos }) {
  exigirCeremonia(p);
  const n = segundos ?? p.ceremonia_auto_segundos;
  ctx.db.prepare('UPDATE posadas SET ceremonia_auto = ?, ceremonia_auto_segundos = ? WHERE id = ?').run(Number(activo), n, p.id);
  const actualizada = obtenerPosada(ctx.db, p.id);
  if (activo) programarAuto(ctx, actualizada);
  else cancelarAuto(ctx, p.id);
  ctx.eventos.emit('posada:cambio', p.id);
  return actualizada;
}

export function finalizar(ctx, p) {
  exigirCeremonia(p);
  ctx.db.prepare("UPDATE posadas SET estado = 'finalizada', ceremonia_auto = 0, actualizado_en = ? WHERE id = ?").run(Date.now(), p.id);
  cancelarAuto(ctx, p.id);
  ctx.eventos.emit('posada:cambio', p.id);
  return obtenerPosada(ctx.db, p.id);
}

// ---------- Timer del modo automático ----------

function cancelarAuto(ctx, posadaId) {
  ctx.timers.cancelar(claveTimer(posadaId));
  ctx.ceremoniaProximo?.delete(posadaId);
}

function programarAuto(ctx, p) {
  const c = leerCeremonia(p);
  if (!c) return;
  const paso = c.pasos[p.ceremonia_paso];
  const espera = (duracionPaso(paso) + p.ceremonia_auto_segundos * 1000) * (ctx.tiempos?.ceremoniaFactor ?? 1);
  const cuando = Date.now() + espera;
  ctx.ceremoniaProximo ??= new Map();
  ctx.ceremoniaProximo.set(p.id, cuando);
  ctx.timers.programar(claveTimer(p.id), cuando, () => alVencerAuto(ctx, p.id));
}

function alVencerAuto(ctx, posadaId) {
  try {
    ctx.ceremoniaProximo?.delete(posadaId);
    const p = obtenerPosada(ctx.db, posadaId);
    if (!p || p.estado !== 'ceremonia' || !p.ceremonia_auto) return;
    const c = leerCeremonia(p);
    // En el último paso, el modo automático termina la posada.
    if (p.ceremonia_paso >= c.pasos.length - 1) finalizar(ctx, p);
    else siguientePaso(ctx, p);
  } catch (err) {
    ctx.logger.error({ err, posadaId }, 'Error en el modo automático de la ceremonia');
  }
}

/** Al arrancar: retoma el modo automático de las ceremonias que lo tenían prendido. */
export function recuperarCeremonias(ctx) {
  const activas = ctx.db.prepare("SELECT * FROM posadas WHERE estado = 'ceremonia' AND ceremonia_auto = 1").all();
  for (const p of activas) programarAuto(ctx, p);
  return activas.length;
}
