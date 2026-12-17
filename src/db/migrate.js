import { readFileSync } from 'node:fs';
import { codigoTvUnico } from '../services/tokens.js';

const leer = (archivo) => readFileSync(new URL(archivo, import.meta.url), 'utf8');

/**
 * Migraciones en orden. La posición en el arreglo + 1 es el número de versión (PRAGMA user_version).
 * Nunca se edita una migración ya publicada: se agrega una nueva al final.
 */
const MIGRACIONES = [
  (db) => db.exec(leer('./schema.sql')),
  // 2: código corto para abrir la TV.
  (db) => {
    db.exec('ALTER TABLE posadas ADD COLUMN tv_codigo TEXT; CREATE UNIQUE INDEX posadas_tv_codigo ON posadas (tv_codigo);');
    for (const { id } of db.prepare('SELECT id FROM posadas').all()) {
      db.prepare('UPDATE posadas SET tv_codigo = ? WHERE id = ?').run(codigoTvUnico(db), id);
    }
  },
];

export function migrar(db) {
  const actual = db.pragma('user_version', { simple: true });
  for (let v = actual; v < MIGRACIONES.length; v++) {
    db.transaction(() => {
      MIGRACIONES[v](db);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  return db.pragma('user_version', { simple: true });
}
