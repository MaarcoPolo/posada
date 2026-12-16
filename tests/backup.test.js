// Respaldo en caliente de la BD (scripts/backup.sh usa src/db/backup.js).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { respaldar } from '../src/db/backup.js';
import { crearAdminListo, crearEntorno, crearPosada } from './helpers.js';

test('el respaldo copia la BD completa aunque esté abierta', async () => {
  const env = crearEntorno();
  const dir = mkdtempSync(join(tmpdir(), 'posada-respaldo-'));
  try {
    const { agente } = await crearAdminListo(env.app);
    await crearPosada(agente, { nombre: 'Posada respaldada' });
    const destino = await respaldar(env.config.dataDir, join(dir, 'copia.db'));
    const copia = new Database(destino, { readonly: true });
    assert.equal(copia.prepare('SELECT nombre FROM posadas').get().nombre, 'Posada respaldada');
    assert.equal(copia.prepare('SELECT COUNT(*) n FROM usuarios').get().n, 2);
    assert.ok(copia.pragma('user_version', { simple: true }) >= 1);
    copia.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
    env.cerrar();
  }
});
