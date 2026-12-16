import { readFileSync } from 'node:fs';

const leer = (archivo) => readFileSync(new URL(archivo, import.meta.url), 'utf8');

/**
 * Migraciones en orden. La posición en el arreglo + 1 es el número de versión (PRAGMA user_version).
 * Nunca se edita una migración ya publicada: se agrega una nueva al final.
 */
const MIGRACIONES = [() => leer('./schema.sql')];

export function migrar(db) {
  const actual = db.pragma('user_version', { simple: true });
  for (let v = actual; v < MIGRACIONES.length; v++) {
    db.transaction(() => {
      db.exec(MIGRACIONES[v]());
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  return db.pragma('user_version', { simple: true });
}
