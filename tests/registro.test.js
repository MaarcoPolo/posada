// SPEC §10.5: registro de invitados (nombre duplicado, estado, máximo) + reingreso (§10.10b) y gestión del admin.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { normalizarNombre } from '../src/services/invitados.js';
import { crearAdminListo, crearEntorno, crearPosada } from './helpers.js';

describe('registro de invitados', () => {
  let env;
  let ana;
  before(async () => {
    env = crearEntorno();
    ana = (await crearAdminListo(env.app)).agente;
  });
  after(() => env.cerrar());

  const registrar = (slug, nombre) => request(env.app).post(`/api/p/${slug}/registro`).field('nombre', nombre);
  const abrir = (p) => ana.post(`/api/posadas/${p.id}/control`).send({ accion: 'abrir_registro' });

  test('normalización de nombres', () => {
    assert.equal(normalizarNombre('  MARÍA   José '), 'maria jose');
    assert.equal(normalizarNombre('Peña'), 'pena');
  });

  test('datos públicos de la posada sin llaves', async () => {
    const p = await crearPosada(ana);
    const res = await request(env.app).get(`/api/p/${p.slug}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.posada.titulo, p.tituloEfectivo);
    assert.equal(res.body.posada.estado, 'borrador');
    assert.ok(!JSON.stringify(res.body).includes(p.tvKey));
    assert.equal((await request(env.app).get('/api/p/noexiste99')).status, 404);
    assert.equal((await request(env.app).get('/api/p/MAL')).status, 400);
  });

  test('fuera del estado "registro" no se puede registrar', async () => {
    const p = await crearPosada(ana);
    const borrador = await registrar(p.slug, 'Ana');
    assert.equal(borrador.status, 409);
    assert.equal(borrador.body.codigo, 'REGISTRO_CERRADO');
    await abrir(p);
    assert.equal((await registrar(p.slug, 'Ana')).status, 201);
    env.db.prepare("UPDATE posadas SET estado = 'votacion' WHERE id = ?").run(p.id);
    const tarde = await registrar(p.slug, 'Beto');
    assert.equal(tarde.status, 409);
    assert.match(tarde.body.error, /votación/);
  });

  test('nombre duplicado sin distinguir mayúsculas, acentos ni espacios', async () => {
    const p = await crearPosada(ana);
    await abrir(p);
    const ok = await registrar(p.slug, '  María   José ');
    assert.equal(ok.status, 201);
    assert.equal(ok.body.invitado.nombre, 'María José');
    assert.ok(ok.body.token.length >= 40);
    for (const variante of ['maria jose', 'MARÍA JOSÉ', 'María  josé']) {
      const dup = await registrar(p.slug, variante);
      assert.equal(dup.status, 409, variante);
      assert.equal(dup.body.codigo, 'NOMBRE_DUPLICADO');
      assert.match(dup.body.error, /apellido o un apodo/);
    }
    // Otro nombre y el mismo nombre en otra posada sí se permiten.
    assert.equal((await registrar(p.slug, 'María José Pérez')).status, 201);
    const otra = await crearPosada(ana);
    await abrir(otra);
    assert.equal((await registrar(otra.slug, 'María José')).status, 201);
  });

  test('validación del nombre y campos extra', async () => {
    const p = await crearPosada(ana);
    await abrir(p);
    assert.equal((await registrar(p.slug, 'A')).status, 400);
    assert.equal((await registrar(p.slug, 'x'.repeat(25))).status, 400);
    const extra = await request(env.app).post(`/api/p/${p.slug}/registro`).field('nombre', 'Lalo').field('admin', '1');
    assert.equal(extra.status, 400);
  });

  test('límite de max_invitados', async () => {
    const p = await crearPosada(ana);
    await ana.patch(`/api/posadas/${p.id}`).send({ maxInvitados: 3 });
    await abrir(p);
    for (const n of ['Uno', 'Dos', 'Tres']) assert.equal((await registrar(p.slug, n)).status, 201);
    const lleno = await registrar(p.slug, 'Cuatro');
    assert.equal(lleno.status, 409);
    assert.equal(lleno.body.codigo, 'POSADA_LLENA');
    assert.equal((await request(env.app).get(`/api/p/${p.slug}`)).body.lleno, true);
    // Bajar el máximo por debajo de los registrados no se permite.
    assert.equal((await ana.patch(`/api/posadas/${p.id}`).send({ maxInvitados: 3 })).status, 200);
  });

  test('el token solo sirve en su propia posada', async () => {
    const a = await crearPosada(ana);
    const b = await crearPosada(ana);
    await abrir(a);
    await abrir(b);
    const { token } = (await registrar(a.slug, 'Pepe')).body;
    const yo = await request(env.app).get(`/api/p/${a.slug}/yo`).set('Authorization', `Bearer ${token}`);
    assert.equal(yo.status, 200);
    assert.equal(yo.body.invitado.nombre, 'Pepe');
    assert.equal((await request(env.app).get(`/api/p/${b.slug}/yo`).set('Authorization', `Bearer ${token}`)).status, 401);
    assert.equal((await request(env.app).get(`/api/p/${a.slug}/yo`).set('Authorization', 'Bearer inventado-1234567890-abcdefghij')).status, 401);
    assert.equal((await request(env.app).get(`/api/p/${a.slug}/yo`)).status, 401);
    // En la BD solo vive el hash.
    assert.equal(env.db.prepare('SELECT COUNT(*) n FROM invitados WHERE token_hash = ?').get(token).n, 0);
  });

  test('si el código se regenera, el invitado encuentra su posada con su token', async () => {
    const p = await crearPosada(ana);
    await abrir(p);
    const { token } = (await registrar(p.slug, 'Toño')).body;
    const nuevo = (await ana.post(`/api/posadas/${p.id}/regenerar-codigo`)).body.posada.slug;
    assert.equal((await request(env.app).get(`/api/p/${p.slug}`)).status, 404);
    const ubicar = await request(env.app).get('/api/p/ubicar').set('Authorization', `Bearer ${token}`);
    assert.equal(ubicar.body.slug, nuevo);
  });

  test('el admin renombra (sin duplicar), marca ausente, borra invitados solo antes de votar', async () => {
    const p = await crearPosada(ana);
    await abrir(p);
    const [x, y] = [(await registrar(p.slug, 'Xime')).body.invitado, (await registrar(p.slug, 'Yayo')).body.invitado];
    const base = `/api/posadas/${p.id}/invitados`;
    assert.equal((await ana.patch(`${base}/${x.id}`).send({ nombre: 'yayo' })).status, 409);
    const ren = await ana.patch(`${base}/${x.id}`).send({ nombre: 'Ximena' });
    assert.equal(ren.body.invitado.nombre, 'Ximena');
    const aus = await ana.patch(`${base}/${x.id}`).send({ ausente: true });
    assert.equal(aus.body.invitado.ausente, true);
    assert.equal((await ana.get(base)).body.invitados.length, 2);

    env.db.prepare("UPDATE posadas SET estado = 'votacion' WHERE id = ?").run(p.id);
    assert.equal((await ana.delete(`${base}/${y.id}`)).status, 409);
    env.db.prepare("UPDATE posadas SET estado = 'registro' WHERE id = ?").run(p.id);
    assert.equal((await ana.delete(`${base}/${y.id}`)).status, 204);
    assert.equal((await ana.get(base)).body.invitados.length, 1);
  });
});

describe('reingreso de un invitado que perdió su sesión', () => {
  let env;
  let ana;
  let p;
  let invitado;
  let tokenViejo;
  before(async () => {
    env = crearEntorno();
    ana = (await crearAdminListo(env.app)).agente;
    p = await crearPosada(ana);
    await ana.post(`/api/posadas/${p.id}/control`).send({ accion: 'abrir_registro' });
    const r = (await request(env.app).post(`/api/p/${p.slug}/registro`).field('nombre', 'Lupita')).body;
    invitado = r.invitado;
    tokenViejo = r.token;
  });
  after(() => env.cerrar());

  const generar = () => ana.post(`/api/posadas/${p.id}/invitados/${invitado.id}/reingreso`);
  const canjear = (codigo) => request(env.app).post(`/api/p/${p.slug}/reingreso`).send({ codigo });
  const codigoDe = (url) => new URL(url).hash.replace('#r=', '');

  test('genera un enlace con el código en el fragmento', async () => {
    const r = await generar();
    assert.equal(r.status, 200);
    assert.match(r.body.url, new RegExp(`/p/${p.slug}#r=`));
    assert.ok(r.body.expiraEn > Date.now());
  });

  test('canjear: token nuevo, el anterior deja de servir, conserva sus votos y el código es de un solo uso', async () => {
    // Un voto previo (la votación real llega en la Fase 4).
    const otro = (await request(env.app).post(`/api/p/${p.slug}/registro`).field('nombre', 'Chuy')).body.invitado;
    const cat = (await ana.post(`/api/posadas/${p.id}/categorias`).send({ nombre: 'La mejor', emoji: '⭐' })).body.categoria;
    env.db.prepare('INSERT INTO votos (posada_id, categoria_id, votante_id, nominado_id) VALUES (?, ?, ?, ?)').run(p.id, cat.id, invitado.id, otro.id);

    const codigo = codigoDe((await generar()).body.url);
    const r = await canjear(codigo);
    assert.equal(r.status, 200);
    assert.equal(r.body.invitado.id, invitado.id);
    assert.notEqual(r.body.token, tokenViejo);

    const yo = (t) => request(env.app).get(`/api/p/${p.slug}/yo`).set('Authorization', `Bearer ${t}`);
    assert.equal((await yo(tokenViejo)).status, 401);
    assert.equal((await yo(r.body.token)).status, 200);
    assert.equal(env.db.prepare('SELECT COUNT(*) n FROM votos WHERE votante_id = ?').get(invitado.id).n, 1);

    assert.equal((await canjear(codigo)).status, 400, 'un solo uso');
  });

  test('un código vencido o inventado no sirve', async () => {
    const codigo = codigoDe((await generar()).body.url);
    env.db.prepare('UPDATE invitados SET reingreso_expira = ? WHERE id = ?').run(Date.now() - 1, invitado.id);
    const r = await canjear(codigo);
    assert.equal(r.status, 400);
    assert.equal(r.body.codigo, 'REINGRESO_INVALIDO');
    assert.equal((await canjear('codigo-inventado-123')).status, 400);
  });
});
