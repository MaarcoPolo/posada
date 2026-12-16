// Respaldo en caliente de la BD con la API de backup de better-sqlite3 (seguro aunque la app esté escribiendo).
//   node src/db/backup.js <archivo-destino>     (usa DATA_DIR, por defecto ./data)
import Database from 'better-sqlite3';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function respaldar(dataDir, destino) {
  const db = new Database(join(dataDir, 'posada.db'), { readonly: true, fileMustExist: true });
  try {
    await db.backup(destino);
  } finally {
    db.close();
  }
  return destino;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destino = process.argv[2];
  if (!destino) {
    console.error('Uso: node src/db/backup.js <archivo-destino>');
    process.exit(1);
  }
  respaldar(process.env.DATA_DIR ?? './data', destino)
    .then((d) => console.log(`✅ Base de datos respaldada en ${d}`))
    .catch((e) => {
      console.error(`❌ ${e.message}`);
      process.exit(1);
    });
}
