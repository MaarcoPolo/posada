# Plan de implementación — Los Premios de la Posada 🎄

> Estado: **aprobado el 2026-12-16.** Las decisiones D1–D4 ya están incorporadas en `docs/SPEC.md`. La fuente de verdad sigue siendo `docs/SPEC.md`; este documento solo registra cómo la vamos a construir y las decisiones tomadas donde la SPEC es ambigua.

## 1. Resumen (qué vamos a construir)

1. Un servidor Node 24 + Express 5 + Socket.io con SQLite (better-sqlite3) que aloja **muchas posadas** a la vez.
2. Tres tipos de cuenta: **dueño** (uno, creado por env), **admins** (creados por el dueño con contraseña temporal compartida por WhatsApp) e **invitados** (sin cuenta, token por dispositivo).
3. El admin crea su posada (título por defecto "Los Premios de {nombre} {año}"), sus categorías (con sugerencias navideñas) y un **QR personalizable** con tarjeta imprimible.
4. Los invitados escanean el QR, ponen su nombre (único sin acentos/mayúsculas) y una selfie opcional que el servidor limpia (512×512 WebP, sin EXIF).
5. Una **pantalla TV** sin login (URL con llave secreta) muestra el lobby con el mosaico de selfies que crece en vivo.
6. Al iniciar la votación se cierra el registro y las categorías se votan **una tras otra, automáticamente**: voto definitivo y anónimo.
7. Cada categoría cierra cuando vota todo el quórum, se acaba el temporizador del servidor o el admin la fuerza; después se abre la siguiente sin revelar resultados.
8. Al final, una **ceremonia** con la secuencia congelada (10→8, 7→4, podio 3→1 por categoría y luego el ranking general), que el admin controla desde su celular y que se puede retomar si algo se reinicia.
9. Todo con temas navideños mexicanos, fuentes autoalojadas, efectos de sonido sintetizados con Web Audio (cero licencias) y frontend vanilla sin compilación.
10. Se despliega con Docker Compose + Caddy (HTTPS), con respaldos rotativos y pruebas automáticas de cada regla de §10.

## 2. Ambigüedades, contradicciones y riesgos

### 2.1 Decisiones del usuario (aprobadas: D1–D3 tal como se propusieron ➜, D4 modificada)

| # | Tema | Problema | Propuesta |
|---|---|---|---|
| D1 | **Pasos de la ceremonia** | No queda claro si cada lugar es un "Siguiente" del admin o si cada grupo es un solo paso. | ➜ Un paso = un grupo (intro · 10→8 · 7→4), y dentro del grupo los lugares aparecen solos, uno por uno. El **podio se divide en 3 pasos** (3.º, 2.º, 1.º) para que el admin controle el suspenso. Los empatados se revelan juntos en el mismo paso. |
| D2 | **"Ver conteo en vivo" rompe el anonimato** | Si el admin ve el conteo por nominado *y* la TV ilumina la cara de quien acaba de votar, puede deducir quién votó por quién (sobre todo con poca gente). | ➜ El conteo en vivo del admin se actualiza **en lotes cada 10 s** (no voto por voto) y solo se envía a los sockets de admin que activaron el interruptor (sala aparte). Alternativa más estricta: mostrar el conteo solo de categorías ya cerradas. |
| D3 | **Invitado que pierde su token** | Se acaba la pila, borra datos o abre el QR desde el navegador interno de WhatsApp/Instagram (otro `localStorage`). Durante la votación ya no puede volver a entrar. | ➜ Agregar una acción del admin "🔗 Enlace de reingreso" para un invitado: rota su token y muestra un QR/enlace de un solo uso. Es poco código y salva la fiesta. (Fuera de esto, el admin puede borrar duplicados en `registro`.) |
| D4 | **Temporizador por categoría** | `timer_segundos` es "duración por defecto de cada categoría", lo que sugiere que se podría ajustar por categoría. | ✅ **Decidido por el usuario:** cada categoría dura 1 o 2 min (solo esos valores, sin "sin temporizador"). El admin lo elige por categoría mientras esté pendiente, y durante la votación tiene un botón "+30 s" que se puede presionar varias veces. |

### 2.2 Decisiones que tomo yo salvo que digas otra cosa

- **QR propio a partir de la matriz.** La librería `qrcode` no dibuja módulos redondeados ni iconos. Uso `QRCode.create()` para sacar la matriz y genero **mi propio SVG** (cuadrados o redondeados + icono central con fondo circular, corrección H). El PNG de 1024 px se obtiene rasterizando ese SVG con `sharp`. La vista previa en vivo del panel pide el SVG al servidor con *debounce*, así que no hay que mandar `qrcode` al navegador.
- **Iconos del QR dibujados en SVG, no como emoji.** `sharp`/librsvg en Docker no dibuja bien los emojis de color (falta la fuente). Dibujo 7 iconos sencillos en SVG (árbol, estrella, Santa, piñata, muñeco de nieve, campana, regalo); en la interfaz se eligen con su emoji.
- **Contenido del QR = `PUBLIC_URL` + `/p/{slug}`.** La SPEC menciona tanto `DOMINIO` como `PUBLIC_URL`: `PUBLIC_URL` sirve también en desarrollo (`http://192.168.x.x:3000`) y `DOMINIO` queda solo para Caddy.
- **Cambios mínimos al modelo de datos (§9.3):**
  - `usuarios.sesion_version`: va dentro del JWT. Al restablecer la contraseña o desactivar a un admin se incrementa, y sus sesiones abiertas mueren al instante. Además, `activo` se revisa en cada petición, no solo al hacer login.
  - `posadas.ceremonia_auto_segundos` (N del modo automático, por defecto 8) y `posadas.ceremonia_auto` (0/1), para retomar el modo automático tras un reinicio.
- **Transición entre categorías.** Al cerrar una categoría, la siguiente queda `votando` con `abierta_en = ahora + 3.5 s` y `cierra_en = abierta_en + timer`. Los votos que lleguen antes de `abierta_en` se rechazan. Así el temporizador no corre durante la animación y todo sobrevive a un reinicio.
- **Quórum reevaluado al marcar ausente.** Si el admin marca como ausente al único que faltaba, la categoría se cierra con motivo `todos`. Desmarcarlo nunca reabre nada.
- **`version` del snapshot** = contador en memoria que arranca en `Date.now()`. Siempre crece, también después de un reinicio, y no ocupa columna.
- **Rate limit de registro.** 80 por cada 10 min por IP podría bloquear una posada de 100 personas con el mismo Wi-Fi. ➜ Límite = `max(80, max_invitados × 1.5)` por IP y posada.
- **Normalización de nombres.** NFD, quitar diacríticos, minúsculas y colapsar espacios. Ojo: así "Peña" y "Pena" cuentan como el mismo nombre (me parece aceptable).
- **Selfies de iPhone (HEIC).** El cliente siempre recorta y recomprime en `<canvas>` a JPEG ≤ 1024 px antes de subir, así que el servidor casi nunca recibe HEIC (el `sharp` precompilado no lo decodifica). Si llega algo indecodificable, se rechaza con un mensaje amable.
- **Librerías del navegador sin CDN ni bundler.** El cliente de Socket.io sale de `/socket.io/socket.io.esm.min.js` (lo sirve el propio servidor). `canvas-confetti` y las fuentes `@fontsource/nunito` y `@fontsource/mountains-of-christmas` se sirven desde `node_modules` bajo `/vendor/…`. `canvas-confetti` se usa con `useWorker: false` para no abrir `worker-src blob:` en la CSP.
- **CSP con WebSocket.** Además de `'self'`, se agrega `wss://{DOMINIO}` explícito para navegadores viejos que no consideran `wss:` dentro de `'self'`.
- **El dueño no crea posadas.** Si quiere organizar una, se crea un admin para sí mismo.
- **`src/app.js` separado de `src/server.js`.** `createApp({ config, db })` sin `listen`, para que supertest y socket.io-client levanten instancias aisladas con una BD temporal por archivo de prueba. Es la única desviación de la estructura de §9.2.
- **Dependencias de desarrollo extra.** `eslint`, `@eslint/js` y `globals` (las necesita la config plana de ESLint), además de `supertest` y `socket.io-client`. No agrego nada más.
- **Login.** La landing `/` es el formulario de login y, según el rol, redirige a `/owner` o `/admin`. El JWT se revisa en cada petición; si `debe_cambiar_password` está activo, todo responde 403 menos `cambiar-password`, `yo` y `logout`.

### 2.3 Riesgos técnicos

- **Probar en celulares durante el desarrollo.** Con `http://IP-LAN` no hay *secure context*: Wake Lock no funciona y la cámara puede pedir más permisos. Todo debe degradarse sin romperse. Para probarlo de verdad conviene un túnel HTTPS o el servidor ya desplegado.
- **iOS Safari suspende las pestañas en segundo plano.** El socket se cae seguido y depende de la reconexión con snapshot completo, así que la pruebo desde la Fase 3.
- **Módulos nativos** (`better-sqlite3`, `sharp`). Hay binarios precompilados para glibc x64/arm64, por eso la imagen es `node:24-slim` (Debian) y no Alpine.
- **Borrar una posada en vivo.** Hay que cancelar sus timers (votación y modo automático) y desconectar sus sockets antes de borrar filas y fotos.
- **Fuga de la llave de TV en logs.** La `k` viaja en el query string. Se redacta en los logs de pino; en Caddy no habilitamos el access log por defecto.
- **Anonimato estadístico.** Con muy pocos votos, el ranking de la ceremonia puede dejar adivinar votos. Es inherente al juego y no lo mitigamos (solo D2).

## 3. Fases

Ajustes respecto a tu propuesta (el orden se mantiene):
- **Fase 3** incluye la base de Socket.io (handshake de los 3 roles y snapshots) y un `sfx.js` mínimo (campanita del lobby), porque el lobby en vivo lo necesita. El resto de los sonidos va en la Fase 5.
- **Fase 4** crea una primera versión de `scripts/simular-posada.js`: N invitados falsos que se registran y votan. Probar la votación a mano con 3–4 celulares es lento; en la Fase 6 se amplía para recorrer la ceremonia.
- Las pruebas de cada punto de §10 se escriben **en la fase donde nace esa lógica**. La Fase 6 solo cubre lo transversal.

### Fase 1 — Base, BD, auth, panel del dueño

**Archivos**
- `package.json` (`"type": "module"`, `engines.node >= 24`). Scripts: `dev` = `node --watch --env-file-if-exists=.env src/server.js`, `start`, `test` = `node --test tests/`, `lint` = `eslint .`.
- `eslint.config.js`, `.env.example`.
- `src/config.js` (Zod sobre `process.env`; aborta si `JWT_SECRET` < 32, etc.), `src/app.js`, `src/server.js`, `src/logger.js` (pino con *redact* de tokens, contraseñas y `k`).
- `src/db/schema.sql`, `index.js` (WAL, `foreign_keys = ON`), `migrate.js` (`PRAGMA user_version`), `seed-owner.js`.
- `src/middleware/auth.js` (JWT de la cookie, `activo` y `sesion_version`, `requireRol`, bloqueo por cambio obligatorio), `validate.js` (Zod `.strict()` para body, params y query), `errors.js`, `rateLimits.js` (login 5 intentos por 15 min por usuario + IP).
- `src/services/usuarios.js` (crear admin, contraseña temporal tipo `Nieve-Ponche-4821`, restablecer, activar/desactivar, cambiar contraseña), `tokens.js` (JWT, `randomBytes`, `sha256`, comparación en tiempo constante), `configuracion.js` (WhatsApp de contacto validado E.164/MX).
- `src/schemas/auth.js`, `owner.js`; `src/routes/auth.js`, `owner.js`, `publico.js` (`/api/publico/contacto`); `GET /health`.
- `public/index.html` (landing + login + "¿Olvidaste tu contraseña?" con WhatsApp), `public/owner/index.html`, `public/admin/index.html` (por ahora: cambio obligatorio de contraseña y "Mis posadas" vacío).
- `public/js/lib/api.js`, `dom.js`; `public/js/owner/*.js`; `public/js/login.js`.
- `public/css/base.css`, `temas.css` (los 3 temas con variables en `[data-tema]`), `panel.css`; fuentes servidas en `/vendor/fonts`.

**Pruebas**
- `tests/helpers.js`: app con BD temporal y dueño sembrado.
- `tests/auth.test.js` (§10.1): login, mensajes genéricos, cambio obligatorio, admin desactivado bloqueado (y su sesión abierta también), rate limit de login.
- `tests/owner.test.js` (§10.3, parte de admins): solo el dueño crea, restablece y desactiva; el admin recibe 403; la contraseña temporal solo se devuelve una vez.

**Cómo probarla tú**
`cp .env.example .env` → `npm run dev`. Luego:
1. Entra como dueño, crea un admin y usa "Copiar" y "Enviar por WhatsApp".
2. En otra ventana de incógnito entra como ese admin: te obliga a cambiar la contraseña.
3. Desactívalo desde el dueño: su sesión muere.
4. Configura el WhatsApp de contacto y prueba "¿Olvidaste tu contraseña?".

### Fase 2 — Posadas, categorías, QR y tarjeta

**Archivos**
- `src/schemas/posadas.js`, `categorias.js`.
- `src/services/posadas.js`: alta con título por defecto (año en `America/Mexico_City` vía `Intl`), edición, máquina de estados con transiciones válidas, `slug` de 10 caracteres sin ambiguos, `tv_key`, regenerar ambos.
- `src/services/categorias.js`: CRUD, orden, validación de un solo emoji con `Intl.Segmenter` + `\p{Extended_Pictographic}`, límite de 30, sugerencias.
- `src/services/qr.js`: matriz → SVG propio, PNG de 1024 px con `sharp`, contraste WCAG ≥ 4.5.
- `src/middleware/propiedad.js` (posada ajena → 404); `src/routes/posadas.js`, `categorias.js`.
- `public/js/admin/`: `app.js` (router por hash, pensado para celular), `posadas.js`, `editor.js`, `categorias.js` (subir/bajar + arrastrar), `qr.js` (vista previa en vivo, descargas, regenerar, URL de TV con copiar/regenerar).
- `public/admin/tarjeta.html` + `public/js/admin/tarjeta.js` (media carta y pantalla, `@media print`, marco del tema).
- `public/img/qr-iconos/*.svg`, decoración del marco.

**Pruebas**
- `tests/posadas.test.js` (§10.2 y §10.4): un admin recibe 404 al leer o modificar la posada de otro (todas las rutas); título por defecto con el año; transiciones inválidas rechazadas.
- `tests/categorias.test.js`: CRUD y orden solo en `borrador`/`registro`, máximo 30, emoji inválido rechazado.
- `tests/qr.test.js`: contraste insuficiente rechazado, el SVG decodifica la URL correcta, regenerar invalida el slug anterior.

**Cómo probarla tú**
1. Crea una posada y revisa el título por defecto.
2. Agrega sugerencias y reordénalas.
3. Personaliza el QR (prueba un contraste malo).
4. Descarga el PNG/SVG y **escanéalo con tu celular**.
5. Imprime la tarjeta en PDF.
6. Entra con un segundo admin y verifica que no ve la posada.

### Fase 3 — Invitados, selfies, Socket.io base y lobby de la TV

**Archivos**
- `src/services/invitados.js` (normalizar, registrar, cambiar selfie, renombrar, ausente, borrar) y `fotos.js` (`sharp` → 512×512 WebP q80 sin metadatos, nombre `randomBytes(16)`, borrado de archivos).
- `src/services/snapshot.js`: un snapshot por rol, sin conteos.
- `src/routes/publico.js` (`/api/p/:slug`, `registro` multipart con `multer` en memoria y 5 MB, `foto`, `yo`), `invitados.js` (admin), `media.js`.
- `src/sockets/index.js`, `auth.js` (handshake de admin con cookie y propiedad, invitado con `sha256`, TV con `timingSafeEqual`), `handlers.js` (`estado:pedir`; emitir `invitado:nuevo`).
- `public/p/index.html`, `public/js/invitado/` (`app.js`, `registro.js`, `selfie.js`: recorte cuadrado y compresión en canvas).
- `public/tv/index.html`, `public/js/tv/` (`app.js` con "🔔 Encender la posada", pantalla completa y Wake Lock; `lobby.js`).
- `public/js/lib/socket.js` (reconexión y snapshot), `avatar.js` (iniciales + gorrito SVG), `nieve.js`, `sfx.js` (por ahora solo campanita).
- Panel del admin: lista de invitados en vivo (renombrar, borrar foto, borrar, ausente), abrir/pausar registro.
- `public/css/invitado.css`, `tv.css`.

**Pruebas**
- `tests/registro.test.js` (§10.5): nombre duplicado con mayúsculas/acentos, fuera de `registro`, `max_invitados`.
- `tests/fotos.test.js` (§10.6): un archivo que no es imagen se rechaza; un JPEG con EXIF/GPS sale como WebP sin metadatos.
- `tests/sockets-auth.test.js`: handshakes inválidos rechazados en los 3 roles; un admin ajeno no entra.

**Cómo probarla tú**
1. Pon `PUBLIC_URL=http://<IP-de-tu-PC>:3000` y abre el registro.
2. Escanea con 2–3 celulares o pestañas de incógnito, con y sin selfie.
3. Abre la TV en otra ventana: el mosaico crece con campanita.
4. Recarga el celular: ya no pide registro.
5. Corta el Wi-Fi del celular y vuelve: se reconecta.

### Fase 4 — Votación en vivo

**Archivos**
- `src/services/votacion.js`: iniciar (≥ 3 invitados, ≥ 1 categoría), votar, cierre idempotente con motivo, avance con transición, omitir, ausente con reevaluación del quórum, paso a `ceremonia`.
- `src/services/timers.js`: programar y cancelar; recuperación al arrancar (vencidas → cierre inmediato).
- `src/schemas/socket.js`.
- Sockets: `votar` con ack y rate limit de 5/s; `voto:progreso`; `categoria:transicion`; sala de conteo en vivo del admin (D2).
- `POST /posadas/:id/control` (las acciones de votación).
- Frontend:
  - `js/invitado/votacion.js` (cuadrícula, confirmación, espera con cuántos faltan, `vibrate`, Wake Lock).
  - `js/tv/votando.js` y `transicion.js` (temporizador circular con `serverNow`, progreso, caras iluminadas, tic en los últimos 5 s).
  - `js/admin/control.js` (iniciar, forzar, omitir, ausentes, interruptor de conteo).
  - `js/lib/reloj.js` (desfase con el servidor).
- `scripts/simular-posada.js` v1 (N invitados que se registran y votan al azar).

**Pruebas**
- `tests/votacion-inicio.test.js` (§10.7).
- `tests/votos.test.js` (§10.8): token de otra posada, doble voto, autovoto, categoría no activa y voto durante la transición.
- `tests/quorum.test.js` (§10.9): cierre al votar el último, avance automático, los ausentes no cuentan, marcar ausente al último cierra la categoría.
- `tests/timers.test.js` (§10.10): timer de 1 s, reinicio simulado (crear app nueva sobre la misma BD) que reprograma o cierra las vencidas.
- `tests/privacidad.test.js` (§10.13): ningún snapshot ni evento de invitado/TV contiene conteos ni votante→nominado.

**Cómo probarla tú**
1. `node scripts/simular-posada.js --invitados 8` con la TV abierta, más tu celular como un invitado real.
2. Prueba forzar cierre, omitir, marcar ausente y un timer de 20 s.
3. **Mata el servidor a media categoría** y vuelve a levantarlo.

### Fase 5 — Ceremonia, ranking, sonidos y pulido

**Archivos**
- `src/services/ranking.js` (funciones puras): competencia 1-1-3, solo ≥ 1 voto, corte en el lugar 10 con los empatados incluidos, grupos por posición (8–10, 4–7, 1–3) que se ajustan, general con desempate por 1.º y luego 2.º lugares.
- `src/services/ceremonia.js`: construir y congelar `ceremonia_pasos`, siguiente/anterior, modo automático con timer del servidor recuperable, finalizar.
- `GET /p/:slug/mis-premios`.
- Frontend:
  - `js/tv/ceremonia.js` (intro, grupos, podio, confeti) y `final.js`.
  - `js/admin/ceremonia.js` (◀ ▶ y modo automático con N).
  - `js/invitado/premios.js` ("📺 ¡Mira la pantalla!" y "Tus premios").
- `js/lib/sfx.js` completo: campanita, tic, cierre, redoble, golpe, fanfarria, pop; música de caja musical (Jingle Bells / Noche de Paz) con toggle; reemplazo por `/sounds/*.mp3|ogg` si existen.
- SVG decorativos (papel picado, esferas, luces, piñata), transiciones, `prefers-reduced-motion`, revisión de tipografía en TV con `clamp()`.
- `CREDITS.md`.

**Pruebas**
- `tests/ranking.test.js` (§10.11): todos los casos de la SPEC, más un empate en el podio y una categoría sin votos.
- `tests/ceremonia.test.js` (§10.12): la secuencia queda congelada (votos o renombres posteriores no la cambian), se retoma en el mismo paso tras un reinicio, anterior/siguiente en los límites, modo automático.

**Cómo probarla tú**
1. Corre el simulador hasta `ceremonia`.
2. Recorre la ceremonia desde el celular.
3. Recarga la TV a la mitad y reinicia el servidor: debe quedar en el mismo paso.
4. Llega al final y revisa "Tus premios" en tu celular.
5. Activa "reducir movimiento" en el sistema y vuelve a mirar.

### Fase 6 — Endurecimiento, despliegue y simulación completa

**Archivos**
- Auditoría contra §9.6 y correcciones.
- `tests/seguridad.test.js`: cabeceras CSP/helmet, campos desconocidos rechazados, JSON > 100 kb rechazado, sin stack trace en producción, cookie `secure`/`httpOnly`/`SameSite`.
- `Dockerfile` multi-etapa (`node:24-slim`, `npm ci --omit=dev`, usuario no root, `HEALTHCHECK`), `docker-compose.yml` (`app` + `caddy` en el profile `caddy`), `Caddyfile`, `.dockerignore`.
- `scripts/backup.sh` (llama a `src/db/backup.js` con la API de backup de better-sqlite3 dentro del contenedor + tar de las fotos, rotación de 7) y cron documentado.
- `scripts/simular-posada.js` v2: 15 invitados, todas las categorías y la ceremonia completa.
- `README.md` completo (desarrollo local, variables, despliegue con dominio y DNS, alternativa con Nginx para WebSockets, respaldo/restauración, primer admin).

**Cómo probarla tú**
1. `docker compose --profile caddy up -d --build` en tu servidor y abre el dominio con HTTPS.
2. `/health`.
3. `node scripts/simular-posada.js --url https://tu-dominio --invitados 15`.
4. Corre `backup.sh` y restaura en una carpeta aparte.

## 4. Forma de trabajo por fase

Implementar → `npm test` → `npm run lint` → commit Conventional Commits en español → resumen → **esperar tu confirmación**.
