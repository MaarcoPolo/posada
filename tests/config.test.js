import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { cargarConfig } from '../src/config.js';
import { crearEntorno } from './helpers.js';

const BASE = { JWT_SECRET: 'x'.repeat(40), OWNER_USUARIO: 'dueno', OWNER_PASSWORD: 'Dueno-Secreto-123' };

test('no arranca si JWT_SECRET tiene menos de 32 caracteres', () => {
  assert.throws(() => cargarConfig({ ...BASE, JWT_SECRET: 'corto' }), /JWT_SECRET/);
});

test('no arranca si faltan los datos del dueño', () => {
  assert.throws(() => cargarConfig({ JWT_SECRET: BASE.JWT_SECRET }), /OWNER_USUARIO|OWNER_PASSWORD/);
});

test('en producción no acepta los valores de ejemplo de .env.example', () => {
  assert.throws(
    () => cargarConfig({ ...BASE, NODE_ENV: 'production', JWT_SECRET: 'cambia-esto-por-una-cadena-larga-y-aleatoria' }),
    /valor de ejemplo/,
  );
});

test('/health responde ok y la app envía cabeceras de seguridad', async () => {
  const env = crearEntorno();
  try {
    const res = await request(env.app).get('/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
    const csp = res.headers['content-security-policy'];
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.ok(!csp.includes('unsafe-inline'));
    assert.equal(res.headers['x-powered-by'], undefined);
  } finally {
    env.cerrar();
  }
});

test('el dueño se crea una sola vez aunque se vuelva a sembrar', async () => {
  const env = crearEntorno();
  try {
    const { sembrarOwner } = await import('../src/db/seed-owner.js');
    assert.equal(sembrarOwner(env.db, env.config, env.logger), false);
    assert.equal(env.db.prepare("SELECT COUNT(*) n FROM usuarios WHERE rol = 'owner'").get().n, 1);
  } finally {
    env.cerrar();
  }
});

test('las páginas se sirven sin redirección y los archivos de servidor no son públicos', async () => {
  const env = crearEntorno();
  try {
    for (const ruta of ['/', '/admin', '/owner']) {
      const res = await request(env.app).get(ruta);
      assert.equal(res.status, 200, ruta);
      assert.match(res.headers['content-type'], /text\/html/);
    }
    assert.equal((await request(env.app).get('/vendor/fonts/nunito/nunito-latin-700-normal.woff2')).status, 200);
    assert.equal((await request(env.app).get('/../src/config.js')).status, 404);
    assert.equal((await request(env.app).get('/api/no-existe')).status, 404);
  } finally {
    env.cerrar();
  }
});
