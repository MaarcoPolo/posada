import { Router } from 'express';
import { requiereSesion } from '../middleware/auth.js';
import { cargarPosada } from '../middleware/propiedad.js';
import { validar } from '../middleware/validate.js';
import * as s from '../schemas/posadas.js';
import * as posadas from '../services/posadas.js';
import { leerQrConfig, qrPng, qrSvg } from '../services/qr.js';
import * as ceremonia from '../services/ceremonia.js';
import * as votacion from '../services/votacion.js';
import { rutasCategorias } from './categorias.js';
import { rutasInvitados } from './invitados.js';

export function rutasPosadas(ctx) {
  const r = Router();
  r.use(requiereSesion(ctx, { roles: ['admin'] }));

  const conPosada = (esquemas = {}) => [validar({ params: s.paramsPosada, ...esquemas }), cargarPosada(ctx)];
  const responder = (res, p) => res.json({ posada: posadas.posadaParaAdmin(ctx, p) });
  const avisar = (p) => ctx.eventos.emit('posada:cambio', p.id);

  r.get('/', validar(), (req, res) => {
    res.json({ posadas: posadas.listarPosadasDeAdmin(ctx, req.usuario.id) });
  });

  r.post('/', validar({ body: s.crearPosada }), (req, res) => {
    const p = posadas.crearPosada(ctx, req.usuario.id, req.datos.body);
    res.status(201).json({ posada: posadas.posadaParaAdmin(ctx, p) });
  });

  r.get('/:id', conPosada(), (req, res) => responder(res, req.posada));

  r.patch('/:id', conPosada({ body: s.actualizarPosada }), (req, res) => {
    const p = posadas.actualizarPosada(ctx, req.posada, req.datos.body);
    avisar(p);
    responder(res, p);
  });

  r.post('/:id/regenerar-codigo', conPosada(), (req, res) => {
    const p = posadas.regenerarCodigo(ctx, req.posada);
    ctx.eventos.emit('posada:codigo-regenerado', p.id);
    avisar(p);
    responder(res, p);
  });

  r.post('/:id/regenerar-tv', conPosada(), (req, res) => {
    const p = posadas.regenerarLlaveTv(ctx, req.posada);
    // Las TVs conectadas con la llave anterior se desconectan.
    ctx.eventos.emit('posada:tv-regenerada', p.id);
    responder(res, p);
  });

  // QR: con query se usa como vista previa en vivo (sin guardar).
  const configQr = (req) => {
    const { descargar: _d, ...vista } = req.datos.query;
    return { ...leerQrConfig(req.posada.qr_config), ...vista };
  };
  const urlInvitado = (p) => posadas.urlsPosada(ctx.config, p).urlInvitado;

  r.get('/:id/qr.svg', conPosada({ query: s.queryQr }), (req, res) => {
    if (req.datos.query.descargar) res.attachment(`qr-${req.posada.slug}.svg`);
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(qrSvg(urlInvitado(req.posada), configQr(req)));
  });

  r.get('/:id/qr.png', conPosada({ query: s.queryQr }), async (req, res) => {
    if (req.datos.query.descargar) res.attachment(`qr-${req.posada.slug}.png`);
    res.type('png').set('Cache-Control', 'no-store').send(await qrPng(urlInvitado(req.posada), configQr(req)));
  });

  r.post('/:id/control', conPosada({ body: s.control }), (req, res) => {
    const acciones = {
      abrir_registro: posadas.abrirRegistro,
      pausar_registro: posadas.pausarRegistro,
      iniciar_votacion: votacion.iniciarVotacion,
      forzar_cierre: votacion.forzarCierre,
      omitir_categoria: votacion.omitirCategoria,
      agregar_tiempo: votacion.agregarTiempo,
      ceremonia_siguiente: ceremonia.siguientePaso,
      ceremonia_anterior: ceremonia.pasoAnterior,
      ceremonia_auto: ceremonia.configurarAuto,
      finalizar: ceremonia.finalizar,
    };
    const p = acciones[req.datos.body.accion](ctx, req.posada, req.datos.body);
    avisar(p);
    responder(res, p);
  });

  r.use('/:id/categorias', rutasCategorias(ctx));
  r.use('/:id/invitados', rutasInvitados(ctx));

  return r;
}
