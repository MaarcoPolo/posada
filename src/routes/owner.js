import { Router } from 'express';
import { requiereSesion } from '../middleware/auth.js';
import { validar } from '../middleware/validate.js';
import { paramsId } from '../schemas/comunes.js';
import * as s from '../schemas/owner.js';
import { borrarPosada as esquemaBorrar } from '../schemas/posadas.js';
import { guardarWhatsappContacto, obtenerWhatsappContacto } from '../services/configuracion.js';
import { borrarPosada, listarTodasLasPosadas } from '../services/posadas.js';
import { actualizarAdmin, crearAdmin, listarAdmins, restablecerPassword } from '../services/usuarios.js';

export function rutasOwner(ctx) {
  const { db, config } = ctx;
  const r = Router();
  r.use(requiereSesion(ctx, { roles: ['owner'] }));

  r.get('/admins', validar(), (req, res) => {
    res.json({ admins: listarAdmins(db) });
  });

  r.post('/admins', validar({ body: s.crearAdmin }), async (req, res) => {
    const resultado = await crearAdmin(db, config.bcryptCosto, req.datos.body);
    ctx.logger.info({ adminId: resultado.admin.id, por: req.usuario.id }, 'Admin creado');
    res.status(201).json(resultado);
  });

  r.patch('/admins/:id', validar({ params: paramsId, body: s.actualizarAdmin }), (req, res) => {
    res.json({ admin: actualizarAdmin(db, req.datos.params.id, req.datos.body) });
  });

  r.post('/admins/:id/restablecer-password', validar({ params: paramsId }), async (req, res) => {
    const resultado = await restablecerPassword(db, config.bcryptCosto, req.datos.params.id);
    ctx.logger.info({ adminId: resultado.admin.id, por: req.usuario.id }, 'Contraseña restablecida');
    res.json(resultado);
  });

  r.get('/posadas', validar(), (req, res) => {
    res.json({ posadas: listarTodasLasPosadas(db) });
  });

  r.delete('/posadas/:id', validar({ params: paramsId, body: esquemaBorrar }), (req, res) => {
    const r2 = borrarPosada(ctx, req.datos.params.id, req.datos.body.confirmacion);
    ctx.logger.info({ posadaId: req.datos.params.id, por: req.usuario.id, ...r2 }, 'Posada borrada');
    res.status(204).end();
  });

  r.get('/configuracion', validar(), (req, res) => {
    res.json({ whatsappContacto: obtenerWhatsappContacto(db) });
  });

  r.put('/configuracion', validar({ body: s.configuracion }), (req, res) => {
    guardarWhatsappContacto(db, req.datos.body.whatsappContacto);
    res.json({ whatsappContacto: obtenerWhatsappContacto(db) });
  });

  return r;
}
