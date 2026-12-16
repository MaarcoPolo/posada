#!/usr/bin/env node
// Simulador de una posada completa para probar sin juntar a 15 personas.
//
//   node scripts/simular-posada.js --usuario ana --password 'Mi-Clave-Segura-2026' [opciones]
//
// Opciones:
//   --url URL           servidor (por defecto http://localhost:3000)
//   --invitados N       invitados a registrar (por defecto 15, máximo 30)
//   --categorias N      categorías sugeridas a agregar (por defecto 5; "todas" agrega las 13)
//   --fotos             genera una selfie de colores para cada invitado (con sharp)
//   --votar             inicia la votación y cada invitado vota al azar hasta terminar
//   --lento             registra y vota con más pausa (para ver las animaciones en la TV)
//   --ceremonia         al terminar la votación, corre la ceremonia en modo automático hasta el final
//   --completa          atajo de --fotos --votar --ceremonia (la posada entera, de principio a fin)
//   --posada ID         usa una posada existente en vez de crear una
//
// El admin debe existir y ya haber cambiado su contraseña temporal.
import { parseArgs } from 'node:util';
import { io } from 'socket.io-client';

const { values: opt } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:3000' },
    usuario: { type: 'string' },
    password: { type: 'string' },
    invitados: { type: 'string', default: '15' },
    categorias: { type: 'string', default: '5' },
    completa: { type: 'boolean', default: false },
    fotos: { type: 'boolean', default: false },
    votar: { type: 'boolean', default: false },
    lento: { type: 'boolean', default: false },
    ceremonia: { type: 'boolean', default: false },
    posada: { type: 'string' },
  },
});

if (opt.completa) Object.assign(opt, { fotos: true, votar: true, ceremonia: true });

if (!opt.usuario || !opt.password) {
  console.error('Uso: node scripts/simular-posada.js --usuario USUARIO --password CLAVE [--invitados 15] [--categorias 5|todas] [--fotos] [--votar] [--ceremonia] [--completa]');
  process.exit(1);
}

const URL_BASE = opt.url.replace(/\/$/, '');
const NOMBRES = [
  'Lupita', 'Don Beto', 'Tía Chela', 'Memo', 'Karla', 'Pepe', 'Rosy', 'El Primo Juan', 'Sofi', 'Marisol',
  'Toño', 'Abue Carmen', 'Nacho', 'Fer', 'Paty', 'Chuy', 'Lalo', 'Vero', 'Quique', 'Male',
  'Rober', 'Tere', 'Güero', 'Nena', 'Paco', 'Lili', 'Beto Jr', 'Cris', 'Mónica', 'Gaby',
];
const COLORES = ['#c0392b', '#16a085', '#2980b9', '#8e44ad', '#d35400', '#27ae60', '#f39c12', '#e84393', '#0984e3', '#6c5ce7'];
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const azar = (min, max) => min + Math.random() * (max - min);
const factor = opt.lento ? 3 : 1;

let cookie = '';
async function api(metodo, ruta, cuerpo, { token, formulario } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  let body;
  if (formulario) body = formulario;
  else if (cuerpo !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(cuerpo);
  }
  const res = await fetch(URL_BASE + ruta, { method: metodo, headers, body });
  const datos = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${metodo} ${ruta} → ${res.status}: ${datos?.error ?? 'error'}`);
  const galleta = res.headers.get('set-cookie');
  if (galleta) cookie = galleta.split(';')[0];
  return datos;
}

/** Selfie de prueba: un círculo con carita sobre un color (no es una foto real de nadie). */
async function selfie(i, nombre) {
  const { default: sharp } = await import('sharp');
  const color = COLORES[i % COLORES.length];
  const inicial = [...nombre][0].toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480">
    <rect width="480" height="480" fill="${color}"/>
    <circle cx="240" cy="230" r="130" fill="#f1c27d"/>
    <circle cx="195" cy="205" r="14"/><circle cx="285" cy="205" r="14"/>
    <path d="M180 270 Q240 320 300 270" stroke="#000" stroke-width="10" fill="none"/>
    <text x="240" y="440" font-size="64" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#fff">${inicial}</text>
  </svg>`;
  return new Blob([await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer()], { type: 'image/jpeg' });
}

async function main() {
  console.log(`🎄 Simulador de posada → ${URL_BASE}`);
  await api('POST', '/api/auth/login', { usuario: opt.usuario, password: opt.password });

  let posada;
  if (opt.posada) {
    posada = (await api('GET', `/api/posadas/${opt.posada}`)).posada;
  } else {
    const hora = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    posada = (await api('POST', '/api/posadas', { nombre: `Prueba ${hora}` })).posada;
    const { sugerencias } = await api('GET', '/api/categorias/sugerencias');
    const cuantas = opt.categorias === 'todas' ? sugerencias.length : Number(opt.categorias);
    const elegidas = sugerencias.slice(0, cuantas).map(({ nombre, emoji }) => ({ nombre, emoji }));
    if (elegidas.length) await api('POST', `/api/posadas/${posada.id}/categorias/lote`, { categorias: elegidas });
  }
  console.log(`📺 TV:     ${posada.urlTv}`);
  console.log(`📱 Invitar: ${posada.urlInvitado}`);
  console.log(`🛠️  Admin:  ${URL_BASE}/admin#/posada/${posada.id}`);

  if (posada.estado === 'borrador') await api('POST', `/api/posadas/${posada.id}/control`, { accion: 'abrir_registro' });

  const invitados = [];
  const n = Math.min(Number(opt.invitados), NOMBRES.length);
  for (let i = 0; i < n; i++) {
    const nombre = NOMBRES[i];
    const formulario = new FormData();
    formulario.append('nombre', nombre);
    if (opt.fotos) formulario.append('foto', await selfie(i, nombre), 'selfie.jpg');
    try {
      const r = await api('POST', `/api/p/${posada.slug}/registro`, undefined, { formulario });
      invitados.push(r);
      console.log(`  🎅 Llegó ${nombre}`);
    } catch (e) {
      console.log(`  ⚠️  ${nombre}: ${e.message}`);
    }
    await pausa(azar(300, 900) * factor);
  }

  if (!opt.votar) {
    console.log('✅ Listo. Usa --votar para simular la votación.');
    return;
  }

  // Cada invitado se conecta por socket y vota al azar en cada categoría.
  const permitirAutovoto = (await api('GET', `/api/posadas/${posada.id}`)).posada.permitirAutovoto;
  const ids = invitados.map((r) => r.invitado.id);
  let terminado;
  const fin = new Promise((r) => (terminado = r));
  const sockets = invitados.map(({ invitado, token }) => {
    const socket = io(URL_BASE, { auth: { rol: 'invitado', slug: posada.slug, token }, transports: ['websocket'] });
    let votadaEn = null;
    socket.on('estado', async (snap) => {
      if (snap.estado !== 'votacion') {
        if (snap.estado === 'ceremonia' || snap.estado === 'finalizada') terminado();
        return;
      }
      const c = snap.votacion?.categoria;
      if (!c || snap.yaVoto || votadaEn === c.id) return;
      votadaEn = c.id;
      // Espera a que abra y "piensa" un rato; algunos se tardan de más.
      const espera = Math.max(0, c.abiertaEn - snap.serverNow) + azar(1500, Math.random() < 0.05 ? 40_000 : 9000) * factor;
      await pausa(espera);
      const opciones = ids.filter((id) => permitirAutovoto || id !== invitado.id);
      const nominadoId = opciones[Math.floor(Math.random() * opciones.length)];
      socket.emit('votar', { categoriaId: c.id, nominadoId }, (ack) => {
        if (!ack?.ok) console.log(`  ⚠️  ${invitado.nombre}: ${ack?.error}`);
      });
    });
    return socket;
  });

  await pausa(500);
  try {
    await api('POST', `/api/posadas/${posada.id}/control`, { accion: 'iniciar_votacion' });
    console.log('🗳️  ¡Arrancó la votación!');
  } catch (e) {
    console.log(`⚠️  ${e.message} (¿ya estaba en votación?)`);
  }
  await fin;
  console.log('🏆 Votación terminada: la posada está en ceremonia.');
  for (const s of sockets) s.close();

  if (opt.ceremonia) {
    await api('POST', `/api/posadas/${posada.id}/control`, { accion: 'ceremonia_auto', activo: true, segundos: opt.lento ? 8 : 3 });
    console.log('🎬 Ceremonia en modo automático… (mírala en la TV)');
    for (;;) {
      await pausa(2000);
      const { posada: p } = await api('GET', `/api/posadas/${posada.id}`);
      if (p.estado === 'finalizada') break;
    }
    console.log('🎄 ¡Posada finalizada! Revisa "Tus premios" en un celular de invitado.');
  }
}

main().catch((e) => {
  console.error(`❌ ${e.message}`);
  process.exit(1);
});
