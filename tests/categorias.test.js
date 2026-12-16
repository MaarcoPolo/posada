import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { crearAdminListo, crearEntorno, crearPosada } from './helpers.js';

describe('categorías', () => {
  let env;
  let ana;
  before(async () => {
    env = crearEntorno();
    ana = (await crearAdminListo(env.app)).agente;
  });
  after(() => env.cerrar());

  test('crear, editar, reordenar y borrar', async () => {
    const p = await crearPosada(ana);
    const base = `/api/posadas/${p.id}/categorias`;
    const a = (await ana.post(base).send({ nombre: 'Quien más bailó', emoji: '💃' })).body.categoria;
    const b = (await ana.post(base).send({ nombre: 'El mejor suéter', emoji: '🧶', descripcion: 'El más feo gana', timerSegundos: 120 })).body
      .categoria;
    const c = (await ana.post(base).send({ nombre: 'Santa del año', emoji: '🧑‍🎄' })).body.categoria;
    assert.equal(a.timerSegundos, 60, 'hereda el tiempo de la posada');
    assert.equal(b.timerSegundos, 120);
    assert.equal(a.estado, 'pendiente');
    assert.deepEqual([a.orden, b.orden, c.orden], [0, 1, 2]);

    const editada = await ana.patch(`${base}/${a.id}`).send({ nombre: 'Quien más bailó cumbia', timerSegundos: 120 });
    assert.equal(editada.body.categoria.nombre, 'Quien más bailó cumbia');

    const orden = await ana.put(`${base}/orden`).send({ ids: [c.id, a.id, b.id] });
    assert.deepEqual(
      orden.body.categorias.map((x) => x.id),
      [c.id, a.id, b.id],
    );
    // Un orden incompleto o con ids repetidos se rechaza.
    assert.equal((await ana.put(`${base}/orden`).send({ ids: [c.id, a.id] })).status, 400);
    assert.equal((await ana.put(`${base}/orden`).send({ ids: [c.id, c.id, b.id] })).status, 400);

    assert.equal((await ana.delete(`${base}/${b.id}`)).status, 204);
    assert.equal((await ana.get(base)).body.categorias.length, 2);
  });

  test('validaciones: un solo emoji, nombre y tiempo de 1 o 2 minutos', async () => {
    const p = await crearPosada(ana);
    const base = `/api/posadas/${p.id}/categorias`;
    const malos = [
      { nombre: 'Sin emoji', emoji: 'A' },
      { nombre: 'Dos emojis', emoji: '🎄🎅' },
      { nombre: 'Texto', emoji: 'hola' },
      { nombre: 'X', emoji: '🎄' },
      { nombre: 'Tiempo raro', emoji: '🎄', timerSegundos: 90 },
      { nombre: 'Sin tiempo', emoji: '🎄', timerSegundos: 0 },
      { nombre: 'Campo extra', emoji: '🎄', orden: 3 },
    ];
    for (const cuerpo of malos) assert.equal((await ana.post(base).send(cuerpo)).status, 400, JSON.stringify(cuerpo));
    for (const emoji of ['🇲🇽', '❄️', '🧑‍🎄', '⭐']) {
      assert.equal((await ana.post(base).send({ nombre: `Emoji ${emoji}`, emoji })).status, 201, emoji);
    }
  });

  test('máximo 30 categorías y sugerencias en lote', async () => {
    const p = await crearPosada(ana);
    const base = `/api/posadas/${p.id}/categorias`;
    const { sugerencias } = (await ana.get('/api/categorias/sugerencias')).body;
    assert.equal(sugerencias.length, 13);
    assert.ok(sugerencias.some((s) => s.nombre === 'El suéter navideño más feo'));

    const lote = await ana.post(`${base}/lote`).send({ categorias: sugerencias });
    assert.equal(lote.status, 201);
    assert.equal(lote.body.categorias.length, 13);

    const muchas = Array.from({ length: 18 }, (_, i) => ({ nombre: `Categoría ${i + 1}`, emoji: '⭐' }));
    assert.equal((await ana.post(`${base}/lote`).send({ categorias: muchas })).status, 400);
    assert.equal((await ana.post(`${base}/lote`).send({ categorias: muchas.slice(0, 17) })).status, 201);
    assert.equal((await ana.post(base).send({ nombre: 'La 31', emoji: '⭐' })).status, 400);
  });

  test('durante la votación solo se cambia el tiempo de las categorías pendientes', async () => {
    const p = await crearPosada(ana);
    const base = `/api/posadas/${p.id}/categorias`;
    const [a, b] = (
      await ana.post(`${base}/lote`).send({
        categorias: [
          { nombre: 'Primera', emoji: '🥇' },
          { nombre: 'Segunda', emoji: '🥈' },
        ],
      })
    ).body.categorias;
    env.db.prepare("UPDATE posadas SET estado = 'votacion' WHERE id = ?").run(p.id);
    env.db.prepare("UPDATE categorias SET estado = 'votando' WHERE id = ?").run(a.id);

    assert.equal((await ana.patch(`${base}/${b.id}`).send({ timerSegundos: 120 })).status, 200);
    assert.equal((await ana.patch(`${base}/${b.id}`).send({ nombre: 'Otra' })).status, 409);
    assert.equal((await ana.patch(`${base}/${a.id}`).send({ timerSegundos: 120 })).status, 409);
    assert.equal((await ana.post(base).send({ nombre: 'Nueva', emoji: '🎄' })).status, 409);
    assert.equal((await ana.delete(`${base}/${b.id}`)).status, 409);
    assert.equal((await ana.put(`${base}/orden`).send({ ids: [b.id, a.id] })).status, 409);
  });
});
