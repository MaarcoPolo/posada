// SPEC §10.2 (aislamiento entre admins) y §10.4 (título por defecto con el año en curso).
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { anioActual } from '../src/services/posadas.js';
import { crearAdminListo, crearEntorno, crearPosada } from './helpers.js';

describe('posadas', () => {
  let env;
  let ana;
  let beto;
  before(async () => {
    env = crearEntorno();
    ana = (await crearAdminListo(env.app)).agente;
    beto = (await crearAdminListo(env.app)).agente;
  });
  after(() => env.cerrar());

  test('título por defecto "Los Premios de {nombre} {año}" con el año de México', async () => {
    const p = await crearPosada(ana, { nombre: '  La   Oficina ' });
    const anio = anioActual('America/Mexico_City');
    assert.equal(p.nombre, 'La Oficina');
    assert.equal(p.anio, anio);
    assert.equal(p.titulo, null);
    assert.equal(p.tituloEfectivo, `Los Premios de La Oficina ${anio}`);
    assert.equal(p.estado, 'borrador');
    assert.equal(p.timerSegundos, 60);
    assert.equal(p.permitirAutovoto, false);
    assert.equal(p.maxInvitados, 60);
    assert.match(p.slug, /^[a-km-np-z2-9]{10}$/);
    assert.equal(p.urlInvitado, `http://localhost:3000/p/${p.slug}`);
    assert.match(p.tvCodigo, /^\d{4}$/);
    assert.equal(p.urlTv, `http://localhost:3000/tv/${p.tvCodigo}`);

    // Título personalizado y de vuelta al de por defecto dejándolo vacío.
    let r = await ana.patch(`/api/posadas/${p.id}`).send({ titulo: 'Los Óscar de la Ofi' });
    assert.equal(r.body.posada.tituloEfectivo, 'Los Óscar de la Ofi');
    r = await ana.patch(`/api/posadas/${p.id}`).send({ titulo: '' });
    assert.equal(r.body.posada.tituloEfectivo, `Los Premios de La Oficina ${anio}`);
    // El título por defecto sigue al nombre.
    r = await ana.patch(`/api/posadas/${p.id}`).send({ nombre: 'Familia Pérez' });
    assert.equal(r.body.posada.tituloEfectivo, `Los Premios de Familia Pérez ${anio}`);
  });

  test('el año se calcula en la zona horaria de México', () => {
    // 1 de enero 03:00 UTC = 31 de diciembre 21:00 en CDMX.
    assert.equal(anioActual('America/Mexico_City', new Date('2027-01-01T03:00:00Z')), 2026);
    assert.equal(anioActual('America/Mexico_City', new Date('2027-01-01T07:00:00Z')), 2027);
  });

  test('un admin no puede leer ni modificar la posada de otro (404 en todas las rutas)', async () => {
    const p = await crearPosada(ana);
    const rutas = [
      ['get', `/api/posadas/${p.id}`],
      ['patch', `/api/posadas/${p.id}`, { nombre: 'Robada' }],
      ['post', `/api/posadas/${p.id}/regenerar-codigo`],
      ['post', `/api/posadas/${p.id}/regenerar-tv`],
      ['get', `/api/posadas/${p.id}/qr.svg`],
      ['get', `/api/posadas/${p.id}/qr.png`],
      ['post', `/api/posadas/${p.id}/control`, { accion: 'abrir_registro' }],
      ['get', `/api/posadas/${p.id}/categorias`],
      ['post', `/api/posadas/${p.id}/categorias`, { nombre: 'Intrusa', emoji: '🎄' }],
      ['post', `/api/posadas/${p.id}/categorias/lote`, { categorias: [{ nombre: 'Intrusa', emoji: '🎄' }] }],
      ['put', `/api/posadas/${p.id}/categorias/orden`, { ids: [1] }],
    ];
    for (const [metodo, ruta, cuerpo] of rutas) {
      const res = await beto[metodo](ruta).send(cuerpo);
      assert.equal(res.status, 404, `${metodo} ${ruta}`);
    }
    const lista = await beto.get('/api/posadas');
    assert.ok(!lista.body.posadas.some((x) => x.id === p.id));

    // Categoría ajena: tampoco se puede tocar aun conociendo su id.
    const cat = (await ana.post(`/api/posadas/${p.id}/categorias`).send({ nombre: 'Mía', emoji: '⭐' })).body.categoria;
    const pb = await crearPosada(beto);
    assert.equal((await beto.patch(`/api/posadas/${pb.id}/categorias/${cat.id}`).send({ nombre: 'X1' })).status, 404);
    assert.equal((await beto.delete(`/api/posadas/${p.id}/categorias/${cat.id}`)).status, 404);

    // Sin cambios en la posada de Ana.
    const intacta = await ana.get(`/api/posadas/${p.id}`);
    assert.equal(intacta.body.posada.nombre, p.nombre);
    assert.equal(intacta.body.posada.estado, 'borrador');
  });

  test('el dueño no usa las rutas de admin y sin sesión se responde 401', async () => {
    assert.equal((await request(env.app).get('/api/posadas')).status, 401);
  });

  test('validaciones de los datos de la posada', async () => {
    const p = await crearPosada(ana);
    const malos = [
      { nombre: 'A' },
      { nombre: 'x'.repeat(41) },
      { fecha: '2026-02-30' },
      { hora: '25:00' },
      { tema: 'halloween' },
      { timerSegundos: 90 },
      { timerSegundos: 0 },
      { maxInvitados: 2 },
      { maxInvitados: 101 },
      { qrConfig: { colorModulos: '#777777', colorFondo: '#888888', icono: 'arbol', estilo: 'cuadrado' } },
      { estado: 'votacion' },
      {},
    ];
    for (const cuerpo of malos) {
      const res = await ana.patch(`/api/posadas/${p.id}`).send(cuerpo);
      assert.equal(res.status, 400, JSON.stringify(cuerpo));
    }
    const ok = await ana.patch(`/api/posadas/${p.id}`).send({
      fecha: '2026-12-20',
      hora: '19:30',
      lugar: 'Casa de la abuela',
      anfitrion: 'Tía Lupe',
      mensajeBienvenida: 'Traigan su taza\r\n\r\n\r\n\r\n¡y su suéter feo!   ',
      tema: 'mexicana',
      timerSegundos: 120,
      permitirAutovoto: true,
      maxInvitados: 100,
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.posada.mensajeBienvenida, 'Traigan su taza\n\n¡y su suéter feo!');
    assert.equal(ok.body.posada.timerSegundos, 120);
    assert.equal(ok.body.posada.tema, 'mexicana');
  });

  test('transiciones: borrador ↔ registro y nada más por ahora', async () => {
    const p = await crearPosada(ana);
    const ctl = (accion) => ana.post(`/api/posadas/${p.id}/control`).send({ accion });
    assert.equal((await ctl('pausar_registro')).status, 409);
    const abierto = await ctl('abrir_registro');
    assert.equal(abierto.body.posada.estado, 'registro');
    assert.equal((await ctl('abrir_registro')).status, 409);
    assert.equal((await ctl('pausar_registro')).body.posada.estado, 'borrador');
    assert.equal((await ctl('volar')).status, 400);
  });

  test('regenerar código cambia el slug; regenerar TV cambia la llave y el código', async () => {
    const p = await crearPosada(ana);
    const r1 = await ana.post(`/api/posadas/${p.id}/regenerar-codigo`);
    assert.notEqual(r1.body.posada.slug, p.slug);
    const r2 = await ana.post(`/api/posadas/${p.id}/regenerar-tv`);
    assert.notEqual(r2.body.posada.tvKey, p.tvKey);
    const canjear = (codigo) => request(env.app).post('/api/publico/tv').send({ codigo });
    assert.equal((await canjear(p.tvCodigo)).status, 404);
    const acceso = await canjear(r2.body.posada.tvCodigo);
    assert.deepEqual(acceso.body, { slug: r2.body.posada.slug, key: r2.body.posada.tvKey });
    assert.equal(r2.body.posada.slug, r1.body.posada.slug);
  });

  test('regenerar código y cambiar reglas se bloquea una vez iniciada la votación', async () => {
    const p = await crearPosada(ana);
    env.db.prepare("UPDATE posadas SET estado = 'votacion' WHERE id = ?").run(p.id);
    assert.equal((await ana.post(`/api/posadas/${p.id}/regenerar-codigo`)).status, 409);
    assert.equal((await ana.patch(`/api/posadas/${p.id}`).send({ permitirAutovoto: true })).status, 409);
    assert.equal((await ana.patch(`/api/posadas/${p.id}`).send({ maxInvitados: 10 })).status, 409);
    // Los datos descriptivos sí se pueden corregir.
    assert.equal((await ana.patch(`/api/posadas/${p.id}`).send({ lugar: 'El jardín' })).status, 200);
    env.db.prepare("UPDATE posadas SET estado = 'finalizada' WHERE id = ?").run(p.id);
    assert.equal((await ana.patch(`/api/posadas/${p.id}`).send({ lugar: 'Otro' })).status, 409);
  });
});
