// SPEC §10.1: login, cambio obligatorio de contraseña temporal y bloqueo de un admin desactivado.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { OWNER, crearAdmin, crearAdminListo, crearEntorno, entrar } from './helpers.js';

describe('autenticación', () => {
  let env;
  before(() => {
    env = crearEntorno();
  });
  after(() => env.cerrar());

  test('el dueño entra y recibe una cookie httpOnly con SameSite=Lax', async () => {
    const res = await request(env.app).post('/api/auth/login').send(OWNER);
    assert.equal(res.status, 200);
    assert.equal(res.body.usuario.rol, 'owner');
    assert.equal(res.body.usuario.password_hash, undefined);
    const cookie = res.headers['set-cookie'].join(';');
    assert.match(cookie, /posada_sesion=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });

  test('/auth/yo sin sesión responde 401 y con sesión devuelve al usuario', async () => {
    assert.equal((await request(env.app).get('/api/auth/yo')).status, 401);
    const owner = await entrar(env.app, OWNER.usuario, OWNER.password);
    const res = await owner.get('/api/auth/yo');
    assert.equal(res.status, 200);
    assert.equal(res.body.usuario.usuario, OWNER.usuario);
  });

  test('usuario inexistente y contraseña equivocada dan el mismo mensaje genérico', async () => {
    const a = await request(env.app).post('/api/auth/login').send({ usuario: 'nadie', password: 'loquesea123' });
    const b = await request(env.app).post('/api/auth/login').send({ usuario: OWNER.usuario, password: 'equivocada123' });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.error, 'Usuario o contraseña incorrectos');
    assert.equal(b.body.error, a.body.error);
  });

  test('el login rechaza campos desconocidos', async () => {
    const res = await request(env.app).post('/api/auth/login').send({ ...OWNER, rol: 'owner' });
    assert.equal(res.status, 400);
  });

  test('admin con contraseña temporal debe cambiarla antes de usar el panel', async () => {
    const { admin, passwordTemporal } = await crearAdmin(env.app);
    assert.match(passwordTemporal, /^[A-Za-z]+-[A-Za-z]+-\d{4}$/);
    assert.equal(admin.debeCambiarPassword, true);

    const agente = await entrar(env.app, admin.usuario, passwordTemporal);
    // Puede consultar quién es, pero no usar el panel.
    const yo = await agente.get('/api/auth/yo');
    assert.equal(yo.body.usuario.debeCambiarPassword, true);
    const bloqueado = await agente.get('/api/posadas');
    assert.equal(bloqueado.status, 403);
    assert.equal(bloqueado.body.codigo, 'DEBE_CAMBIAR_PASSWORD');

    // Contraseña actual equivocada, nueva demasiado corta y nueva igual a la actual se rechazan.
    const malActual = await agente
      .post('/api/auth/cambiar-password')
      .send({ actual: 'otra-cosa-1234', nueva: 'Nueva-Clave-123' });
    assert.equal(malActual.status, 400);
    const corta = await agente.post('/api/auth/cambiar-password').send({ actual: passwordTemporal, nueva: 'corta' });
    assert.equal(corta.status, 400);
    const igual = await agente
      .post('/api/auth/cambiar-password')
      .send({ actual: passwordTemporal, nueva: passwordTemporal });
    assert.equal(igual.status, 400);

    // Otra sesión abierta con la contraseña temporal queda invalidada tras el cambio.
    const otraSesion = await entrar(env.app, admin.usuario, passwordTemporal);

    const ok = await agente.post('/api/auth/cambiar-password').send({ actual: passwordTemporal, nueva: 'Nueva-Clave-123' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.usuario.debeCambiarPassword, false);
    assert.equal((await agente.get('/api/posadas')).status, 200);
    assert.equal((await otraSesion.get('/api/auth/yo')).status, 401);

    // La temporal ya no sirve; la nueva sí.
    const vieja = await request(env.app).post('/api/auth/login').send({ usuario: admin.usuario, password: passwordTemporal });
    assert.equal(vieja.status, 401);
    await entrar(env.app, admin.usuario, 'Nueva-Clave-123');
  });

  test('un admin desactivado no puede entrar y su sesión abierta muere al instante', async () => {
    const { admin, password, agente, owner } = await crearAdminListo(env.app);
    assert.equal((await agente.get('/api/posadas')).status, 200);

    const des = await owner.patch(`/api/owner/admins/${admin.id}`).send({ activo: false });
    assert.equal(des.status, 200);
    assert.equal(des.body.admin.activo, false);

    assert.equal((await agente.get('/api/posadas')).status, 401);
    const login = await request(env.app).post('/api/auth/login').send({ usuario: admin.usuario, password });
    assert.equal(login.status, 403);
    assert.equal(login.body.codigo, 'CUENTA_DESACTIVADA');

    // Al reactivarlo puede volver a entrar.
    await owner.patch(`/api/owner/admins/${admin.id}`).send({ activo: true });
    await entrar(env.app, admin.usuario, password);
  });

  test('logout borra la cookie', async () => {
    const owner = await entrar(env.app, OWNER.usuario, OWNER.password);
    const res = await owner.post('/api/auth/logout');
    assert.equal(res.status, 204);
    assert.equal((await owner.get('/api/auth/yo')).status, 401);
  });

  test('una petición que modifica algo desde otro origen se rechaza', async () => {
    const res = await request(env.app)
      .post('/api/auth/login')
      .set('Origin', 'https://sitio-malicioso.example')
      .send(OWNER);
    assert.equal(res.status, 403);
  });
});

describe('rate limit de login', () => {
  let env;
  before(() => {
    env = crearEntorno();
  });
  after(() => env.cerrar());

  test('tras 5 intentos fallidos del mismo usuario e IP se bloquea con 429', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await request(env.app).post('/api/auth/login').send({ usuario: OWNER.usuario, password: `mala-${i}-xxxx` });
      assert.equal(r.status, 401);
    }
    const bloqueado = await request(env.app).post('/api/auth/login').send(OWNER);
    assert.equal(bloqueado.status, 429);
    // Otro usuario desde la misma IP no se ve afectado.
    const otro = await request(env.app).post('/api/auth/login').send({ usuario: 'otro', password: 'loquesea123' });
    assert.equal(otro.status, 401);
  });
});
