import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { crearApp } from '../src/app.js';
import { cargarConfig } from '../src/config.js';
import { abrirDb } from '../src/db/index.js';
import { sembrarOwner } from '../src/db/seed-owner.js';
import { crearLogger } from '../src/logger.js';

export const OWNER = { usuario: 'dueno', password: 'Dueno-Secreto-123' };

/** Levanta una app aislada con su propia BD temporal. Llamar a cerrar() al terminar. */
export function crearEntorno(envExtra = {}) {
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
  const ctx = { config, db, logger };
  const app = crearApp(ctx);
  return {
    ...ctx,
    app,
    cerrar() {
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
