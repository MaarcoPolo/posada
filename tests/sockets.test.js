// Handshake de Socket.io para los 3 roles, snapshots por rol y eventos del lobby.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import {
  conectar,
  cookieDe,
  crearAdminListo,
  crearEntornoConServidor,
  crearPosada,
  esperar,
  registrarInvitados,
} from './helpers.js';

describe('sockets', () => {
  let env;
  let ana;
  let anaCookie;
  let betoCookie;
  let p;
  let otra;
  let invitados;
  const abiertos = [];
  const con = async (...args) => {
    const r = await conectar(...args);
    abiertos.push(r.socket);
    return r;
  };

  before(async () => {
    env = await crearEntornoConServidor();
    const a = await crearAdminListo(env.app);
    ana = a.agente;
    anaCookie = await cookieDe(env.app, a.admin.usuario, a.password);
    const b = await crearAdminListo(env.app);
    betoCookie = await cookieDe(env.app, b.admin.usuario, b.password);
    p = await crearPosada(ana);
    otra = await crearPosada(ana, { nombre: 'Otra posada' });
    invitados = await registrarInvitados(env.app, ana, p, ['Ana', 'Beto', 'Caro']);
  });
  after(async () => {
    abiertos.forEach((s) => s.close());
    await env.cerrar();
  });

  test('rechaza handshakes inválidos', async () => {
    const tvKey = (await ana.get(`/api/posadas/${p.id}`)).body.posada.tvKey;
    const otraTv = (await ana.get(`/api/posadas/${otra.id}`)).body.posada.tvKey;
    const casos = [
      [{}, undefined],
      [{ rol: 'dios' }, undefined],
      [{ rol: 'invitado', slug: p.slug, token: 'token-inventado-que-no-existe-123' }, undefined],
      [{ rol: 'invitado', slug: otra.slug, token: invitados[0].token }, undefined],
      [{ rol: 'invitado', slug: p.slug, token: invitados[0].token, extra: 1 }, undefined],
      [{ rol: 'tv', slug: p.slug, key: 'llave-equivocada-123' }, undefined],
      [{ rol: 'tv', slug: p.slug, key: otraTv }, undefined],
      [{ rol: 'tv', slug: 'noexiste99', key: tvKey }, undefined],
      [{ rol: 'admin', posadaId: p.id }, undefined],
      [{ rol: 'admin', posadaId: p.id }, betoCookie],
      [{ rol: 'admin', posadaId: p.id }, 'posada_sesion=basura'],
    ];
    for (const [auth, cookie] of casos) {
      await assert.rejects(con(env.url, auth, { cookie }), /NO_AUTORIZADO/, JSON.stringify(auth));
    }
  });

  test('cada rol recibe su snapshot', async () => {
    const tvKey = (await ana.get(`/api/posadas/${p.id}`)).body.posada.tvKey;
    const tv = (await con(env.url, { rol: 'tv', slug: p.slug, key: tvKey })).snap;
    assert.equal(tv.rol, 'tv');
    assert.equal(tv.estado, 'registro');
    assert.equal(tv.invitados.length, 3);
    assert.ok(tv.serverNow > 0 && tv.version > 0);
    assert.equal(tv.yo, undefined);

    const inv = (await con(env.url, { rol: 'invitado', slug: p.slug, token: invitados[1].token })).snap;
    assert.equal(inv.rol, 'invitado');
    assert.equal(inv.yo.nombre, 'Beto');
    assert.equal(inv.yaVoto, false);

    const adm = (await con(env.url, { rol: 'admin', posadaId: p.id }, { cookie: anaCookie })).snap;
    assert.equal(adm.rol, 'admin');
    assert.equal(adm.posadaId, p.id);

    // Ninguno lleva la llave de la TV ni hashes de tokens.
    for (const snap of [tv, inv, adm]) {
      const texto = JSON.stringify(snap);
      assert.ok(!texto.includes(tvKey));
      assert.ok(!texto.includes('token'));
    }
  });

  test('nuevo invitado: la TV recibe invitado:nuevo y todos un snapshot nuevo', async () => {
    const tvKey = (await ana.get(`/api/posadas/${p.id}`)).body.posada.tvKey;
    const { socket: tv, snap } = await con(env.url, { rol: 'tv', slug: p.slug, key: tvKey });
    const { socket: inv } = await con(env.url, { rol: 'invitado', slug: p.slug, token: invitados[0].token });
    const nuevo = esperar(tv, 'invitado:nuevo');
    const estadoTv = esperar(tv, 'estado', (s) => s.invitados.length === 4);
    const estadoInv = esperar(inv, 'estado', (s) => s.invitados.length === 4);
    await request(env.app).post(`/api/p/${p.slug}/registro`).field('nombre', 'Dani');
    assert.equal((await nuevo).nombre, 'Dani');
    assert.ok((await estadoTv).version > snap.version);
    assert.equal((await estadoInv).yo.nombre, 'Ana');
  });

  test('regenerar la llave de la TV desconecta las pantallas abiertas', async () => {
    const tvKey = (await ana.get(`/api/posadas/${p.id}`)).body.posada.tvKey;
    const { socket: tv } = await con(env.url, { rol: 'tv', slug: p.slug, key: tvKey });
    const desconexion = esperar(tv, 'disconnect');
    await ana.post(`/api/posadas/${p.id}/regenerar-tv`);
    assert.equal(await desconexion, 'io server disconnect');
    await assert.rejects(con(env.url, { rol: 'tv', slug: p.slug, key: tvKey }), /NO_AUTORIZADO/);
  });

  test('borrar a un invitado desconecta su celular', async () => {
    const r = (await request(env.app).post(`/api/p/${p.slug}/registro`).field('nombre', 'Temporal')).body;
    const { socket } = await con(env.url, { rol: 'invitado', slug: p.slug, token: r.token });
    const aviso = esperar(socket, 'invitado:eliminado');
    await ana.delete(`/api/posadas/${p.id}/invitados/${r.invitado.id}`);
    await aviso;
  });

  test('una conexión desde otro origen se rechaza', async () => {
    const tvKey = (await ana.get(`/api/posadas/${p.id}`)).body.posada.tvKey;
    const { io } = await import('socket.io-client');
    const s = io(env.url, {
      auth: { rol: 'tv', slug: p.slug, key: tvKey },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      extraHeaders: { origin: 'https://malicioso.example' },
    });
    await assert.rejects(esperar(s, 'estado', () => true, 1000));
    s.close();
  });
});
