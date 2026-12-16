import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import sharp from 'sharp';
import { contraste, qrSvg } from '../src/services/qr.js';
import { crearAdminListo, crearEntorno, crearPosada } from './helpers.js';

test('contraste WCAG', () => {
  assert.equal(Math.round(contraste('#000000', '#ffffff')), 21);
  assert.equal(contraste('#ffffff', '#ffffff'), 1);
  assert.ok(contraste('#777777', '#888888') < 4.5);
});

test('el SVG del QR respeta colores, estilo e icono', () => {
  const url = 'https://posada.ejemplo.com/p/abcdefghjk';
  const conIcono = qrSvg(url, { colorModulos: '#112233', colorFondo: '#fafafa', icono: 'estrella', estilo: 'redondeado' });
  assert.match(conIcono, /^<svg /);
  assert.ok(conIcono.includes('fill="#112233"'));
  assert.ok(conIcono.includes('fill="#fafafa"'));
  assert.ok(conIcono.includes('<circle'), 'círculo detrás del icono');
  const sinIcono = qrSvg(url, { colorModulos: '#112233', colorFondo: '#fafafa', icono: 'ninguno', estilo: 'cuadrado' });
  assert.ok(!sinIcono.includes('<circle'));
  assert.ok(sinIcono.includes('crispEdges'));
});

describe('QR de la posada', () => {
  let env;
  let ana;
  let p;
  before(async () => {
    env = crearEntorno();
    ana = (await crearAdminListo(env.app)).agente;
    p = await crearPosada(ana);
  });
  after(() => env.cerrar());

  test('PNG de 1024 px y SVG descargables', async () => {
    const png = await ana.get(`/api/posadas/${p.id}/qr.png?descargar=1`).buffer(true);
    assert.equal(png.status, 200);
    assert.equal(png.headers['content-type'], 'image/png');
    assert.match(png.headers['content-disposition'], /attachment; filename="?qr-[a-z0-9]+\.png"?/);
    const meta = await sharp(png.body).metadata();
    assert.equal(meta.width, 1024);
    assert.equal(meta.height, 1024);

    const svg = await ana.get(`/api/posadas/${p.id}/qr.svg`);
    assert.equal(svg.status, 200);
    assert.match(svg.headers['content-type'], /image\/svg\+xml/);
  });

  test('vista previa por query sin guardar, y validación de la query', async () => {
    const vista = await ana.get(`/api/posadas/${p.id}/qr.svg?colorModulos=e4007c&icono=pinata&estilo=cuadrado`).buffer(true);
    assert.ok(vista.body.toString().includes('#e4007c'));
    const guardado = await ana.get(`/api/posadas/${p.id}`);
    assert.equal(guardado.body.posada.qrConfig.colorModulos, '#0a1322');
    assert.equal((await ana.get(`/api/posadas/${p.id}/qr.svg?icono=calabaza`)).status, 400);
    assert.equal((await ana.get(`/api/posadas/${p.id}/qr.svg?otra=1`)).status, 400);
  });

  test('guardar diseño: contraste insuficiente se rechaza y uno válido se guarda', async () => {
    const malo = await ana
      .patch(`/api/posadas/${p.id}`)
      .send({ qrConfig: { colorModulos: '#ff0000', colorFondo: '#ff3333', icono: 'arbol', estilo: 'redondeado' } });
    assert.equal(malo.status, 400);
    assert.equal(malo.body.codigo, 'CONTRASTE_BAJO');

    const ok = await ana
      .patch(`/api/posadas/${p.id}`)
      .send({ qrConfig: { colorModulos: '#FFFFFF', colorFondo: '#1a0a29', icono: 'santa', estilo: 'cuadrado' } });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body.posada.qrConfig, { colorModulos: '#ffffff', colorFondo: '#1a0a29', icono: 'santa', estilo: 'cuadrado' });
  });

  test('regenerar el código cambia la URL que contiene el QR', async () => {
    const antes = (await ana.get(`/api/posadas/${p.id}`)).body.posada;
    const despues = (await ana.post(`/api/posadas/${p.id}/regenerar-codigo`)).body.posada;
    assert.notEqual(antes.urlInvitado, despues.urlInvitado);
    assert.ok(despues.urlInvitado.endsWith(despues.slug));
  });
});
