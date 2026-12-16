// Votación (§10.7, 10.8, 10.9, 10.10, 10.13): inicio, reglas del voto, quórum, temporizador y privacidad.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { recuperarTimers } from '../src/services/votacion.js';
import {
  conectar,
  cookieDe,
  crearAdminListo,
  crearEntornoConServidor,
  crearPosada,
  esperar,
  registrarInvitados,
} from './helpers.js';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Emite "votar" y resuelve con el ack. */
function votarCon(socket, datos) {
  return new Promise((resolve) => socket.emit('votar', datos, resolve));
}

/** Prepara un entorno con un admin; escenario() crea posadas listas para votar. */
async function preparar(tiempos) {
  const env = await crearEntornoConServidor({}, { tiempos });
  const a = await crearAdminListo(env.app);
  const cookie = await cookieDe(env.app, a.admin.usuario, a.password);
  const abiertos = [];

  async function escenario({ nombres = ['Ana', 'Beto', 'Caro'], categorias = 2, datos = {} } = {}) {
    const posada = await crearPosada(a.agente, { nombre: `Posada ${Math.random().toString(36).slice(2, 7)}` });
    if (Object.keys(datos).length) await a.agente.patch(`/api/posadas/${posada.id}`).send(datos).expect(200);
    if (categorias) {
      await a.agente
        .post(`/api/posadas/${posada.id}/categorias/lote`)
        .send({
          categorias: Array.from({ length: categorias }, (_, i) => ({ nombre: `Categoría ${i + 1}`, emoji: '🎄' })),
        })
        .expect(201);
    }
    const registrados = await registrarInvitados(env.app, a.agente, posada, nombres);
    const sockets = [];
    for (const r of registrados) {
      const { socket } = await conectar(env.url, { rol: 'invitado', slug: posada.slug, token: r.token });
      abiertos.push(socket);
      sockets.push(socket);
    }
    const control = (accion) => a.agente.post(`/api/posadas/${posada.id}/control`).send({ accion });
    const categoriaActual = () =>
      env.db.prepare("SELECT * FROM categorias WHERE posada_id = ? AND estado = 'votando'").get(posada.id);
    const estado = () => env.db.prepare('SELECT estado FROM posadas WHERE id = ?').get(posada.id).estado;
    return { posada, invitados: registrados.map((r) => r.invitado), sockets, control, categoriaActual, estado };
  }

  async function conectarExtra(auth, opciones) {
    const r = await conectar(env.url, auth, opciones);
    abiertos.push(r.socket);
    return r;
  }

  return {
    env,
    admin: a,
    cookie,
    escenario,
    conectarExtra,
    async cerrar() {
      for (const s of abiertos) s.close();
      await env.cerrar();
    },
  };
}

describe('votación: inicio y reglas del voto', () => {
  let t;
  before(async () => {
    t = await preparar({ transicionMs: 0, difusionMs: 0 });
  });
  after(() => t.cerrar());

  test('no se puede iniciar con menos de 3 invitados ni sin categorías (§10.7)', async () => {
    const pocos = await t.escenario({ nombres: ['Ana', 'Beto'] });
    const r1 = await pocos.control('iniciar_votacion').expect(409);
    assert.equal(r1.body.codigo, 'FALTAN_INVITADOS');

    const sinCategorias = await t.escenario({ categorias: 0 });
    const r2 = await sinCategorias.control('iniciar_votacion').expect(409);
    assert.equal(r2.body.codigo, 'FALTAN_CATEGORIAS');
    assert.equal(sinCategorias.estado(), 'registro');
  });

  test('iniciar cierra el registro y abre la primera categoría', async () => {
    const e = await t.escenario();
    const r = await e.control('iniciar_votacion').expect(200);
    assert.equal(r.body.posada.estado, 'votacion');
    const c = e.categoriaActual();
    assert.equal(c.nombre, 'Categoría 1');
    assert.ok(c.cierra_en - c.abierta_en === 60_000);

    const tarde = await request(t.env.app).post(`/api/p/${e.posada.slug}/registro`).field('nombre', 'Llegó Tarde');
    assert.equal(tarde.status, 409);
    assert.equal(tarde.body.codigo, 'REGISTRO_CERRADO');
    await e.control('iniciar_votacion').expect(409);
  });

  test('reglas del voto: doble voto, autovoto, categoría no activa, nominado ajeno (§10.8)', async () => {
    const e = await t.escenario({ nombres: ['Ana', 'Beto', 'Caro', 'Dani'] });
    const otra = await t.escenario({ nombres: ['Xime', 'Yayo', 'Zoe'] });
    await e.control('iniciar_votacion').expect(200);
    const [ana, beto] = e.invitados;
    const c = e.categoriaActual();
    const pendiente = t.env.db
      .prepare("SELECT id FROM categorias WHERE posada_id = ? AND estado = 'pendiente'")
      .get(e.posada.id);

    // Autovoto bloqueado (desactivado por defecto).
    let ack = await votarCon(e.sockets[0], { categoriaId: c.id, nominadoId: ana.id });
    assert.equal(ack.codigo, 'AUTOVOTO');
    // Categoría que no es la activa.
    ack = await votarCon(e.sockets[0], { categoriaId: pendiente.id, nominadoId: beto.id });
    assert.equal(ack.codigo, 'CATEGORIA_NO_ACTIVA');
    // Nominado de otra posada (cada socket tiene su límite de 5 votos por segundo).
    ack = await votarCon(e.sockets[1], { categoriaId: c.id, nominadoId: otra.invitados[0].id });
    assert.equal(ack.codigo, 'NOMINADO_INVALIDO');
    // Datos con forma inválida o campos extra.
    ack = await votarCon(e.sockets[1], { categoriaId: c.id, nominadoId: beto.id, extra: 1 });
    assert.equal(ack.codigo, 'DATOS_INVALIDOS');
    // Voto válido y luego doble voto.
    ack = await votarCon(e.sockets[2], { categoriaId: c.id, nominadoId: beto.id });
    assert.deepEqual(ack, { ok: true });
    ack = await votarCon(e.sockets[2], { categoriaId: c.id, nominadoId: ana.id });
    assert.equal(ack.codigo, 'YA_VOTASTE');
    const votos = t.env.db.prepare('SELECT COUNT(*) n FROM votos WHERE categoria_id = ?').get(c.id).n;
    assert.equal(votos, 1);
  });

  test('el evento votar tiene límite de 5 por segundo por socket', async () => {
    const e = await t.escenario();
    await e.control('iniciar_votacion').expect(200);
    const c = e.categoriaActual();
    const acks = await Promise.all(
      Array.from({ length: 7 }, () => votarCon(e.sockets[0], { categoriaId: c.id, nominadoId: e.invitados[1].id })),
    );
    assert.equal(acks.filter((a) => a.ok).length, 1);
    assert.equal(acks.filter((a) => a.codigo === 'DEMASIADO_RAPIDO').length, 2);
  });

  test('un token de otra posada no entra a la sala ni vota', async () => {
    const e = await t.escenario();
    const otra = await t.escenario();
    // Handshake con el slug de una posada y el token de un invitado de otra: rechazado.
    const res = await request(t.env.app).post(`/api/p/${otra.posada.slug}/registro`).field('nombre', 'Intrusa');
    assert.equal(res.status, 201);
    await assert.rejects(
      () => conectar(t.env.url, { rol: 'invitado', slug: e.posada.slug, token: res.body.token }),
      /NO_AUTORIZADO/,
    );
  });

  test('con autovoto permitido sí se puede votar por uno mismo', async () => {
    const e = await t.escenario({ datos: { permitirAutovoto: true } });
    await e.control('iniciar_votacion').expect(200);
    const ack = await votarCon(e.sockets[0], { categoriaId: e.categoriaActual().id, nominadoId: e.invitados[0].id });
    assert.deepEqual(ack, { ok: true });
  });

  test('cierre automático con el último del quórum y avance a la siguiente; ausentes no cuentan (§10.9)', async () => {
    const e = await t.escenario({ nombres: ['Ana', 'Beto', 'Caro', 'Dani'] });
    await e.control('iniciar_votacion').expect(200);
    const [ana, beto, , dani] = e.invitados;
    // Dani se fue a su casa.
    await t.admin.agente.patch(`/api/posadas/${e.posada.id}/invitados/${dani.id}`).send({ ausente: true }).expect(200);

    const c1 = e.categoriaActual();
    const transicion = esperar(e.sockets[0], 'categoria:transicion');
    await votarCon(e.sockets[0], { categoriaId: c1.id, nominadoId: beto.id });
    await votarCon(e.sockets[1], { categoriaId: c1.id, nominadoId: ana.id });
    assert.equal(e.categoriaActual().id, c1.id, 'falta Caro: sigue abierta');
    await votarCon(e.sockets[2], { categoriaId: c1.id, nominadoId: ana.id });

    const datos = await transicion;
    assert.equal(datos.anterior.id, c1.id);
    assert.equal(datos.anterior.cierreMotivo, 'todos');
    const cerrada = t.env.db.prepare('SELECT * FROM categorias WHERE id = ?').get(c1.id);
    assert.equal(cerrada.estado, 'cerrada');
    assert.equal(cerrada.cierre_motivo, 'todos');
    const c2 = e.categoriaActual();
    assert.equal(c2.nombre, 'Categoría 2');

    // Marcar como ausente al último que falta también cierra (cierre idempotente).
    await votarCon(e.sockets[0], { categoriaId: c2.id, nominadoId: beto.id });
    await votarCon(e.sockets[1], { categoriaId: c2.id, nominadoId: ana.id });
    await t.admin.agente
      .patch(`/api/posadas/${e.posada.id}/invitados/${e.invitados[2].id}`)
      .send({ ausente: true })
      .expect(200);
    assert.equal(e.estado(), 'ceremonia', 'era la última categoría');
    const c2Final = t.env.db.prepare('SELECT * FROM categorias WHERE id = ?').get(c2.id);
    assert.equal(c2Final.cierre_motivo, 'todos');
  });

  test('si un ausente vota, vuelve al quórum', async () => {
    const e = await t.escenario();
    await e.control('iniciar_votacion').expect(200);
    const [ana, beto] = e.invitados;
    await t.admin.agente.patch(`/api/posadas/${e.posada.id}/invitados/${ana.id}`).send({ ausente: true }).expect(200);
    await votarCon(e.sockets[0], { categoriaId: e.categoriaActual().id, nominadoId: beto.id });
    assert.equal(t.env.db.prepare('SELECT ausente FROM invitados WHERE id = ?').get(ana.id).ausente, 0);
  });

  test('forzar cierre y omitir categoría (los votos de la omitida se descartan)', async () => {
    const e = await t.escenario({ categorias: 3 });
    await e.control('iniciar_votacion').expect(200);
    const c1 = e.categoriaActual();
    await votarCon(e.sockets[0], { categoriaId: c1.id, nominadoId: e.invitados[1].id });
    await e.control('omitir_categoria').expect(200);
    const omitida = t.env.db.prepare('SELECT * FROM categorias WHERE id = ?').get(c1.id);
    assert.equal(omitida.estado, 'omitida');
    assert.equal(t.env.db.prepare('SELECT COUNT(*) n FROM votos WHERE categoria_id = ?').get(c1.id).n, 0);

    const c2 = e.categoriaActual();
    await e.control('forzar_cierre').expect(200);
    const forzada = t.env.db.prepare('SELECT * FROM categorias WHERE id = ?').get(c2.id);
    assert.equal(forzada.cierre_motivo, 'forzado');
    assert.equal(e.categoriaActual().nombre, 'Categoría 3');
    await e.control('forzar_cierre').expect(200);
    assert.equal(e.estado(), 'ceremonia');
    await e.control('forzar_cierre').expect(409);
  });

  test('ningún snapshot de invitado ni de TV expone conteos ni quién votó por quién (§10.13)', async () => {
    const e = await t.escenario();
    const tvKey = t.env.db.prepare('SELECT tv_key FROM posadas WHERE id = ?').get(e.posada.id).tv_key;
    const { socket: tv } = await t.conectarExtra({ rol: 'tv', slug: e.posada.slug, key: tvKey });
    const { socket: admin } = await t.conectarExtra({ rol: 'admin', posadaId: e.posada.id }, { cookie: t.cookie });
    await e.control('iniciar_votacion').expect(200);
    const c = e.categoriaActual();
    const [ana, beto] = e.invitados;

    const snapTv = esperar(tv, 'estado', (s) => s.votacion?.votaron.length === 1);
    const snapInv = esperar(e.sockets[2], 'estado', (s) => s.votacion?.votaron.length === 1);
    const progreso = esperar(tv, 'voto:progreso');
    await votarCon(e.sockets[0], { categoriaId: c.id, nominadoId: beto.id });

    for (const snap of [await snapTv, await snapInv]) {
      const texto = JSON.stringify(snap);
      assert.ok(!/nominado|conteo|"votos"/i.test(texto), `el snapshot no debe tener conteos: ${texto.slice(0, 200)}`);
      assert.deepEqual(snap.votacion.votaron, [ana.id]);
    }
    const p = await progreso;
    assert.deepEqual(Object.keys(p).sort(), ['categoriaId', 'votanteId']);
    assert.equal((await snapInv).yaVoto, false);

    // El admin solo recibe el conteo si lo activa, y en lotes.
    admin.emit('conteo:activar', { activo: true });
    await assert.rejects(() => esperar(admin, 'conteo:lote', () => true, 300));
  });
});

describe('votación: temporizador', () => {
  let t;
  // 1 "segundo" = 4 ms → una categoría de 1 min dura 240 ms; "+30 s" suma 120 ms.
  before(async () => {
    t = await preparar({ transicionMs: 0, segundoMs: 4, difusionMs: 0, loteConteoMs: 100 });
  });
  after(() => t.cerrar());

  test('se cierra por tiempo y abre la siguiente (§10.10)', async () => {
    const e = await t.escenario();
    await e.control('iniciar_votacion').expect(200);
    const c1 = e.categoriaActual();
    await espera(400);
    const cerrada = t.env.db.prepare('SELECT * FROM categorias WHERE id = ?').get(c1.id);
    assert.equal(cerrada.estado, 'cerrada');
    assert.equal(cerrada.cierre_motivo, 'tiempo');
    const ack = await votarCon(e.sockets[0], { categoriaId: c1.id, nominadoId: e.invitados[1].id });
    assert.equal(ack.codigo, 'CATEGORIA_NO_ACTIVA');
  });

  test('"+30 s" extiende el cierre', async () => {
    const e = await t.escenario();
    await e.control('iniciar_votacion').expect(200);
    const antes = e.categoriaActual();
    await e.control('agregar_tiempo').expect(200);
    await e.control('agregar_tiempo').expect(200);
    const despues = e.categoriaActual();
    assert.equal(despues.cierra_en - antes.cierra_en, 2 * 30 * 4);
    // Sin el extra ya habría cerrado (240 ms); con +240 ms sigue abierta.
    await espera(320);
    assert.equal(e.categoriaActual()?.id, antes.id);
    await espera(300);
    assert.notEqual(e.categoriaActual()?.id, antes.id);
  });

  test('tiempos fuera de {60, 120} se rechazan', async () => {
    const e = await t.escenario();
    const cat = t.env.db.prepare('SELECT id FROM categorias WHERE posada_id = ?').get(e.posada.id);
    await t.admin.agente.patch(`/api/posadas/${e.posada.id}/categorias/${cat.id}`).send({ timerSegundos: 90 }).expect(400);
    await t.admin.agente.patch(`/api/posadas/${e.posada.id}`).send({ timerSegundos: 30 }).expect(400);
    await t.admin.agente.patch(`/api/posadas/${e.posada.id}/categorias/${cat.id}`).send({ timerSegundos: 120 }).expect(200);
  });

  test('recupera los temporizadores tras reiniciar: cierra los vencidos y reprograma los vigentes', async () => {
    const vencida = await t.escenario();
    const vigente = await t.escenario();
    await vencida.control('iniciar_votacion').expect(200);
    await vigente.control('iniciar_votacion').expect(200);
    const cv = vencida.categoriaActual();
    const cg = vigente.categoriaActual();
    // Simula el reinicio: sin timers en memoria; una venció mientras el servidor estaba apagado.
    t.env.ctx.timers.detenerTodo();
    t.env.db.prepare('UPDATE categorias SET cierra_en = ? WHERE id = ?').run(Date.now() - 1000, cv.id);
    t.env.db.prepare('UPDATE categorias SET cierra_en = ? WHERE id = ?').run(Date.now() + 150, cg.id);

    assert.ok(recuperarTimers(t.env.ctx) >= 2);
    const v = t.env.db.prepare('SELECT * FROM categorias WHERE id = ?').get(cv.id);
    assert.equal(v.estado, 'cerrada');
    assert.equal(v.cierre_motivo, 'tiempo');
    assert.ok(t.env.ctx.timers.tiene(`categoria:${cg.id}`));
    await espera(250);
    assert.equal(t.env.db.prepare('SELECT estado FROM categorias WHERE id = ?').get(cg.id).estado, 'cerrada');
  });

  test('la siguiente categoría abre tras la transición: antes de abierta_en se rechaza', async () => {
    t.env.ctx.tiempos.transicionMs = 300;
    try {
      const e = await t.escenario();
      await e.control('iniciar_votacion').expect(200);
      const c = e.categoriaActual();
      let ack = await votarCon(e.sockets[0], { categoriaId: c.id, nominadoId: e.invitados[1].id });
      assert.equal(ack.codigo, 'AUN_NO_ABRE');
      await espera(320);
      ack = await votarCon(e.sockets[0], { categoriaId: c.id, nominadoId: e.invitados[1].id });
      assert.deepEqual(ack, { ok: true });
    } finally {
      t.env.ctx.tiempos.transicionMs = 0;
    }
  });

  test('el conteo en vivo llega en lotes solo a quien lo activó', async () => {
    const e = await t.escenario();
    // 2 min para que no cierre a media prueba.
    for (const c of t.env.db.prepare('SELECT id FROM categorias WHERE posada_id = ?').all(e.posada.id)) {
      t.env.db.prepare('UPDATE categorias SET timer_segundos = 120 WHERE id = ?').run(c.id);
    }
    t.env.ctx.tiempos.segundoMs = 1000;
    try {
      const { socket: mira } = await t.conectarExtra({ rol: 'admin', posadaId: e.posada.id }, { cookie: t.cookie });
      const { socket: noMira } = await t.conectarExtra({ rol: 'admin', posadaId: e.posada.id }, { cookie: t.cookie });
      await e.control('iniciar_votacion').expect(200);
      const c = e.categoriaActual();
      mira.emit('conteo:activar', { activo: true });
      await votarCon(e.sockets[0], { categoriaId: c.id, nominadoId: e.invitados[1].id });
      await votarCon(e.sockets[2], { categoriaId: c.id, nominadoId: e.invitados[1].id });
      const lote = await esperar(mira, 'conteo:lote', (l) => l?.total === 2, 1000);
      assert.deepEqual(lote.conteo, [{ nominadoId: e.invitados[1].id, votos: 2 }]);
      await assert.rejects(() => esperar(noMira, 'conteo:lote', () => true, 250));
    } finally {
      t.env.ctx.tiempos.segundoMs = 4;
    }
  });
});
