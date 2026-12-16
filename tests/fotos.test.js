// SPEC §10.6: archivo que no es imagen rechazado; imagen válida guardada como WebP 512×512 sin EXIF.
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import sharp from 'sharp';
import request from 'supertest';
import { crearAdminListo, crearEntorno, crearPosada } from './helpers.js';

async function jpegConExif() {
  return sharp({ create: { width: 1200, height: 900, channels: 3, background: '#c8102e' } })
    .jpeg()
    .withExif({
      IFD0: { Make: 'CamaraSecreta', Copyright: 'Datos privados' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '19/1 25/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '99/1 8/1 0/1' },
    })
    .toBuffer();
}

describe('selfies', () => {
  let env;
  let ana;
  let p;
  let dir;
  before(async () => {
    env = crearEntorno();
    ana = (await crearAdminListo(env.app)).agente;
    p = await crearPosada(ana);
    await ana.post(`/api/posadas/${p.id}/control`).send({ accion: 'abrir_registro' });
    dir = join(env.config.dataDir, 'fotos');
  });
  after(() => env.cerrar());

  const archivos = () => (existsSync(dir) ? readdirSync(dir) : []);
  const registrar = (nombre, buffer, archivo = 'selfie.jpg') =>
    request(env.app).post(`/api/p/${p.slug}/registro`).field('nombre', nombre).attach('foto', buffer, archivo);

  test('la prueba de verdad tiene EXIF/GPS en la imagen original', async () => {
    const meta = await sharp(await jpegConExif()).metadata();
    assert.ok(meta.exif, 'la imagen de prueba debe traer EXIF');
  });

  test('un archivo que no es imagen se rechaza y no deja nada', async () => {
    const antes = archivos().length;
    const r = await registrar('Falso', Buffer.from('esto no es una foto, es texto'), 'foto.jpg');
    assert.equal(r.status, 400);
    assert.equal(r.body.codigo, 'FOTO_INVALIDA');
    assert.equal(archivos().length, antes);
    assert.equal(env.db.prepare('SELECT COUNT(*) n FROM invitados WHERE nombre = ?').get('Falso').n, 0);
  });

  test('un SVG se rechaza aunque sharp lo pueda abrir', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
    const r = await registrar('Vectorial', svg, 'foto.svg');
    assert.equal(r.status, 400);
  });

  test('una foto de más de 5 MB se rechaza con 413', async () => {
    const r = await registrar('Pesado', Buffer.alloc(5 * 1024 * 1024 + 10, 1), 'grande.jpg');
    assert.equal(r.status, 413);
  });

  test('una imagen válida se guarda como WebP 512×512 sin EXIF y se sirve desde /media', async () => {
    const r = await registrar('Con Foto', await jpegConExif());
    assert.equal(r.status, 201);
    const url = r.body.invitado.foto;
    assert.match(url, /^\/media\/[a-f0-9]{32}\.webp$/);

    const archivo = join(dir, url.replace('/media/', ''));
    const meta = await sharp(archivo).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.width, 512);
    assert.equal(meta.height, 512);
    assert.equal(meta.exif, undefined, 'sin EXIF');
    assert.equal(meta.icc, undefined, 'sin perfiles ni metadatos');

    const media = await request(env.app).get(url).buffer(true);
    assert.equal(media.status, 200);
    assert.equal(media.headers['content-type'], 'image/webp');
    assert.match(media.headers['cache-control'], /immutable/);
    assert.equal((await request(env.app).get('/media/../posada.db')).status, 404);
    assert.equal((await request(env.app).get('/media/noexiste.webp')).status, 404);
  });

  test('cambiar la selfie borra la anterior; el admin puede quitar una foto', async () => {
    const r = await registrar('Cambiante', await jpegConExif());
    const vieja = join(dir, r.body.invitado.foto.replace('/media/', ''));
    const png = await sharp({ create: { width: 300, height: 600, channels: 4, background: '#1f7a50' } }).png().toBuffer();
    const cambio = await request(env.app)
      .post(`/api/p/${p.slug}/foto`)
      .set('Authorization', `Bearer ${r.body.token}`)
      .attach('foto', png, 'nueva.png');
    assert.equal(cambio.status, 200);
    assert.notEqual(cambio.body.invitado.foto, r.body.invitado.foto);
    assert.equal(existsSync(vieja), false);

    const nueva = join(dir, cambio.body.invitado.foto.replace('/media/', ''));
    const quitar = await ana.delete(`/api/posadas/${p.id}/invitados/${r.body.invitado.id}/foto`);
    assert.equal(quitar.body.invitado.foto, null);
    assert.equal(existsSync(nueva), false);
  });

  test('sin foto se registra igual (avatar navideño en el cliente)', async () => {
    const r = await request(env.app).post(`/api/p/${p.slug}/registro`).field('nombre', 'Sin Selfie');
    assert.equal(r.status, 201);
    assert.equal(r.body.invitado.foto, null);
  });
});
