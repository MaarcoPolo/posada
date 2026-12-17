import { Router } from 'express';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { validar } from '../middleware/validate.js';
import { limiteCodigoTv } from '../middleware/rateLimits.js';
import { subirFoto } from '../middleware/subidas.js';
import * as s from '../schemas/invitados.js';
import { codigoTv } from '../schemas/posadas.js';
import { obtenerWhatsappContacto } from '../services/configuracion.js';
import { misPremios } from '../services/ceremonia.js';
import { conflicto, ErrorHttp, noEncontrado } from '../services/errores.js';
import * as inv from '../services/invitados.js';
import { accesoTv, obtenerPosadaPorSlug, posadaPublica, urlsPosada } from '../services/posadas.js';
import { leerQrConfig, qrSvg } from '../services/qr.js';
import { sha256 } from '../services/tokens.js';

const DIR_SONIDOS = fileURLToPath(new URL('../../public/sounds', import.meta.url));
const NOMBRES_SONIDOS = new Set(['campanita', 'tic', 'cierre', 'redoble', 'golpe', 'fanfarria', 'pop', 'musica']);

/** Archivos de sonido opcionales (CC0) que reemplazan a los sintetizados. */
function sonidosDisponibles() {
  const archivos = {};
  if (!existsSync(DIR_SONIDOS)) return archivos;
  for (const f of readdirSync(DIR_SONIDOS)) {
    const m = /^([a-z]+)\.(mp3|ogg)$/.exec(f);
    if (m && NOMBRES_SONIDOS.has(m[1]) && !archivos[m[1]]) archivos[m[1]] = `/sounds/${f}`;
  }
  return archivos;
}

/** /api/publico */
export function rutasPublico(ctx) {
  const r = Router();
  r.get('/sonidos', validar(), (req, res) => {
    res.set('Cache-Control', 'no-cache').json({ archivos: sonidosDisponibles() });
  });
  r.get('/contacto', validar(), (req, res) => {
    res.json({ whatsapp: obtenerWhatsappContacto(ctx.db) });
  });
  r.post('/tv', limiteCodigoTv(), validar({ body: codigoTv }), (req, res) => {
    res.set('Cache-Control', 'no-store').json(accesoTv(ctx.db, req.datos.body.codigo));
  });
  return r;
}

const tokenDe = (req) => /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];

/** /api/p — todo lo que usa el celular del invitado. */
export function rutasInvitado(ctx) {
  const { db } = ctx;
  const r = Router();

  const cargar = (req, res, next) => {
    req.posada = obtenerPosadaPorSlug(db, req.datos.params.slug);
    if (!req.posada) throw noEncontrado('Este código ya no es válido 🤔 Pídele al anfitrión el QR nuevo.');
    next();
  };
  const conToken = (req, res, next) => {
    req.invitado = inv.invitadoPorToken(db, req.posada.id, tokenDe(req));
    if (!req.invitado) throw new ErrorHttp(401, 'No encontramos tu registro en esta posada', 'SIN_REGISTRO');
    next();
  };
  const conSlug = (esquemas = {}) => [validar({ params: s.slug, ...esquemas }), cargar];

  // Todos los invitados comparten la IP del Wi-Fi de la casa: el límite es generoso y por posada.
  const limiteRegistro = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: (req) => {
      const p = /^[a-z0-9]{10}$/.test(req.params.slug) ? obtenerPosadaPorSlug(db, req.params.slug) : null;
      return Math.max(80, Math.ceil((p?.max_invitados ?? 60) * 1.5));
    },
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${req.params.slug}`,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({ error: 'Demasiados registros desde esta red 🥶 Espera unos minutos.', codigo: 'DEMASIADOS_INTENTOS' }),
  });

  /** Si el código cambió, el celular que ya estaba registrado encuentra su posada con su token. */
  r.get('/ubicar', validar(), (req, res) => {
    const token = tokenDe(req);
    const fila = token
      ? db.prepare('SELECT p.slug FROM invitados i JOIN posadas p ON p.id = i.posada_id WHERE i.token_hash = ?').get(sha256(token))
      : null;
    if (!fila) throw noEncontrado('No encontramos tu registro');
    res.json({ slug: fila.slug });
  });

  r.get('/:slug', conSlug(), (req, res) => {
    const total = inv.contarInvitados(db, req.posada.id);
    res.json({ posada: posadaPublica(ctx, req.posada), invitados: total, lleno: total >= req.posada.max_invitados });
  });

  r.get('/:slug/qr.svg', conSlug(), (req, res) => {
    const url = urlsPosada(ctx.config, req.posada).urlInvitado;
    res.type('image/svg+xml').set('Cache-Control', 'no-cache').send(qrSvg(url, leerQrConfig(req.posada.qr_config)));
  });

  r.post('/:slug/registro', limiteRegistro, subirFoto, conSlug({ body: s.registro }), async (req, res) => {
    const { invitado, token } = await inv.registrarInvitado(ctx, req.posada, req.datos.body, req.file?.buffer);
    res.status(201).json({ invitado: inv.invitadoPublico(invitado), token });
  });

  r.get('/:slug/yo', conSlug(), conToken, (req, res) => {
    res.json({ invitado: inv.invitadoPublico(req.invitado) });
  });

  // "Tus premios" del invitado (solo cuando la posada terminó).
  r.get('/:slug/mis-premios', conSlug(), conToken, (req, res) => {
    if (req.posada.estado !== 'finalizada') throw conflicto('Los premios se ven cuando termina la ceremonia 🏆', 'AUN_NO_TERMINA');
    res.json(misPremios(req.posada, req.invitado.id));
  });

  r.post('/:slug/foto', conSlug(), conToken, subirFoto, async (req, res) => {
    if (!req.file) throw new ErrorHttp(400, 'No llegó ninguna foto', 'SIN_FOTO');
    const i = await inv.cambiarFoto(ctx, req.posada, req.invitado, req.file.buffer);
    res.json({ invitado: inv.invitadoPublico(i) });
  });

  r.post('/:slug/reingreso', limiteRegistro, conSlug({ body: s.reingreso }), (req, res) => {
    const { invitado, token } = inv.canjearReingreso(ctx, req.posada, req.datos.body.codigo);
    res.json({ invitado: inv.invitadoPublico(invitado), token });
  });

  return r;
}
