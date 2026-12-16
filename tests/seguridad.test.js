// Seguridad (§9.6): cabeceras, validación estricta, límites, errores sin detalles en producción,
// cookie de sesión, origen, tokens hasheados y que el frontend nunca use innerHTML.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { crearAdminListo, crearEntorno, crearPosada, registrarInvitados } from './helpers.js';

describe('seguridad', () => {
  let env;
  let admin;
  let posada;

  before(async () => {
    env = crearEntorno();
    admin = (await crearAdminListo(env.app)).agente;
    posada = await crearPosada(admin);
  });
  after(() => env.cerrar());

  test('cabeceras de helmet y CSP estricta (sin inline)', async () => {
    const res = await request(env.app).get('/').expect(200);
    const csp = res.headers['content-security-policy'];
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /style-src 'self'(;|$)/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-powered-by'], undefined);
    // En desarrollo/pruebas no hay HSTS (se entra por http://IP-LAN).
    assert.equal(res.headers['strict-transport-security'], undefined);
  });

  test('los campos desconocidos se rechazan en body, query y params', async () => {
    let r = await admin.post('/api/posadas').send({ nombre: 'Otra', colado: true }).expect(400);
    assert.equal(r.body.codigo, 'DATOS_INVALIDOS');
    r = await admin.get('/api/posadas?extra=1').expect(400);
    assert.equal(r.body.codigo, 'DATOS_INVALIDOS');
    await admin.get('/api/posadas/abc').expect(400);
    await request(env.app).get('/api/auth/yo?x=1').expect(401);
    await request(env.app).post('/api/auth/login').send({ usuario: 'a', password: 'b', rol: 'owner' }).expect(400);
  });

  test('JSON de más de 100 kb se rechaza con 413 y JSON roto con 400', async () => {
    const grande = { nombre: 'x'.repeat(110 * 1024) };
    const r = await admin.post('/api/posadas').send(grande).expect(413);
    assert.equal(r.body.codigo, 'DEMASIADO_GRANDE');
    const roto = await admin.post('/api/posadas').set('content-type', 'application/json').send('{"nombre":').expect(400);
    assert.equal(roto.body.codigo, 'JSON_INVALIDO');
  });

  test('peticiones que cambian algo desde otro origen se rechazan', async () => {
    const r = await admin.post('/api/posadas').set('origin', 'https://malvado.example').send({ nombre: 'Pirata' }).expect(403);
    assert.equal(r.body.codigo, 'ORIGEN');
    await admin.post('/api/posadas').set('origin', 'null').send({ nombre: 'Pirata' }).expect(403);
  });

  test('las selfies no se pueden pedir con rutas raras', async () => {
    await request(env.app).get('/media/..%2F..%2Fposada.db').expect(404);
    await request(env.app).get('/media/no-existe.webp').expect(404);
    await request(env.app).get('/media/' + 'a'.repeat(32) + '.webp').expect(404);
  });

  test('los tokens de invitado solo se guardan como sha256', async () => {
    const [r] = await registrarInvitados(env.app, admin, posada, ['Ana']);
    const fila = env.db.prepare('SELECT token_hash FROM invitados WHERE id = ?').get(r.invitado.id);
    assert.match(r.token, /^[A-Za-z0-9_-]{43}$/, 'randomBytes(32) en base64url');
    assert.notEqual(fila.token_hash, r.token);
    assert.match(fila.token_hash, /^[0-9a-f]{64}$/);
  });

  test('archivos internos no se sirven como estáticos', async () => {
    for (const ruta of ['/.env', '/../package.json', '/src/config.js', '/sounds/LEEME.md/..%2f..%2f..%2fpackage.json']) {
      const r = await request(env.app).get(ruta);
      assert.ok([400, 404].includes(r.status), `${ruta} → ${r.status}`);
    }
  });

  test('el frontend nunca usa innerHTML ni scripts inline', () => {
    const raiz = new URL('../public', import.meta.url).pathname;
    const archivos = [];
    (function recorrer(dir) {
      for (const nombre of readdirSync(dir)) {
        const ruta = join(dir, nombre);
        if (statSync(ruta).isDirectory()) recorrer(ruta);
        else if (/\.(js|html)$/.test(nombre)) archivos.push(ruta);
      }
    })(raiz);
    assert.ok(archivos.length > 10);
    for (const ruta of archivos) {
      const texto = readFileSync(ruta, 'utf8').replace(/\/\/.*$/gm, '');
      assert.doesNotMatch(texto, /\.innerHTML\s*=|outerHTML\s*=|insertAdjacentHTML|document\.write/, ruta);
      if (ruta.endsWith('.html')) {
        assert.doesNotMatch(texto, /<script(?![^>]*\bsrc=)[^>]*>/, `script inline en ${ruta}`);
        assert.doesNotMatch(texto, /\son[a-z]+=["']/, `manejador inline en ${ruta}`);
      }
    }
  });
});

describe('seguridad en producción', () => {
  let env;
  before(() => {
    env = crearEntorno({
      NODE_ENV: 'production',
      LOG_LEVEL: 'silent',
      PUBLIC_URL: 'https://posada.example.com',
      OWNER_PASSWORD: 'Una-Clave-De-Produccion-2026',
      JWT_SECRET: 'otro-secreto-de-produccion-con-mas-de-32-caracteres',
    });
  });
  after(() => env.cerrar());

  test('cookie de sesión httpOnly, secure y SameSite=Lax; HSTS activo', async () => {
    const res = await request(env.app)
      .post('/api/auth/login')
      .send({ usuario: 'dueno', password: 'Una-Clave-De-Produccion-2026' })
      .expect(200);
    const cookie = res.headers['set-cookie'][0];
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Secure/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Max-Age=43200/);
    assert.match(res.headers['strict-transport-security'], /max-age=/);
    assert.match(res.headers['content-security-policy'], /upgrade-insecure-requests/);
  });

  test('los errores inesperados no filtran detalles ni stack trace', async () => {
    // Una falla interna real: cerrar la BD por debajo y pedir algo que la use.
    const { db } = env;
    const original = db.prepare.bind(db);
    db.prepare = () => {
      throw new Error('detalle interno secreto');
    };
    try {
      const r = await request(env.app).get('/api/publico/contacto').expect(500);
      assert.equal(r.body.codigo, 'ERROR_INTERNO');
      assert.equal(r.body.stack, undefined);
      assert.doesNotMatch(JSON.stringify(r.body), /secreto|at /);
    } finally {
      db.prepare = original;
    }
  });

  test('en producción no arranca con los valores de ejemplo', async () => {
    const { cargarConfig } = await import('../src/config.js');
    assert.throws(
      () =>
        cargarConfig({
          NODE_ENV: 'production',
          JWT_SECRET: 'cambia-esto-por-una-cadena-larga-y-aleatoria',
          OWNER_USUARIO: 'dueno',
          OWNER_PASSWORD: 'cambia-esto',
        }),
      /valor de ejemplo/,
    );
  });
});
