// SPEC §10.3 (parte de admins): solo el dueño crea admins, restablece contraseñas y configura el contacto.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { OWNER, crearAdminListo, crearEntorno, entrar } from './helpers.js';

describe('panel del dueño', () => {
  let env;
  let owner;
  before(async () => {
    env = crearEntorno();
    owner = await entrar(env.app, OWNER.usuario, OWNER.password);
  });
  after(() => env.cerrar());

  test('sin sesión las rutas del dueño responden 401', async () => {
    assert.equal((await request(env.app).get('/api/owner/admins')).status, 401);
    assert.equal((await request(env.app).post('/api/owner/admins').send({ nombre: 'X', usuario: 'xxx' })).status, 401);
  });

  test('un admin no puede crear admins, restablecer contraseñas ni configurar el contacto', async () => {
    const { admin, agente } = await crearAdminListo(env.app);
    assert.equal((await agente.get('/api/owner/admins')).status, 403);
    assert.equal((await agente.post('/api/owner/admins').send({ nombre: 'Intruso', usuario: 'intruso' })).status, 403);
    assert.equal((await agente.post(`/api/owner/admins/${admin.id}/restablecer-password`)).status, 403);
    assert.equal((await agente.patch(`/api/owner/admins/${admin.id}`).send({ activo: false })).status, 403);
    assert.equal((await agente.put('/api/owner/configuracion').send({ whatsappContacto: '5512345678' })).status, 403);
  });

  test('crear admin: devuelve la contraseña temporal una sola vez y nunca el hash', async () => {
    const res = await owner
      .post('/api/owner/admins')
      .send({ nombre: '  Luis   Pérez ', usuario: 'luis.perez', telefono: '(55) 1234-5678' });
    assert.equal(res.status, 201);
    assert.equal(res.body.admin.nombre, 'Luis Pérez');
    assert.equal(res.body.admin.telefono, '525512345678');
    assert.ok(res.body.passwordTemporal.length >= 10);

    const lista = await owner.get('/api/owner/admins');
    const luis = lista.body.admins.find((a) => a.usuario === 'luis.perez');
    assert.ok(luis);
    assert.equal(luis.posadas, 0);
    const texto = JSON.stringify(lista.body);
    assert.ok(!texto.includes('password_hash'));
    assert.ok(!texto.includes(res.body.passwordTemporal));
  });

  test('usuario duplicado (sin importar mayúsculas) responde 409', async () => {
    await owner.post('/api/owner/admins').send({ nombre: 'Primero', usuario: 'repetido' });
    const res = await owner.post('/api/owner/admins').send({ nombre: 'Segundo', usuario: 'REPETIDO' });
    assert.equal(res.status, 409);
  });

  test('datos inválidos y campos desconocidos se rechazan', async () => {
    const casos = [
      { nombre: 'A', usuario: 'valido' },
      { nombre: 'Válido', usuario: 'con espacio' },
      { nombre: 'Válido', usuario: 'valido2', telefono: '123' },
      { nombre: 'Válido', usuario: 'valido3', rol: 'owner' },
    ];
    for (const caso of casos) {
      const res = await owner.post('/api/owner/admins').send(caso);
      assert.equal(res.status, 400, JSON.stringify(caso));
    }
  });

  test('restablecer contraseña: genera otra temporal, obliga a cambiarla y cierra sus sesiones', async () => {
    const { admin, password, agente } = await crearAdminListo(env.app);
    const res = await owner.post(`/api/owner/admins/${admin.id}/restablecer-password`);
    assert.equal(res.status, 200);
    assert.equal(res.body.admin.debeCambiarPassword, true);

    assert.equal((await agente.get('/api/auth/yo')).status, 401);
    const vieja = await request(env.app).post('/api/auth/login').send({ usuario: admin.usuario, password });
    assert.equal(vieja.status, 401);
    const nueva = await entrar(env.app, admin.usuario, res.body.passwordTemporal);
    assert.equal((await nueva.get('/api/posadas')).body.codigo, 'DEBE_CAMBIAR_PASSWORD');
  });

  test('restablecer o editar un id que no es admin responde 404', async () => {
    const yo = await owner.get('/api/auth/yo');
    assert.equal((await owner.post(`/api/owner/admins/${yo.body.usuario.id}/restablecer-password`)).status, 404);
    assert.equal((await owner.patch('/api/owner/admins/99999').send({ nombre: 'Nadie' })).status, 404);
  });

  test('número de WhatsApp de contacto: se valida, se normaliza y es público', async () => {
    assert.equal((await request(env.app).get('/api/publico/contacto')).body.whatsapp, null);

    assert.equal((await owner.put('/api/owner/configuracion').send({ whatsappContacto: 'hola' })).status, 400);
    assert.equal((await owner.put('/api/owner/configuracion').send({ whatsappContacto: '12345' })).status, 400);

    const ok = await owner.put('/api/owner/configuracion').send({ whatsappContacto: '+52 1 33 1234 5678' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.whatsappContacto, '5213312345678');
    assert.equal((await request(env.app).get('/api/publico/contacto')).body.whatsapp, '5213312345678');

    const borrar = await owner.put('/api/owner/configuracion').send({ whatsappContacto: '' });
    assert.equal(borrar.body.whatsappContacto, null);
  });
});
