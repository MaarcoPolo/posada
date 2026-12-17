import { EventEmitter } from 'node:events';
import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { logPeticiones } from './logger.js';
import { manejadorErrores, noEncontradoApi } from './middleware/errors.js';
import { mismoOrigen, requiereSesion } from './middleware/auth.js';
import { rutasAuth } from './routes/auth.js';
import { rutasSugerencias } from './routes/categorias.js';
import { rutasOwner } from './routes/owner.js';
import { rutasPosadas } from './routes/posadas.js';
import { rutasMedia } from './routes/media.js';
import { rutasInvitado, rutasPublico } from './routes/publico.js';
import { crearTimers } from './services/timers.js';
import { evaluarQuorum } from './services/votacion.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = join(RAIZ, 'public');
const MODULOS = join(RAIZ, 'node_modules');

function cabecerasSeguridad(config) {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'", config.wsUrl],
        mediaSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(config.produccion ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    // En desarrollo se entra por http://IP-LAN; HSTS solo tiene sentido con HTTPS.
    strictTransportSecurity: config.produccion,
  });
}

/**
 * Construye la app de Express sin escuchar en ningún puerto (así la usan las pruebas).
 * ctx = { config, db, logger }
 */
export function crearApp(ctx) {
  const { config, logger } = ctx;
  // Bus de eventos interno: los servicios avisan cambios y los sockets/timers reaccionan.
  ctx.eventos ??= new EventEmitter();
  ctx.timers ??= crearTimers();
  // Marcar ausente al último que faltaba por votar cierra la categoría.
  ctx.eventos.on('invitado:ausente', (posadaId) => evaluarQuorum(ctx, posadaId));
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(cabecerasSeguridad(config));
  app.use(logPeticiones(logger));

  app.get('/health', (req, res) => {
    ctx.db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });

  // API
  const api = express.Router();
  api.use(express.json({ limit: '100kb' }));
  api.use(mismoOrigen);
  api.use('/auth', rutasAuth(ctx));
  api.use('/publico', rutasPublico(ctx));
  api.use('/p', rutasInvitado(ctx));
  api.use('/owner', rutasOwner(ctx));
  api.use('/posadas', rutasPosadas(ctx));
  api.use('/categorias', requiereSesion(ctx, { roles: ['admin'] }), rutasSugerencias());
  api.use(noEncontradoApi);
  app.use('/api', api);
  app.use('/media', rutasMedia(ctx));

  // Archivos estáticos (sin CDNs: fuentes y librerías del navegador salen de node_modules).
  const estatico = { index: false, redirect: false, maxAge: config.produccion ? '1h' : 0 };
  app.use('/vendor/fonts/nunito', express.static(join(MODULOS, '@fontsource/nunito/files'), estatico));
  app.use(
    '/vendor/fonts/mountains-of-christmas',
    express.static(join(MODULOS, '@fontsource/mountains-of-christmas/files'), estatico),
  );
  app.use('/vendor/confetti', express.static(join(MODULOS, 'canvas-confetti/dist'), estatico));
  app.use(express.static(PUBLIC, estatico));

  // Páginas
  const pagina = (archivo) => (req, res) => res.sendFile(join(PUBLIC, archivo));
  app.get('/', pagina('index.html'));
  app.get('/admin', pagina('admin/index.html'));
  app.get('/owner', pagina('owner/index.html'));
  app.get('/admin/tarjeta', pagina('admin/tarjeta.html'));
  app.get('/p/:slug', pagina('p/index.html'));
  app.get('/tv', pagina('tv/index.html'));
  app.get('/tv/:codigo', pagina('tv/index.html'));

  app.use(manejadorErrores(logger, config));
  return app;
}
