// SPEC §10.3 (parte de admins): solo el dueño crea admins, restablece contraseñas y configura el contacto.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { OWNER, crearAdminListo, crearEntorno, crearPosada, entrar } from './helpers.js';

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

  test('solo el dueño ve todas las posadas y las borra en cascada junto con sus fotos', async () => {
    const { agente: ana } = await crearAdminListo(env.app);
    const p = await crearPosada(ana, { nombre: 'Posada Borrable' });
    const otra = await crearPosada(ana, { nombre: 'Posada Que Se Queda' });
    await ana.post(`/api/posadas/${p.id}/categorias`).send({ nombre: 'Quien más bailó', emoji: '💃' });

    // Invitados con foto en disco (el registro real llega en la Fase 3).
    const dirFotos = join(env.config.dataDir, 'fotos');
    mkdirSync(dirFotos, { recursive: true });
    const fotos = ['a'.repeat(32) + '.webp', 'b'.repeat(32) + '.webp'];
    const fotoAjena = 'c'.repeat(32) + '.webp';
    for (const f of [...fotos, fotoAjena]) writeFileSync(join(dirFotos, f), 'x');
    const insertar = env.db.prepare(
      'INSERT INTO invitados (posada_id, nombre, nombre_normalizado, foto_archivo, token_hash) VALUES (?, ?, ?, ?, ?)',
    );
    insertar.run(p.id, 'Ana', 'ana', fotos[0], 'h1');
    insertar.run(p.id, 'Beto', 'beto', fotos[1], 'h2');
    insertar.run(otra.id, 'Carla', 'carla', fotoAjena, 'h3');

    // El admin no puede listar ni borrar posadas del sistema.
    assert.equal((await ana.get('/api/owner/posadas')).status, 403);
    assert.equal((await ana.delete(`/api/owner/posadas/${p.id}`).send({ confirmacion: 'Posada Borrable' })).status, 403);

    const lista = await owner.get('/api/owner/posadas');
    const fila = lista.body.posadas.find((x) => x.id === p.id);
    assert.equal(fila.invitados, 2);
    assert.equal(fila.categorias, 1);
    assert.ok(fila.admin.usuario);

    // Confirmación con el nombre equivocado.
    assert.equal((await owner.delete(`/api/owner/posadas/${p.id}`).send({ confirmacion: 'otra cosa' })).status, 400);

    let avisada = null;
    env.eventos.once('posada:borrada', (id) => (avisada = id));
    assert.equal((await owner.delete(`/api/owner/posadas/${p.id}`).send({ confirmacion: 'posada borrable' })).status, 204);
    assert.equal(avisada, p.id);

    const cuenta = (tabla) => env.db.prepare(`SELECT COUNT(*) n FROM ${tabla} WHERE posada_id = ?`).get(p.id).n;
    assert.equal(env.db.prepare('SELECT COUNT(*) n FROM posadas WHERE id = ?').get(p.id).n, 0);
    assert.equal(cuenta('categorias'), 0);
    assert.equal(cuenta('invitados'), 0);
    for (const f of fotos) assert.equal(existsSync(join(dirFotos, f)), false, f);
    // Lo de otras posadas sigue intacto.
    assert.equal(existsSync(join(dirFotos, fotoAjena)), true);
    assert.equal((await ana.get(`/api/posadas/${otra.id}`)).status, 200);
    assert.equal((await owner.delete('/api/owner/posadas/99999').send({ confirmacion: 'x' })).status, 404);
  });
});
