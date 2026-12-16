// Ceremonia (§10.12): la secuencia se congela, se retoma en el mismo paso, límites de anterior/siguiente,
// modo automático, final y "Tus premios".
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { leerCeremonia, recuperarCeremonias } from '../src/services/ceremonia.js';
import { snapshotBase } from '../src/services/snapshot.js';
import { conectar, crearAdminListo, crearEntornoConServidor, crearPosada, esperar, registrarInvitados } from './helpers.js';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

describe('ceremonia', () => {
  let env;
  let admin;
  const abiertos = [];

  before(async () => {
    // Coreografía acelerada: el modo automático avanza en milisegundos.
    env = await crearEntornoConServidor({}, { tiempos: { transicionMs: 0, difusionMs: 0, ceremoniaFactor: 0.005 } });
    admin = (await crearAdminListo(env.app)).agente;
  });
  after(async () => {
    for (const s of abiertos) s.close();
    await env.cerrar();
  });

  /**
   * Posada con 4 invitados y 2 categorías que llega a ceremonia con votos conocidos:
   *  Cat 1: Beto 2, Caro 1 · Cat 2: Ana 2, Beto 1 → General: Beto 3, Ana 2, Caro 1.
   */
  async function hastaCeremonia() {
    const posada = await crearPosada(admin, { nombre: `Posada ${Math.random().toString(36).slice(2, 7)}` });
    await admin
      .post(`/api/posadas/${posada.id}/categorias/lote`)
      .send({ categorias: [{ nombre: 'El suéter más feo', emoji: '🧶' }, { nombre: 'Quien más bailó', emoji: '💃' }] })
      .expect(201);
    const regs = await registrarInvitados(env.app, admin, posada, ['Ana', 'Beto', 'Caro', 'Dani']);
    const [ana, beto, caro, dani] = regs.map((r) => r.invitado);
    const control = (accion, extra = {}) => admin.post(`/api/posadas/${posada.id}/control`).send({ accion, ...extra });
    await control('iniciar_votacion').expect(200);

    const votar = (votante, nominado) => {
      const c = env.db.prepare("SELECT id FROM categorias WHERE posada_id = ? AND estado = 'votando'").get(posada.id);
      env.db
        .prepare('INSERT INTO votos (posada_id, categoria_id, votante_id, nominado_id) VALUES (?, ?, ?, ?)')
        .run(posada.id, c.id, votante.id, nominado.id);
    };
    votar(ana, beto);
    votar(caro, beto);
    votar(dani, caro);
    await control('forzar_cierre').expect(200);
    votar(beto, ana);
    votar(caro, ana);
    votar(dani, beto);
    await control('forzar_cierre').expect(200);
    const p = () => env.db.prepare('SELECT * FROM posadas WHERE id = ?').get(posada.id);
    assert.equal(p().estado, 'ceremonia');
    return { posada, regs, ana, beto, caro, dani, control, p };
  }

  test('al terminar la votación se congela la secuencia de pasos', async () => {
    const e = await hastaCeremonia();
    const c = leerCeremonia(e.p());
    const tipos = c.pasos.map((x) => (x.tipo === 'podio' ? `${x.ambito}:podio${x.posicion}` : `${x.ambito ?? ''}:${x.tipo}`));
    assert.deepEqual(tipos, [
      ':apertura',
      'categoria:intro',
      'categoria:podio2',
      'categoria:podio1',
      'categoria:intro',
      'categoria:podio2',
      'categoria:podio1',
      'general:intro',
      'general:podio3',
      'general:podio2',
      'general:podio1',
    ]);
    const campeon = c.pasos.at(-1);
    assert.deepEqual(
      campeon.lugares.map((l) => [l.nombre, l.votos]),
      [['Beto', 3]],
    );
    // El paso del 1.er lugar del general trae el podio acumulado (3.º, 2.º y 1.º).
    assert.deepEqual(
      campeon.podio.map((l) => l.nombre),
      ['Caro', 'Ana', 'Beto'],
    );

    // Cambios posteriores en la BD no alteran lo congelado.
    const antes = e.p().ceremonia_pasos;
    env.db.prepare("UPDATE invitados SET nombre = 'Otro Nombre' WHERE id = ?").run(e.beto.id);
    const cat = env.db.prepare('SELECT id FROM categorias WHERE posada_id = ? ORDER BY orden LIMIT 1').get(e.posada.id);
    env.db.prepare('INSERT INTO votos (posada_id, categoria_id, votante_id, nominado_id) VALUES (?, ?, ?, ?)').run(e.posada.id, cat.id, e.beto.id, e.caro.id);
    assert.equal(e.p().ceremonia_pasos, antes);
    // Y por la API tampoco se puede renombrar ya.
    await admin.patch(`/api/posadas/${e.posada.id}/invitados/${e.ana.id}`).send({ nombre: 'Anita' }).expect(409);
  });

  test('siguiente/anterior respetan los límites y el paso se retoma tras reiniciar', async () => {
    const e = await hastaCeremonia();
    const total = leerCeremonia(e.p()).pasos.length;
    const r = await e.control('ceremonia_anterior').expect(409);
    assert.equal(r.body.codigo, 'PRIMER_PASO');

    for (let i = 1; i < total; i++) await e.control('ceremonia_siguiente').expect(200);
    const ultimo = await e.control('ceremonia_siguiente').expect(409);
    assert.equal(ultimo.body.codigo, 'ULTIMO_PASO');
    await e.control('ceremonia_anterior').expect(200);
    await e.control('ceremonia_anterior').expect(200);
    assert.equal(e.p().ceremonia_paso, total - 3);

    // "Reinicio": el paso vive en la BD y el snapshot lo reconstruye igual.
    const snap = snapshotBase(env.ctx, e.posada.id);
    assert.equal(snap.ceremonia.paso, total - 3);
    assert.equal(snap.ceremonia.total, total);
    assert.equal(snap.ceremonia.actual.tipo, 'podio');
    assert.equal(snap.ceremonia.actual.posicion, 3);
    // El snapshot solo trae el paso actual y una etiqueta sin nombres del siguiente.
    assert.equal(typeof snap.ceremonia.siguiente, 'string');
    assert.ok(!JSON.stringify(snap.ceremonia).includes('"pasos"'));
  });

  test('la TV recibe cada paso ya resuelto y las fotos quitadas no aparecen', async () => {
    const e = await hastaCeremonia();
    const tvKey = e.p().tv_key;
    const { socket: tv } = await conectar(env.url, { rol: 'tv', slug: e.posada.slug, key: tvKey });
    abiertos.push(tv);
    // Beto tiene foto falsa en la BD y luego el admin la quita.
    env.db.prepare("UPDATE invitados SET foto_archivo = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp' WHERE id = ?").run(e.beto.id);
    const llega = esperar(tv, 'ceremonia:paso');
    await e.control('ceremonia_siguiente').expect(200);
    const paso = await llega;
    assert.equal(paso.paso, 1);
    assert.equal(paso.direccion, 'adelante');
    assert.equal(paso.actual.tipo, 'intro');

    await e.control('ceremonia_siguiente').expect(200);
    await e.control('ceremonia_siguiente').expect(200);
    let snap = snapshotBase(env.ctx, e.posada.id);
    const beto = snap.ceremonia.actual.lugares.find((l) => l.id === e.beto.id);
    assert.equal(beto.foto, '/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp');
    env.db.prepare('UPDATE invitados SET foto_archivo = NULL WHERE id = ?').run(e.beto.id);
    snap = snapshotBase(env.ctx, e.posada.id);
    assert.equal(snap.ceremonia.actual.lugares.find((l) => l.id === e.beto.id).foto, null);
  });

  test('modo automático: avanza solo, se retoma tras reiniciar y al final termina la posada', async () => {
    const e = await hastaCeremonia();
    await e.control('ceremonia_auto', { activo: true, segundos: 3 }).expect(200);
    await e.control('ceremonia_auto', { activo: true, segundos: 90 }).expect(400);
    await espera(150);
    const avanzado = e.p().ceremonia_paso;
    assert.ok(avanzado >= 1, `debió avanzar (paso ${avanzado})`);

    // Reinicio simulado: se pierden los timers y se recuperan al arrancar.
    env.ctx.timers.detenerTodo();
    const quieto = e.p().ceremonia_paso;
    await espera(120);
    assert.equal(e.p().ceremonia_paso, quieto);
    assert.ok(recuperarCeremonias(env.ctx) >= 1);
    // Llega solo hasta el final y finaliza.
    for (let i = 0; i < 60 && e.p().estado !== 'finalizada'; i++) await espera(50);
    assert.equal(e.p().estado, 'finalizada');
  });

  test('finalizar: resumen con ganadores, "Tus premios" y nada más se puede controlar', async () => {
    const e = await hastaCeremonia();
    const anon = request(env.app);
    const tokenBeto = e.regs[1].token;
    const antes = await anon.get(`/api/p/${e.posada.slug}/mis-premios`).set('authorization', `Bearer ${tokenBeto}`).expect(409);
    assert.equal(antes.body.codigo, 'AUN_NO_TERMINA');

    await e.control('finalizar').expect(200);
    assert.equal(e.p().estado, 'finalizada');
    await e.control('ceremonia_siguiente').expect(409);

    const snap = snapshotBase(env.ctx, e.posada.id);
    assert.equal(snap.ceremonia, null);
    assert.deepEqual(
      snap.final.categorias.map((c) => [c.categoria.nombre, c.ganadores.map((g) => g.nombre)]),
      [
        ['El suéter más feo', ['Beto']],
        ['Quien más bailó', ['Ana']],
      ],
    );
    assert.deepEqual(
      snap.final.campeones.map((g) => g.nombre),
      ['Beto'],
    );

    const premios = await anon.get(`/api/p/${e.posada.slug}/mis-premios`).set('authorization', `Bearer ${tokenBeto}`).expect(200);
    assert.deepEqual(premios.body, {
      premios: [
        { categoria: { nombre: 'El suéter más feo', emoji: '🧶' }, posicion: 1, votos: 2 },
        { categoria: { nombre: 'Quien más bailó', emoji: '💃' }, posicion: 2, votos: 1 },
      ],
      general: { posicion: 1, votos: 3 },
    });
    const dani = await anon.get(`/api/p/${e.posada.slug}/mis-premios`).set('authorization', `Bearer ${e.regs[3].token}`).expect(200);
    assert.deepEqual(dani.body, { premios: [], general: null });
    await anon.get(`/api/p/${e.posada.slug}/mis-premios`).expect(401);
  });
});
