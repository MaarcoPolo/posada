import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { io as clienteIo } from 'socket.io-client';
import { crearApp } from '../src/app.js';
import { cargarConfig } from '../src/config.js';
import { abrirDb } from '../src/db/index.js';
import { sembrarOwner } from '../src/db/seed-owner.js';
import { crearLogger } from '../src/logger.js';
import { iniciarSockets } from '../src/sockets/index.js';

export const OWNER = { usuario: 'dueno', password: 'Dueno-Secreto-123' };

/** Levanta una app aislada con su propia BD temporal. Llamar a cerrar() al terminar. */
/** extra: propiedades del ctx para las pruebas (p. ej. tiempos acelerados). */
export function crearEntorno(envExtra = {}, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'posada-test-'));
  const config = cargarConfig({
    NODE_ENV: 'test',
    JWT_SECRET: 'secreto-de-pruebas-con-mas-de-32-caracteres',
    OWNER_USUARIO: OWNER.usuario,
    OWNER_PASSWORD: OWNER.password,
    DATA_DIR: dir,
    PUBLIC_URL: 'http://localhost:3000',
    ...envExtra,
  });
  const logger = crearLogger(config);
  const db = abrirDb(config.dataDir);
  sembrarOwner(db, config, logger);
  const ctx = { config, db, logger, ...extra };
  const app = crearApp(ctx);
  return {
    ...ctx,
    ctx,
    app,
    cerrar() {
      ctx.timers?.detenerTodo?.();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Inicia sesión y devuelve un agente de supertest que conserva la cookie. */
export async function entrar(app, usuario, password) {
  const agente = request.agent(app);
  const res = await agente.post('/api/auth/login').send({ usuario, password });
  if (res.status !== 200) throw new Error(`Login falló (${res.status}): ${res.body.error}`);
  return agente;
}

/** Crea un admin como dueño y devuelve sus datos y su contraseña temporal. */
export async function crearAdmin(app, datos = {}) {
  const owner = await entrar(app, OWNER.usuario, OWNER.password);
  const res = await owner
    .post('/api/owner/admins')
    .send({ nombre: 'Ana Olivares', usuario: `ana${Math.random().toString(36).slice(2, 8)}`, ...datos });
  if (res.status !== 201) throw new Error(`No se pudo crear el admin (${res.status}): ${res.body.error}`);
  return { ...res.body, owner };
}

/** Crea un admin que ya cambió su contraseña temporal; devuelve su agente con sesión. */
export async function crearAdminListo(app, password = 'Mi-Clave-Segura-2026') {
  const { admin, passwordTemporal, owner } = await crearAdmin(app);
  const agente = await entrar(app, admin.usuario, passwordTemporal);
  const res = await agente.post('/api/auth/cambiar-password').send({ actual: passwordTemporal, nueva: password });
  if (res.status !== 200) throw new Error(`No se pudo cambiar la contraseña: ${res.body.error}`);
  return { admin, password, agente, owner };
}

/** Crea una posada con el agente de un admin y devuelve su representación. */
export async function crearPosada(agente, datos = { nombre: 'Familia Olivares' }) {
  const res = await agente.post('/api/posadas').send(datos);
  if (res.status !== 201) throw new Error(`No se pudo crear la posada (${res.status}): ${res.body.error}`);
  return res.body.posada;
}

/** Entorno con servidor HTTP real escuchando (para Socket.io). cerrar() es asíncrono. */
export async function crearEntornoConServidor(envExtra = {}, extra = {}) {
  const env = crearEntorno(envExtra, extra);
  const http = createServer(env.app);
  iniciarSockets(env.ctx, http);
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${http.address().port}`;
  const cerrarBase = env.cerrar;
  return {
    ...env,
    http,
    url,
    async cerrar() {
      env.ctx.timers?.detenerTodo?.();
      env.ctx.detenerConteo?.();
      env.ctx.io.close();
      await new Promise((r) => http.close(r));
      cerrarBase();
    },
  };
}

/** Conecta un cliente Socket.io y resuelve con el primer snapshot. Rechaza si el handshake falla. */
export function conectar(url, auth, { cookie } = {}) {
  return new Promise((resolve, reject) => {
    const socket = clienteIo(url, {
      auth,
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      extraHeaders: cookie ? { cookie } : undefined,
    });
    socket.once('estado', (snap) => resolve({ socket, snap }));
    socket.once('connect_error', (e) => {
      socket.close();
      reject(e);
    });
  });
}

/** Espera un evento (opcionalmente uno que cumpla `filtro`) o falla tras `ms`. */
export function esperar(socket, evento, filtro = () => true, ms = 3000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      socket.off(evento, oyente);
      reject(new Error(`No llegó "${evento}" en ${ms} ms`));
    }, ms);
    function oyente(datos) {
      if (!filtro(datos)) return;
      clearTimeout(t);
      socket.off(evento, oyente);
      resolve(datos);
    }
    socket.on(evento, oyente);
  });
}

/** Cookie de sesión (para el handshake de admin) a partir de usuario y contraseña. */
export async function cookieDe(app, usuario, password) {
  const res = await request(app).post('/api/auth/login').send({ usuario, password });
  return res.headers['set-cookie'][0].split(';')[0];
}

/** Abre el registro de una posada y registra invitados; devuelve [{ invitado, token }]. */
export async function registrarInvitados(app, agente, posada, nombres) {
  await agente.post(`/api/posadas/${posada.id}/control`).send({ accion: 'abrir_registro' });
  const r = [];
  for (const nombre of nombres) {
    const res = await request(app).post(`/api/p/${posada.slug}/registro`).field('nombre', nombre);
    if (res.status !== 201) throw new Error(`Registro de ${nombre} falló (${res.status}): ${res.body.error}`);
    r.push(res.body);
  }
  return r;
}
