# CLAUDE.md — Los Premios de la Posada 🎄

Plataforma de votaciones en vivo para posadas navideñas (multi-posada, admins, invitados con QR y selfie, pantalla TV, ceremonia de premiación).
**La especificación completa y fuente de verdad es `docs/SPEC.md`. Léela antes de cualquier cambio.** Si algo del código contradice la SPEC, gana la SPEC; si la SPEC es ambigua, pregunta antes de inventar.

## Stack (no cambiar sin preguntar)
Node.js 24 LTS · Express 5 · Socket.io · SQLite (better-sqlite3) · Zod · bcryptjs · jsonwebtoken · sharp · multer · qrcode · helmet · express-rate-limit · pino · canvas-confetti.
Frontend: HTML + CSS + JS vanilla con módulos ES, **sin frameworks ni bundler**. Pruebas: node:test + supertest + socket.io-client. Despliegue: Docker Compose + Caddy.

## Comandos
- `npm run dev` → servidor con `node --watch` en http://localhost:3000
- `npm test` → todas las pruebas
- `npm run lint` → ESLint (config plana, reglas recomendadas)
- `docker compose up -d --build` → producción

## Convenciones
- Código en JavaScript (ESM, `"type": "module"`). Nombres del dominio en español sin acentos (`posada`, `invitado`, `categoria`, `voto`, `ceremonia`); términos técnicos en inglés (`router`, `handler`, `snapshot`).
- **Toda** la interfaz y los mensajes al usuario en español de México, con tono navideño.
- La lógica de negocio vive en `src/services/`; las rutas y los sockets solo validan, llaman a servicios y difunden snapshots.
- Validar **todas** las entradas con Zod (`.strict()`), en REST y en sockets.
- Verificar la propiedad de la posada en cada operación de admin (404 si no es suya).
- Frontend: jamás usar `innerHTML` con datos de usuario; usar `textContent`/creación de nodos. Sin scripts inline (CSP estricta).
- Sin CDNs: fuentes, librerías y sonidos se sirven desde el propio servidor.
- Votos anónimos: nunca exponer quién votó por quién.
- El servidor es la fuente de verdad de estados y temporizadores.
- Sonidos: sintetizados con Web Audio API; cualquier archivo de audio agregado debe ser CC0 y registrarse en `CREDITS.md`.

## Forma de trabajo
- Trabaja por las fases del plan; al terminar cada una: corre `npm test` y `npm run lint`, haz un commit con Conventional Commits en español (`feat: registro de invitados con selfie`), resume lo hecho y **espera mi confirmación** antes de seguir.
- Escribe pruebas junto con cada servicio (sobre todo votación, ranking, ceremonia y permisos).
- No agregues dependencias fuera del stack sin preguntarme.
- Nunca subas `.env`, la base de datos ni fotos al repositorio.
