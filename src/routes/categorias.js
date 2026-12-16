import { Router } from 'express';
import { cargarPosada } from '../middleware/propiedad.js';
import { validar } from '../middleware/validate.js';
import * as s from '../schemas/categorias.js';
import { paramsPosada } from '../schemas/posadas.js';
import * as cats from '../services/categorias.js';

/** Montado en /api/posadas/:id/categorias (la sesión de admin ya se verificó). */
export function rutasCategorias(ctx) {
  const { db } = ctx;
  const r = Router({ mergeParams: true });

  const conPosada = (esquemas = {}) => [validar({ params: paramsPosada, ...esquemas }), cargarPosada(ctx)];
  const lista = (posadaId) => ({ categorias: cats.listarCategorias(db, posadaId).map(cats.categoriaPublica) });
  const avisar = (req) => ctx.eventos.emit('posada:cambio', req.posada.id);

  r.get('/', conPosada(), (req, res) => res.json(lista(req.posada.id)));

  r.post('/', conPosada({ body: s.nuevaCategoria }), (req, res) => {
    const [c] = cats.crearCategorias(db, req.posada, [req.datos.body]);
    avisar(req);
    res.status(201).json({ categoria: cats.categoriaPublica(c) });
  });

  r.post('/lote', conPosada({ body: s.lote }), (req, res) => {
    cats.crearCategorias(db, req.posada, req.datos.body.categorias);
    avisar(req);
    res.status(201).json(lista(req.posada.id));
  });

  r.put('/orden', conPosada({ body: s.orden }), (req, res) => {
    cats.reordenarCategorias(db, req.posada, req.datos.body.ids);
    avisar(req);
    res.json(lista(req.posada.id));
  });

  r.patch('/:catId', conPosada({ params: s.paramsCategoria, body: s.actualizarCategoria }), (req, res) => {
    const c = cats.actualizarCategoria(db, req.posada, req.datos.params.catId, req.datos.body);
    avisar(req);
    res.json({ categoria: cats.categoriaPublica(c) });
  });

  r.delete('/:catId', conPosada({ params: s.paramsCategoria }), (req, res) => {
    cats.borrarCategoria(db, req.posada, req.datos.params.catId);
    avisar(req);
    res.status(204).end();
  });

  return r;
}

/** GET /api/categorias/sugerencias */
export function rutasSugerencias() {
  const r = Router();
  r.get('/sugerencias', validar(), (req, res) => res.json({ sugerencias: cats.SUGERENCIAS }));
  return r;
}
