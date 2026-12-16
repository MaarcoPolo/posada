import { createServer } from 'node:http';
import { crearApp } from './app.js';
import { cargarConfig } from './config.js';
import { abrirDb } from './db/index.js';
import { sembrarOwner } from './db/seed-owner.js';
import { crearLogger } from './logger.js';
import { recuperarCeremonias } from './services/ceremonia.js';
import { recuperarTimers } from './services/votacion.js';
import { iniciarSockets } from './sockets/index.js';

let config;
try {
  config = cargarConfig();
} catch (e) {
  console.error(`\n❌ ${e.message}\n`);
  process.exit(1);
}

const logger = crearLogger(config);
const db = abrirDb(config.dataDir);
sembrarOwner(db, config, logger);

const ctx = { config, db, logger };
const servidor = createServer(crearApp(ctx));
iniciarSockets(ctx, servidor);
// Si el servidor se reinició a media votación, se reprograman los cierres (y se cierran los vencidos).
const recuperadas = recuperarTimers(ctx);
if (recuperadas) logger.info({ recuperadas }, 'Temporizadores de votación recuperados');
const ceremonias = recuperarCeremonias(ctx);
if (ceremonias) logger.info({ ceremonias }, 'Modo automático de ceremonias retomado');

servidor.listen(config.puerto, () => {
  logger.info({ puerto: config.puerto, url: config.publicUrl, entorno: config.entorno }, '🎄 Los Premios de la Posada listos');
});

function apagar(senal) {
  logger.info({ senal }, 'Apagando…');
  ctx.timers.detenerTodo();
  servidor.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', apagar);
process.on('SIGINT', apagar);
