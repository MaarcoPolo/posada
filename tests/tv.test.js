// Código de 4 números para abrir la pantalla.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { migrar } from '../src/db/migrate.js';
import { conectar, crearAdminListo, crearEntorno, crearEntornoConServidor, crearPosada } from './helpers.js';

test('con el código la TV obtiene su acceso y se conecta', async () => {
  const env = await crearEntornoConServidor();
  try {
    const { agente } = await crearAdminListo(env.app);
    const p = await crearPosada(agente);
    const { body } = await request(env.app).post('/api/publico/tv').send({ codigo: p.tvCodigo });
    const { socket, snap } = await conectar(env.url, { rol: 'tv', ...body });
    assert.equal(snap.posada.slug, p.slug);
    assert.ok(!JSON.stringify(snap).includes('tvCodigo'));
    socket.close();
    assert.equal((await request(env.app).get('/tv')).status, 200);
    assert.equal((await request(env.app).get(`/tv/${p.tvCodigo}`)).status, 200);
  } finally {
    await env.cerrar();
  }
});

test('adivinar códigos se bloquea a los 10 errores; los aciertos no cuentan', async () => {
  const env = crearEntorno();
  try {
    const { agente } = await crearAdminListo(env.app);
    const p = await crearPosada(agente);
    const canjear = (codigo) => request(env.app).post('/api/publico/tv').send({ codigo });
    const malo = p.tvCodigo === '0000' ? '1111' : '0000';
    for (let i = 0; i < 12; i++) assert.equal((await canjear(p.tvCodigo)).status, 200);
    assert.equal((await canjear('12a4')).status, 400);
    for (let i = 0; i < 9; i++) assert.equal((await canjear(malo)).status, 404);
    assert.equal((await canjear(malo)).status, 429);
    assert.equal((await canjear(p.tvCodigo)).status, 429);
  } finally {
    env.cerrar();
  }
});

test('la migración da código a las posadas que ya existían, sin perder datos', () => {
  const db = new Database(':memory:');
  db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'));
  db.pragma('user_version = 1');
  db.exec(`INSERT INTO usuarios (id, rol, usuario, nombre, password_hash, debe_cambiar_password) VALUES (1, 'admin', 'ana', 'Ana', 'x', 1);
    INSERT INTO posadas (admin_id, slug, tv_key, nombre, anio) VALUES (1, 'a', 'k1', 'Una', 2026), (1, 'b', 'k2', 'Dos', 2026);`);
  assert.equal(migrar(db), 2);
  const filas = db.prepare('SELECT nombre, tv_key, tv_codigo FROM posadas ORDER BY id').all();
  assert.deepEqual(filas.map((f) => [f.nombre, f.tv_key]), [['Una', 'k1'], ['Dos', 'k2']]);
  assert.ok(filas.every((f) => /^\d{4}$/.test(f.tv_codigo)));
  assert.notEqual(filas[0].tv_codigo, filas[1].tv_codigo);
  db.close();
});
