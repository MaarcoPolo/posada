import { CONTRASTE_MINIMO, QR_DEFECTO, contraste, leerQrConfig } from './qr.js';
import { borrarFotos } from './fotos.js';
import { conflicto, invalido, noEncontrado } from './errores.js';
import { cadenaAleatoria, codigoTvUnico, tokenAleatorio } from './tokens.js';

export const ESTADOS = ['borrador', 'registro', 'votacion', 'ceremonia', 'finalizada'];
export const ANTES_DE_VOTAR = new Set(['borrador', 'registro']);

export function anioActual(zonaHoraria, ahora = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: zonaHoraria }).format(ahora));
}

export const tituloPorDefecto = (nombre, anio) => `Los Premios de ${nombre} ${anio}`;
export const tituloEfectivo = (p) => p.titulo || tituloPorDefecto(p.nombre, p.anio);

function slugUnico(db) {
  for (;;) {
    const slug = cadenaAleatoria(10);
    if (!db.prepare('SELECT 1 FROM posadas WHERE slug = ?').get(slug)) return slug;
  }
}

export const obtenerPosada = (db, id) => db.prepare('SELECT * FROM posadas WHERE id = ?').get(id);
export const obtenerPosadaPorSlug = (db, slug) => db.prepare('SELECT * FROM posadas WHERE slug = ?').get(slug);

/** La posada si es del admin; si no existe o es ajena, 404 (nunca 403, para no revelar que existe). */
export function obtenerPosadaDeAdmin(db, adminId, id) {
  const p = db.prepare('SELECT * FROM posadas WHERE id = ? AND admin_id = ?').get(id, adminId);
  if (!p) throw noEncontrado('No encontramos esa posada');
  return p;
}

export function urlsPosada(config, p) {
  return {
    urlInvitado: `${config.publicUrl}/p/${p.slug}`,
    urlTv: `${config.publicUrl}/tv/${p.tv_codigo}`,
  };
}

function totales(db, id) {
  return {
    categorias: db.prepare('SELECT COUNT(*) n FROM categorias WHERE posada_id = ?').get(id).n,
    invitados: db.prepare('SELECT COUNT(*) n FROM invitados WHERE posada_id = ?').get(id).n,
  };
}

/** Lo que ven invitados y TV: sin llaves ni configuración interna. */
export function posadaPublica(ctx, p) {
  return {
    slug: p.slug,
    nombre: p.nombre,
    titulo: tituloEfectivo(p),
    fecha: p.fecha,
    hora: p.hora,
    lugar: p.lugar,
    anfitrion: p.anfitrion,
    mensajeBienvenida: p.mensaje_bienvenida,
    tema: p.tema,
    estado: p.estado,
    permitirAutovoto: !!p.permitir_autovoto,
    maxInvitados: p.max_invitados,
    urlInvitado: urlsPosada(ctx.config, p).urlInvitado,
  };
}

/** Representación completa para el admin dueño de la posada. */
export function posadaParaAdmin(ctx, p) {
  return {
    id: p.id,
    nombre: p.nombre,
    titulo: p.titulo,
    tituloEfectivo: tituloEfectivo(p),
    tituloPorDefecto: tituloPorDefecto(p.nombre, p.anio),
    anio: p.anio,
    fecha: p.fecha,
    hora: p.hora,
    lugar: p.lugar,
    anfitrion: p.anfitrion,
    mensajeBienvenida: p.mensaje_bienvenida,
    tema: p.tema,
    qrConfig: leerQrConfig(p.qr_config),
    timerSegundos: p.timer_segundos,
    permitirAutovoto: !!p.permitir_autovoto,
    maxInvitados: p.max_invitados,
    maxInvitadosTope: ctx.config.maxInvitadosTope,
    ceremoniaAutoSegundos: p.ceremonia_auto_segundos,
    estado: p.estado,
    slug: p.slug,
    tvKey: p.tv_key,
    tvCodigo: p.tv_codigo,
    ...urlsPosada(ctx.config, p),
    totales: totales(ctx.db, p.id),
    creadoEn: p.creado_en,
    actualizadoEn: p.actualizado_en,
  };
}

export function listarPosadasDeAdmin(ctx, adminId) {
  return ctx.db
    .prepare('SELECT * FROM posadas WHERE admin_id = ? ORDER BY creado_en DESC')
    .all(adminId)
    .map((p) => posadaParaAdmin(ctx, p));
}

export function crearPosada(ctx, adminId, { nombre }) {
  const { db, config } = ctx;
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO posadas (admin_id, slug, tv_key, tv_codigo, nombre, anio, qr_config, max_invitados)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      adminId,
      slugUnico(db),
      tokenAleatorio(24),
      codigoTvUnico(db),
      nombre,
      anioActual(config.zonaHoraria),
      JSON.stringify(QR_DEFECTO),
      Math.min(60, config.maxInvitadosTope),
    );
  return obtenerPosada(db, lastInsertRowid);
}

const COLUMNAS = {
  nombre: 'nombre',
  titulo: 'titulo',
  fecha: 'fecha',
  hora: 'hora',
  lugar: 'lugar',
  anfitrion: 'anfitrion',
  mensajeBienvenida: 'mensaje_bienvenida',
  tema: 'tema',
  timerSegundos: 'timer_segundos',
  permitirAutovoto: 'permitir_autovoto',
  maxInvitados: 'max_invitados',
  qrConfig: 'qr_config',
  ceremoniaAutoSegundos: 'ceremonia_auto_segundos',
};
// Cambian las reglas del juego: solo antes de iniciar la votación.
const SOLO_ANTES_DE_VOTAR = new Set(['permitirAutovoto', 'maxInvitados', 'timerSegundos']);

export function actualizarPosada(ctx, p, cambios) {
  const { db, config } = ctx;
  if (p.estado === 'finalizada') throw conflicto('La posada ya terminó; solo se puede consultar', 'POSADA_FINALIZADA');
  for (const campo of Object.keys(cambios)) {
    if (SOLO_ANTES_DE_VOTAR.has(campo) && !ANTES_DE_VOTAR.has(p.estado)) {
      throw conflicto('Eso ya no se puede cambiar: la votación ya empezó', 'VOTACION_INICIADA');
    }
  }
  if (cambios.maxInvitados !== undefined) {
    if (cambios.maxInvitados > config.maxInvitadosTope) {
      throw invalido(`El máximo permitido en este servidor es de ${config.maxInvitadosTope} invitados`);
    }
    const registrados = db.prepare('SELECT COUNT(*) n FROM invitados WHERE posada_id = ?').get(p.id).n;
    if (cambios.maxInvitados < registrados) {
      throw invalido(`Ya hay ${registrados} invitados registrados; el máximo no puede ser menor`);
    }
  }
  if (cambios.qrConfig) {
    const c = contraste(cambios.qrConfig.colorModulos, cambios.qrConfig.colorFondo);
    if (c < CONTRASTE_MINIMO) {
      throw invalido(
        `Los colores del QR tienen poco contraste (${c.toFixed(1)}:1; mínimo ${CONTRASTE_MINIMO}:1). Los celulares podrían no leerlo.`,
        'CONTRASTE_BAJO',
      );
    }
  }

  const sets = [];
  const valores = [];
  for (const [campo, valor] of Object.entries(cambios)) {
    sets.push(`${COLUMNAS[campo]} = ?`);
    if (campo === 'qrConfig') valores.push(JSON.stringify(valor));
    else if (typeof valor === 'boolean') valores.push(Number(valor));
    else valores.push(valor);
  }
  if (sets.length) {
    db.prepare(`UPDATE posadas SET ${sets.join(', ')}, actualizado_en = ? WHERE id = ?`).run(...valores, Date.now(), p.id);
  }
  return obtenerPosada(db, p.id);
}

export function regenerarCodigo(ctx, p) {
  if (!ANTES_DE_VOTAR.has(p.estado)) {
    throw conflicto('El código solo se puede regenerar antes de iniciar la votación', 'VOTACION_INICIADA');
  }
  ctx.db.prepare('UPDATE posadas SET slug = ?, actualizado_en = ? WHERE id = ?').run(slugUnico(ctx.db), Date.now(), p.id);
  return obtenerPosada(ctx.db, p.id);
}

export function regenerarLlaveTv(ctx, p) {
  ctx.db
    .prepare('UPDATE posadas SET tv_key = ?, tv_codigo = ?, actualizado_en = ? WHERE id = ?')
    .run(tokenAleatorio(24), codigoTvUnico(ctx.db), Date.now(), p.id);
  return obtenerPosada(ctx.db, p.id);
}

/** Canjea el código de 4 dígitos por las credenciales con las que la TV abre su socket. */
export function accesoTv(db, codigo) {
  const p = db.prepare('SELECT slug, tv_key FROM posadas WHERE tv_codigo = ?').get(codigo);
  if (!p) throw noEncontrado('Ese código no existe 🤔 Revísalo en el panel, pestaña "QR y TV".');
  return { slug: p.slug, key: p.tv_key };
}

/** borrador → registro */
export function abrirRegistro(ctx, p) {
  if (p.estado !== 'borrador') throw conflicto('El registro solo se puede abrir desde el borrador', 'TRANSICION_INVALIDA');
  ctx.db.prepare("UPDATE posadas SET estado = 'registro', actualizado_en = ? WHERE id = ?").run(Date.now(), p.id);
  return obtenerPosada(ctx.db, p.id);
}

/** registro → borrador (pausar el registro mientras no haya votación) */
export function pausarRegistro(ctx, p) {
  if (p.estado !== 'registro') throw conflicto('Solo se puede pausar un registro abierto', 'TRANSICION_INVALIDA');
  ctx.db.prepare("UPDATE posadas SET estado = 'borrador', actualizado_en = ? WHERE id = ?").run(Date.now(), p.id);
  return obtenerPosada(ctx.db, p.id);
}

// ---------- Dueño ----------

export function listarTodasLasPosadas(db) {
  return db
    .prepare(
      `SELECT p.*, u.nombre AS admin_nombre, u.usuario AS admin_usuario,
              (SELECT COUNT(*) FROM invitados i WHERE i.posada_id = p.id) AS invitados,
              (SELECT COUNT(*) FROM categorias c WHERE c.posada_id = p.id) AS categorias
       FROM posadas p JOIN usuarios u ON u.id = p.admin_id
       ORDER BY p.creado_en DESC`,
    )
    .all()
    .map((p) => ({
      id: p.id,
      nombre: p.nombre,
      tituloEfectivo: tituloEfectivo(p),
      estado: p.estado,
      fecha: p.fecha,
      admin: { id: p.admin_id, nombre: p.admin_nombre, usuario: p.admin_usuario },
      invitados: p.invitados,
      categorias: p.categorias,
      creadoEn: p.creado_en,
    }));
}

/** Borra la posada (en cascada: categorías, invitados y votos) y los archivos de sus fotos. */
export function borrarPosada(ctx, id, confirmacion) {
  const { db, config } = ctx;
  const p = obtenerPosada(db, id);
  if (!p) throw noEncontrado('No encontramos esa posada');
  if (confirmacion.trim().toLocaleLowerCase('es-MX') !== p.nombre.toLocaleLowerCase('es-MX')) {
    throw invalido('Escribe el nombre exacto de la posada para confirmar el borrado', 'CONFIRMACION');
  }
  const fotos = db
    .prepare('SELECT foto_archivo FROM invitados WHERE posada_id = ? AND foto_archivo IS NOT NULL')
    .all(id)
    .map((r) => r.foto_archivo);
  // Primero se avisa (timers y sockets se detienen), luego se borra.
  ctx.eventos.emit('posada:borrada', id);
  db.prepare('DELETE FROM posadas WHERE id = ?').run(id);
  borrarFotos(config, fotos);
  return { fotosBorradas: fotos.length };
}
