# Especificación — "Los Premios de la Posada" 🎄

Plataforma web multi-posada para votaciones en vivo durante posadas navideñas. Cada anfitrión (admin) crea su posada con sus categorías; los invitados se registran escaneando un QR, se toman una selfie opcional y votan desde su celular; todo se ve en tiempo real en una pantalla (TV) y al final hay una ceremonia de premiación animada.

Idioma de toda la interfaz: **español de México**. Zona horaria: **America/Mexico_City**.

---

## 1. Roles

| Rol | Descripción | Autenticación |
|---|---|---|
| **Dueño (owner)** | Dueño del servidor. Único que crea cuentas de admin, restablece contraseñas, activa/desactiva admins, ve y **borra** posadas, y configura su número de WhatsApp de contacto. | Usuario + contraseña. Se crea en el primer arranque desde variables de entorno (`OWNER_USUARIO`, `OWNER_PASSWORD`, `OWNER_NOMBRE`). Solo existe uno. |
| **Admin** | Anfitrión de posadas. Crea y configura sus posadas, categorías y QR, y controla la votación y la ceremonia. **No** puede registrarse solo ni borrar posadas. | Usuario + contraseña (cuenta creada por el dueño). JWT en cookie httpOnly. |
| **Invitado** | Persona en la posada. Se registra libremente con su nombre (+ selfie opcional) escaneando el QR. Pertenece a **una sola posada**. Vota y es nominado. | Token aleatorio por dispositivo, ligado a la posada. |
| **Pantalla TV** | Vista de solo lectura para proyectar. | Dirección corta `/tv` + código de 4 números de la posada (`tv_codigo`). Sin login. |

Reglas:
- Cada posada tiene exactamente **un admin dueño**. Un admin puede tener varias posadas.
- Un admin solo puede ver y modificar **sus** posadas (validar propiedad en cada endpoint y evento).
- El dueño puede ver todas las posadas, pero no controla la votación de nadie.

### 1.1 Gestión de cuentas (sin correo)
- No hay registro público de admins ni recuperación por email.
- El dueño crea un admin con: nombre, usuario, teléfono (opcional). El sistema genera una **contraseña fácil** de dictar y teclear (ej. `ponche4821`) que se muestra **una sola vez** con un botón "Copiar" y un botón "Enviar por WhatsApp" (`https://wa.me/<telefono>?text=<mensaje prellenado con usuario, contraseña y URL de acceso>`).
- "Restablecer contraseña" (dueño) genera una nueva del mismo modo.
- El admin entra directo con esa contraseña: **no se le obliga a cambiarla** (la cuenta solo se usa lo que dura la posada). Si quiere, puede cambiarla desde el menú de cuenta (mínimo 6 caracteres).
- En la pantalla de login del admin: enlace "¿Olvidaste tu contraseña?" → mensaje "Contacta al administrador del sistema" con botón de WhatsApp hacia el **número de contacto configurado por el dueño** (`wa.me` con mensaje prellenado: "Hola, necesito restablecer mi contraseña de Los Premios de la Posada. Mi usuario es: ").
- El número de contacto se edita en el panel del dueño (sección Configuración), se valida como número mexicano/E.164 y se guarda en la tabla `configuracion`.
- El dueño puede desactivar un admin (no puede iniciar sesión; sus posadas siguen existiendo).

---

## 2. La posada

### 2.1 Datos
- `nombre` (requerido, 2–40 caracteres). Ej.: "Familia Olivares", "La Oficina".
- `titulo`: por defecto **"Los Premios de {nombre} {año}"**, donde `{año}` es el año en curso (zona horaria de México) calculado automáticamente al crear. El admin puede sobrescribir el título; si lo deja vacío se usa el de por defecto.
- `fecha`, `hora`, `lugar`, `anfitrion`, `mensaje_bienvenida` (opcionales, con límites de longitud).
- `tema`: `clasica` | `nevada` | `mexicana` (ver §7).
- `timer_segundos`: duración por defecto de las categorías nuevas. Solo se permiten **60 o 120** (1 o 2 minutos); por defecto 60. No existe "sin temporizador".
- `permitir_autovoto`: boolean, por defecto `false`.
- `max_invitados`: por defecto 60, máximo configurable por env (`MAX_INVITADOS_TOPE`, por defecto 100).
- Configuración del QR (ver §5).

### 2.2 Estados de la posada
```
borrador → registro → votacion → ceremonia → finalizada
```
- **borrador**: el admin configura datos, categorías y QR. El QR todavía no acepta registros (la página del invitado dice "¡Aún no abre la posada! 🎄").
- **registro**: el QR acepta invitados. La TV muestra el lobby. El admin puede borrar/renombrar invitados y borrar fotos.
- **votacion**: el registro se **cierra** (ya no entran invitados; la lista de nominados queda fija). Requiere ≥ 3 invitados y ≥ 1 categoría. Las categorías se votan en secuencia automática.
- **ceremonia**: revelación de resultados en la TV, controlada por el admin.
- **finalizada**: la TV y los celulares muestran el resumen final. Solo lectura.

Transiciones solo hacia adelante, excepto `registro → borrador` (pausar registro) mientras no haya iniciado la votación. Solo el **dueño** puede borrar posadas (en cualquier estado), con confirmación escribiendo el nombre; el borrado elimina en cascada categorías, invitados, votos y **archivos de fotos**.

---

## 3. Categorías
- Campos: `nombre` (2–60), `emoji` (uno, de una lista o libre validado), `descripcion` (opcional, ≤120), `orden`, `timer_segundos` (**60 o 120**; al crearla hereda el de la posada).
- El admin elige el tiempo de cada categoría (1 min / 2 min) y puede cambiarlo mientras la categoría esté `pendiente`, incluso durante la votación de las anteriores.
- CRUD + reordenar (subir/bajar o drag & drop) solo en `borrador` o `registro`. Máximo 30 por posada.
- Botón **"Sugerencias navideñas"** que agrega categorías de una lista precargada (el admin elige cuáles):
  🥃 Quien más disfrutó el ponche · 🪅 Quien mejor rompe la piñata · 🧶 El suéter navideño más feo · ⏰ Quien llegó más tarde · 🎉 El alma de la fiesta · 💃 Quien más bailó · 🎤 La estrella del karaoke · 📸 Quien sale mejor en las fotos · 😴 Quien se duerme primero · 🎁 El mejor regalo del intercambio · 🍗 Quien más comió · 😂 Quien cuenta los mejores chistes · ✨ Quien se arregló más para la posada.
- Estados: `pendiente` → `votando` → `cerrada` (o `omitida`). Solo **una** categoría `votando` a la vez por posada.

---

## 4. Invitados y votación

### 4.1 Registro libre (estado `registro`)
1. El invitado escanea el QR → `/p/{slug}`.
2. Ve la portada de la posada (título, fecha, lugar, mensaje) con la decoración del tema.
3. Escribe su **nombre** (2–24 caracteres; se recortan espacios y se colapsan dobles; único por posada sin distinguir mayúsculas ni acentos → comparar contra `nombre_normalizado`). Si ya existe: "Ese nombre ya está en la posada, prueba con tu apellido o un apodo".
4. **Selfie opcional**: botón "Tómate una selfie 🤳" (`<input type="file" accept="image/*" capture="user">`). Vista previa con recorte cuadrado centrado; se puede repetir. Si no hay foto, se usa un **avatar navideño** generado (iniciales sobre círculo del color del tema con gorrito de Santa en SVG).
5. Al confirmar, el servidor crea el invitado y devuelve un **token** que se guarda en `localStorage` (clave por slug). Ese dispositivo ya no vuelve a ver el registro para esa posada.
6. Mientras esté en `registro`, el invitado puede cambiar su selfie.

**Reingreso** (invitado que perdió su sesión: se le acabó la pila, borró datos, abrió el QR en el navegador de otra app): el admin presiona "🔗 Enlace de reingreso" en ese invitado (en cualquier estado excepto `finalizada`). El servidor genera un código de un solo uso válido 15 min y muestra un QR/enlace `/p/{slug}#r={codigo}` (en el fragmento, para que no quede en logs). Al abrirlo, el celular canjea el código por un **token nuevo** (el anterior queda invalidado) y continúa donde iba (sus votos se conservan).

Validaciones:
- Solo se acepta registro en estado `registro` y si no se superó `max_invitados`.
- Rate limit por IP **generoso** (todos los invitados comparten la IP del Wi-Fi de la casa): p. ej. 80 registros / 10 min por IP y posada.
- Si el dispositivo ya tiene un token válido para esa posada → saltar al flujo de espera.

### 4.2 Nominados
- Los nominados son **todos los invitados registrados** de esa posada (con su foto o avatar).
- Si `permitir_autovoto = false`, el invitado no se ve a sí mismo en la lista.

### 4.3 Flujo de votación (estado `votacion`)
1. El admin presiona **"¡Iniciar votación!"** → se cierra el registro y se abre automáticamente la primera categoría (por `orden`).
2. Celulares: muestran la categoría (emoji + nombre + descripción + temporizador) y una cuadrícula de nominados con foto y nombre. El invitado toca a alguien → confirmación ("¿Votar por Ana? Sí / Cambiar") → voto enviado por socket con ack → pantalla "¡Tu voto ya está en el nacimiento! 🌟 Esperando a los demás…" mostrando cuántos faltan.
3. **El voto es definitivo** (no se puede cambiar).
4. TV: muestra la categoría, el temporizador, la barra "X de Y ya votaron" y la cuadrícula de caras; la cara de cada quien que ya votó se ilumina con una palomita ✔ (nunca se muestra por quién votó).
5. **Cierre de la categoría** cuando ocurra lo primero de:
   - **Todos** los invitados del quórum votaron (quórum = invitados registrados que no están marcados como `ausente`), o
   - se agota el **temporizador** de la categoría, o
   - el admin presiona **"Forzar cierre"**.
   Se guarda `cierre_motivo` (`todos` | `tiempo` | `forzado`).
6. Al cerrarse: animación de transición en TV (~3 s, "¡Categoría cerrada! ❄️ Siguiente…") y **la siguiente categoría se abre automáticamente** en TV y celulares. **No se revelan resultados durante la votación.**
7. El admin puede **omitir** la categoría actual (pasa a `omitida`, no cuenta).
7b. El admin puede presionar **"+30 s"** mientras la categoría está `votando` para dar más tiempo a quien no ha terminado (suma 30 s a `cierra_en`; se puede presionar varias veces). TV y celulares actualizan la cuenta regresiva.
8. El admin puede marcar a un invitado como **ausente** (sale del quórum, pero sigue siendo nominado). Se puede desmarcar.
9. Al cerrarse la última categoría → la posada pasa a `ceremonia`.

### 4.4 Temporizador
- Lo controla el **servidor** (fuente de verdad): se guarda `abierta_en` y `cierra_en` en la categoría; los clientes solo muestran la cuenta regresiva calculada con la hora del servidor (enviar `serverNow` en cada snapshot para corregir el desfase de relojes).
- Si el servidor se reinicia durante una votación, al arrancar debe reprogramar los timers pendientes a partir de `cierra_en` (y cerrar de inmediato las categorías vencidas).
- Últimos 5 segundos: tic sonoro y animación de urgencia en la TV.
- Al cerrar una categoría, la siguiente queda `votando` con `abierta_en = ahora + 3.5 s` (tiempo de la animación de transición) y `cierra_en = abierta_en + timer_segundos`; los votos anteriores a `abierta_en` se rechazan.
- "+30 s" mueve `cierra_en` y reprograma el timer del servidor; el nuevo valor se difunde en el snapshot.

### 4.5 Reglas de integridad (validar en el servidor)
- Token del invitado válido **y** perteneciente a esa posada.
- Posada en `votacion` y la categoría es la que está `votando`.
- Nominado pertenece a la misma posada; no es el propio votante si el autovoto está desactivado.
- Un voto por invitado por categoría: `UNIQUE(categoria_id, votante_id)` + manejo del error ("Ya votaste en esta categoría").
- El cierre por "todos votaron" se evalúa justo después de insertar cada voto; la función de cierre debe ser **idempotente** (si la categoría ya no está `votando`, no hace nada).
- Votos **anónimos**: nunca exponer quién votó por quién a ningún rol (ni al admin ni al dueño).

---

## 5. Código QR personalizable
- Contenido: `https://{DOMINIO}/p/{slug}`. `slug` aleatorio de 10 caracteres (alfabeto URL-safe sin caracteres ambiguos), único.
- Personalización (vista previa en vivo en el panel del admin):
  - Color de los módulos y color de fondo, con **validación de contraste** (relación ≥ 4.5:1; si no se cumple, se avisa y no se guarda).
  - Icono central: 🎄 ⭐ 🎅 🪅 ☃️ 🔔 🎁 o ninguno (corrección de errores nivel **H**; icono ≤ 22% del ancho, con fondo circular).
  - Estilo de módulos: cuadrados o redondeados (si la librería lo permite; si no, solo cuadrados).
- **Tarjeta imprimible** con el QR y los datos de la posada (título, fecha, hora, lugar, anfitrión, mensaje), con marco decorativo del tema y la instrucción "Escanea para unirte y votar 📱". Tamaños: media carta y para mostrar en pantalla. Se imprime o se guarda como PDF desde el navegador (CSS `@media print`).
- Descargas: QR en **PNG** (1024 px) y **SVG**.
- **"Regenerar código"** (solo en `borrador` o `registro`): cambia el `slug` e invalida el QR anterior, con confirmación de advertencia.
- El panel muestra también la **dirección corta de la TV** (`/tv`) y su **código de 4 números** en grande, con botón copiar y botón "Cambiar código" (cambia `tv_codigo` y `tv_key`, y desconecta las pantallas abiertas).

---

## 6. Pantalla TV (`/tv`)
**Acceso pensado para un control remoto:** `/tv` muestra un teclado numérico grande (flechas + OK, teclas numéricas o puntero) para escribir el código de 4 números. También funcionan `/tv/{codigo}` y la dirección larga `/tv/{slug}?k={tv_key}`. El código se canjea por `slug` + `tv_key`, y queda la dirección larga en el navegador para que recargar no lo vuelva a pedir. Al entrar con el teclado, la pantalla se enciende sola (no pide el botón "Encender"). Máximo 10 códigos equivocados cada 15 min por IP.

Diseñada para verse a 3–5 m en 1080p y 4K (tipografía con `clamp()`/`vw`, texto base ≥ 2.2vw). Fondo oscuro nocturno con nieve animada.

Al abrir: botón grande **"🔔 Encender la posada"** (activa sonido, pantalla completa y Wake Lock; es necesario por las políticas de autoplay). Control discreto de silencio/volumen en una esquina.

Escenas (cambian por el estado recibido por socket, con transiciones suaves):
1. **Lobby (`borrador`/`registro`)**: título grande, QR grande con el diseño personalizado, mensaje de bienvenida, contador "🎅 12 invitados" y un **mosaico de selfies** donde cada nuevo invitado entra con una animación (cae como copo de nieve o esfera) y un sonido de campanita.
2. **Votando**: emoji + nombre de la categoría, número "Categoría 3 de 8", temporizador circular, barra de progreso "X de Y ya votaron" y cuadrícula de caras que se iluminan al votar.
3. **Transición**: "¡Categoría cerrada!" → presentación de la siguiente.
4. **Ceremonia** (ver §6.1).
5. **Finalizada**: "¡Feliz Navidad! 🎄", resumen con el ganador de cada categoría (foto + nombre) y el campeón general.

Si se pierde la conexión: indicador discreto "Reconectando…" y al volver se pide el **snapshot completo** (sin perder la escena).

### 6.1 Ceremonia de premiación
- La controla el admin desde su celular: **Siguiente ▶**, **Anterior ◀** y **Modo automático** (avanza cada N segundos, configurable; por defecto 8; el servidor lleva el timer y lo recupera tras reiniciar).
- **Granularidad de los pasos**: cada "Siguiente" muestra un grupo completo (intro · 10→8 · 7→4); dentro del grupo los lugares aparecen solos, uno por uno. El **podio son 3 pasos** separados (3.º, 2.º, 1.º). Los empatados se revelan juntos en el mismo paso.
- Al entrar en `ceremonia`, el servidor **calcula y congela** la secuencia de pasos y la guarda (así, si la TV se recarga o el servidor se reinicia, se retoma en el mismo paso: `ceremonia_paso`).
- Para **cada categoría** (en su orden, excepto las omitidas):
  1. Intro de la categoría (emoji gigante + nombre + redoble de tambores).
  2. Lugares **10 → 8** (aparecen de uno en uno, del 10 al 8).
  3. Lugares **7 → 4**.
  4. **Podio 3 → 1**: tercer lugar, segundo y, tras un redoble más largo, el **primer lugar** con selfie grande, corona/estrella, fanfarria y confeti.
- Después, el **Gran Ranking General** con la misma estructura (10→8, 7→4, podio 3→1) y un final más espectacular.
- Cada lugar muestra: posición, selfie/avatar, nombre y número de votos.
- Reglas del ranking:
  - Solo entran invitados con **≥ 1 voto** en esa categoría; máximo **10 lugares**. Si hay más de 10 invitados con votos, el resto no aparece.
  - Si hay menos de 10, los grupos se ajustan (p. ej., con 6 lugares: 6→4 y luego el podio 3→1; con 3 o menos, solo el podio). Los grupos vacíos se omiten.
  - **Empates**: misma posición compartida (ranking de competencia 1, 1, 3). Si el corte del lugar 10 cae en un empate, entran todos los empatados (puede haber más de 10 entradas, solo en ese caso). En el podio, los empatados se revelan juntos.
  - **Ranking general** = suma de votos de todas las categorías no omitidas. Desempate: más primeros lugares en categorías, luego más segundos lugares; si persiste, posición compartida.
- Celulares durante la ceremonia: "📺 ¡Mira la pantalla!" y, al finalizar, cada invitado ve **"Tus premios"**: sus posiciones en cada categoría donde entró al top 10 y su lugar en el general.

---

## 7. Diseño y temática navideña
Toda la experiencia es navideña con sabor a **posada mexicana**, cálida y festiva, sin verse genérica ni infantil.

- **Temas** (variables CSS en `[data-tema]`):
  - `clasica`: rojo, verde pino y dorado sobre fondo nocturno.
  - `nevada`: azul noche, blanco y plata, con escarcha.
  - `mexicana`: rosa mexicano, naranja y morado, con papel picado y piñata de picos.
- **Tipografía** autoalojada (sin CDNs, vía `@fontsource` o archivos en `/public/fonts`): una display festiva solo para títulos grandes (p. ej. Mountains of Christmas) y una sans legible para todo lo demás (p. ej. Nunito).
- **Decoración** en SVG/CSS ligera: nieve, papel picado, esferas, estrellas, luces que parpadean, piñata. Respetar `prefers-reduced-motion`.
- **Celular**: diseño mobile-first de una sola mano, botones ≥ 48 px, tarjetas de nominado grandes con foto, feedback háptico (`navigator.vibrate`) al votar si está disponible, Wake Lock durante la votación.
- **Microcopy** navideño en toda la interfaz (estados vacíos, errores, confirmaciones). Ejemplos: "¡Ya estás en la posada! 🎉", "Calentando el ponche… (cargando)", "Ups, ese nombre ya lo trae otro invitado".
- Panel admin y dueño: limpios y funcionales, con toques del tema, responsivos (el admin controla la posada desde el celular).

---

## 8. Sonidos (efectos y música)
Requisito: **cero problemas de licencias**.
- Por defecto, todos los efectos se **sintetizan con Web Audio API** en un módulo `sfx.js` (sin archivos externos):
  - `campanita` (nuevo invitado / voto recibido), `tic` (últimos 5 s), `cierre` (cascabeles + whoosh), `redoble` (ruido filtrado con trémolo creciente), `golpe` (revelación de cada lugar), `fanfarria` (acordes brillantes para el 1er lugar), `pop` (confeti).
  - Música de fondo opcional para el lobby: melodía de **"Jingle Bells"** (James Lord Pierpont, 1857, dominio público) y/o **"Noche de Paz"** (1818, dominio público), sintetizadas tipo caja musical, volumen bajo, en bucle, con toggle.
- Reemplazo opcional: si existe `/public/sounds/{nombre}.mp3` (o `.ogg`), se usa en lugar del sintetizado. Solo se permiten archivos con licencia **CC0** (p. ej. packs de audio de Kenney.nl); registrar fuente y licencia en `CREDITS.md`. No usar grabaciones con derechos (ni de villancicos comerciales).
- Los sonidos solo suenan en la **TV** (en los celulares solo vibración y, como mucho, un clic suave opcional).

---

## 9. Arquitectura técnica

### 9.1 Stack
- **Node.js 24 LTS** + **Express 5**
- **Socket.io** (servidor y cliente)
- **SQLite** con **better-sqlite3** (modo WAL, `foreign_keys = ON`)
- **Zod** para validar **todas** las entradas (REST, params, query, payloads de socket)
- **bcryptjs** (o `bcrypt`) costo 12, **jsonwebtoken**, **cookie**
- **qrcode** (PNG/SVG); el icono central se compone en el cliente o con `sharp`
- **sharp** para procesar selfies; **multer** (memoria, con límites) para subidas
- **helmet** (CSP estricta), **express-rate-limit**, **pino** para logs
- **canvas-confetti** para el confeti
- Frontend: **HTML + CSS + JavaScript vanilla con módulos ES**, sin framework y **sin paso de compilación**. Archivos estáticos servidos por Express.
- Pruebas: **node:test** + **supertest** + **socket.io-client**
- Despliegue: **Docker** + **Docker Compose** + **Caddy** (HTTPS automático)
- Una sola instancia del proceso (sin clúster), suficiente para cientos de conexiones.

### 9.2 Estructura del repositorio
```
posada-premios/
├─ CLAUDE.md
├─ README.md
├─ CREDITS.md
├─ docs/SPEC.md
├─ .env.example  .gitignore  .dockerignore
├─ Dockerfile  docker-compose.yml  Caddyfile
├─ scripts/backup.sh
├─ src/
│  ├─ server.js            # arranque Express + Socket.io
│  ├─ config.js            # lectura y validación de env con Zod
│  ├─ db/ (schema.sql, index.js, migrate.js, seed-owner.js)
│  ├─ middleware/ (auth.js, validate.js, errors.js, rateLimits.js)
│  ├─ schemas/             # esquemas Zod
│  ├─ routes/ (auth.js, owner.js, posadas.js, categorias.js, invitados.js, publico.js, media.js)
│  ├─ services/ (votacion.js, timers.js, ranking.js, ceremonia.js, qr.js, fotos.js, tokens.js, snapshot.js)
│  └─ sockets/ (index.js, auth.js, handlers.js)
├─ public/
│  ├─ css/ (base.css, temas.css, tv.css, invitado.css, panel.css)
│  ├─ js/
│  │  ├─ lib/ (api.js, socket.js, sfx.js, dom.js, avatar.js, nieve.js)
│  │  ├─ owner/  admin/  tv/  invitado/
│  ├─ img/ (svg decorativos)
│  ├─ fonts/  sounds/ (opcional)
│  ├─ index.html           # landing simple → login
│  ├─ admin/index.html  owner/index.html  tv/index.html  p/index.html
└─ tests/
```
Rutas de páginas: `/` (landing), `/admin`, `/owner`, `/tv`, `/tv/:codigo`, `/p/:slug` (Express sirve el HTML correspondiente y el JS lee el slug de la URL).

### 9.3 Modelo de datos (SQLite)
```sql
usuarios(id, rol TEXT CHECK(rol IN ('owner','admin')), usuario TEXT UNIQUE, nombre, telefono,
         password_hash, debe_cambiar_password INTEGER /* en desuso */, activo INTEGER, sesion_version INTEGER,
         creado_en, ultimo_acceso)   -- sesion_version va en el JWT; se incrementa al restablecer/desactivar
configuracion(clave TEXT PRIMARY KEY, valor TEXT)            -- whatsapp_contacto, etc.
posadas(id, admin_id → usuarios ON DELETE RESTRICT, slug UNIQUE, tv_key, tv_codigo UNIQUE, nombre, titulo, anio,
        fecha, hora, lugar, anfitrion, mensaje_bienvenida, tema, qr_config TEXT(JSON),
        timer_segundos, permitir_autovoto, max_invitados,
        estado CHECK(estado IN ('borrador','registro','votacion','ceremonia','finalizada')),
        categoria_actual_id, ceremonia_pasos TEXT(JSON), ceremonia_paso INTEGER,
        ceremonia_auto INTEGER, ceremonia_auto_segundos INTEGER,
        creado_en, actualizado_en)
categorias(id, posada_id → posadas ON DELETE CASCADE, nombre, emoji, descripcion, orden,
           timer_segundos CHECK(timer_segundos IN (60,120)),
           estado CHECK(estado IN ('pendiente','votando','cerrada','omitida')),
           abierta_en, cierra_en, cerrada_en, cierre_motivo)
invitados(id, posada_id → posadas ON DELETE CASCADE, nombre, nombre_normalizado, foto_archivo,
          token_hash UNIQUE, ausente INTEGER DEFAULT 0, reingreso_hash, reingreso_expira, creado_en,
          UNIQUE(posada_id, nombre_normalizado))
votos(id, posada_id → posadas ON DELETE CASCADE, categoria_id → categorias ON DELETE CASCADE,
      votante_id → invitados ON DELETE CASCADE, nominado_id → invitados ON DELETE CASCADE, creado_en,
      UNIQUE(categoria_id, votante_id))
```
Índices en las llaves foráneas y en `posadas.slug`. Migraciones versionadas simples (`PRAGMA user_version`).

### 9.4 API REST (JSON, prefijo `/api`)
- **Auth**: `POST /auth/login`, `POST /auth/logout`, `POST /auth/cambiar-password`, `GET /auth/yo`.
- **Público**: `GET /publico/contacto` (número de WhatsApp para "olvidé mi contraseña"), `POST /publico/tv` (`{ codigo }` → `{ slug, key }`).
- **Dueño** (`rol=owner`): `GET|POST /owner/admins`, `PATCH /owner/admins/:id` (nombre, teléfono, activo), `POST /owner/admins/:id/restablecer-password`, `GET /owner/posadas`, `DELETE /owner/posadas/:id`, `GET|PUT /owner/configuracion`.
- **Admin** (solo sus posadas): `GET|POST /posadas`, `GET|PATCH /posadas/:id`, `POST /posadas/:id/regenerar-codigo`, `POST /posadas/:id/regenerar-tv`, `GET /posadas/:id/qr.png`, `GET /posadas/:id/qr.svg`, CRUD `/posadas/:id/categorias` + `PUT /posadas/:id/categorias/orden`, `GET /categorias/sugerencias`, `GET /posadas/:id/invitados`, `PATCH /posadas/:id/invitados/:invId` (nombre, ausente), `DELETE /posadas/:id/invitados/:invId` (solo en registro), `DELETE /posadas/:id/invitados/:invId/foto`, `POST /posadas/:id/invitados/:invId/reingreso` (genera código de reingreso), `POST /posadas/:id/control` con `{ accion }`: `abrir_registro | pausar_registro | iniciar_votacion | forzar_cierre | omitir_categoria | agregar_tiempo | ceremonia_siguiente | ceremonia_anterior | ceremonia_auto | finalizar`.
- **Invitado** (`/p/:slug`): `GET /p/:slug` (datos públicos + estado), `POST /p/:slug/registro` (multipart: nombre + foto opcional → token), `POST /p/:slug/foto` (cambiar selfie, con token), `GET /p/:slug/yo` (con token), `POST /p/:slug/reingreso` (`{ codigo }` → token nuevo), `GET /p/:slug/mis-premios` (en `finalizada`).
- **Media**: `GET /media/:archivo` sirve selfies con nombre de archivo aleatorio no adivinable (`randomBytes(16)`), `Cache-Control` adecuado.
- `GET /health` para el healthcheck de Docker.

El token del invitado viaja en el header `Authorization: Bearer <token>` (REST) y en `auth` del handshake (socket).

### 9.5 Tiempo real (Socket.io)
- Handshake con `auth`:
  - Admin: cookie JWT + `{ rol:'admin', posadaId }` → verificar propiedad.
  - Invitado: `{ rol:'invitado', slug, token }` → verificar `sha256(token)` contra la posada.
  - TV: `{ rol:'tv', slug, key }` → comparación en tiempo constante contra `tv_key`.
  - Rechazar la conexión si algo no cuadra.
- Salas: `posada:{id}:tv`, `posada:{id}:invitados`, `posada:{id}:admin`.
- Servidor → cliente:
  - `estado`: **snapshot completo e idempotente** con `version` incremental y `serverNow`. Hay variantes por rol (TV / invitado / admin). El del invitado incluye `yaVoto` para la categoría actual. Nunca incluye conteos de votos antes de la ceremonia (salvo el admin, ver abajo).
  - `invitado:nuevo`, `voto:progreso` (cuántos y qué invitados ya votaron, sin a quién), `categoria:transicion`, `ceremonia:paso` (datos ya resueltos del paso: nombres, fotos, votos, posiciones).
- Cliente → servidor: `votar` `{ categoriaId, nominadoId }` con ack `{ ok, error? }`; `estado:pedir` (al reconectar).
- Admin: puede ver el conteo en vivo por nominado **solo si activa** el interruptor "Ver conteo en vivo" (oculto por defecto para que el admin también disfrute la sorpresa). Para no permitir deducir quién votó por quién, el conteo se envía **en lotes cada 10 s** (no voto por voto) y solo a los sockets de admin que activaron el interruptor (sala `posada:{id}:conteo`).
- Rate limit en el evento `votar` por socket (p. ej. 5 por segundo).
- Toda la lógica de estado vive en servicios del servidor; las rutas y los sockets solo la invocan y luego difunden los snapshots.

### 9.6 Seguridad y validación
- Contraseñas con bcrypt (costo 12); contraseña elegida por el admin de mínimo 6 caracteres; `OWNER_PASSWORD` de mínimo 10.
- JWT HS256 (`JWT_SECRET` ≥ 32 caracteres, validado al arrancar), expiración de 12 h, cookie `httpOnly`, `secure` en producción, `SameSite=Lax`.
- Rate limit de login: 5 intentos / 15 min por usuario + IP. Mensajes de error genéricos ("Usuario o contraseña incorrectos").
- Middleware de autorización por rol y de **propiedad de la posada** en cada ruta de admin; responder 404 (no 403) para posadas ajenas.
- Zod en body, params, query y payloads de socket; rechazar campos desconocidos (`.strict()`).
- Tokens de invitado: `crypto.randomBytes(32)` en base64url; en la BD solo se guarda `sha256`.
- Selfies: límite de 5 MB en la subida; verificar que realmente sea imagen (que `sharp` pueda decodificarla); **reprocesar con sharp** a 512×512 WebP con calidad ~80, **eliminando EXIF/GPS**; rechazar todo lo demás. El cliente además comprime antes de subir (canvas, ≤ 1024 px).
- XSS: en el frontend **nunca** `innerHTML` con datos de usuario; usar `textContent` y creación de nodos.
- Helmet con CSP: `default-src 'self'`, sin scripts inline, `img-src 'self' data: blob:`, `connect-src 'self'` (más `wss:` del propio dominio), `media-src 'self' blob:`.
- `app.set('trust proxy', 1)` (detrás de Caddy) para que el rate limit vea la IP real.
- Límite de tamaño de JSON (100 kb). Manejador de errores central que en producción no filtra stack traces.
- Al borrar una posada, borrar también sus archivos de fotos.
- Log estructurado con pino (sin registrar tokens ni contraseñas).

### 9.7 Variables de entorno (`.env.example`)
```
NODE_ENV=production
PORT=3000
DOMINIO=posada.midominio.com
PUBLIC_URL=https://posada.midominio.com
JWT_SECRET=cambia-esto-por-una-cadena-larga-y-aleatoria
OWNER_USUARIO=dueno
OWNER_PASSWORD=cambia-esto
OWNER_NOMBRE=Administrador del sistema
DATA_DIR=/data
MAX_INVITADOS_TOPE=100
TZ=America/Mexico_City
```

### 9.8 Despliegue
- `Dockerfile` multi-etapa basado en `node:24-slim`, `npm ci --omit=dev`, usuario no root, `HEALTHCHECK` contra `/health`, volumen `/data` (BD + fotos).
- `docker-compose.yml` con dos servicios: `app` y `caddy` (puertos 80/443 y volúmenes `caddy_data` y `caddy_config`). El servicio `caddy` va en un *profile* opcional por si el servidor ya tiene su propio proxy inverso (Nginx/Traefik); documentar en el README la configuración de Nginx con las cabeceras `Upgrade`/`Connection` para WebSockets.
- `Caddyfile`: `{$DOMINIO} { encode zstd gzip  reverse_proxy app:3000 }`.
- `scripts/backup.sh`: respaldo en caliente de SQLite (`sqlite3 .backup` o la API de backup de better-sqlite3) + tar de las fotos, con rotación de 7 copias; documentar el cron.
- README con: requisitos, desarrollo local (`npm run dev` con `node --watch`), variables, despliegue paso a paso, DNS, respaldo y restauración, y cómo crear el primer admin.

---

## 10. Pruebas obligatorias (node:test)
1. Login, entrada directa con la contraseña generada, cambio voluntario y bloqueo de un admin desactivado.
2. Un admin no puede leer ni modificar la posada de otro (404).
3. Solo el dueño puede crear admins, restablecer contraseñas y borrar posadas (el borrado elimina en cascada y borra las fotos).
4. Título por defecto con el año en curso.
5. Registro: nombre duplicado (mayúsculas/acentos) rechazado; registro fuera del estado `registro` rechazado; límite de `max_invitados`.
6. Subida de un archivo que no es imagen rechazada; la imagen válida se guarda como WebP sin EXIF.
7. No se puede iniciar la votación con < 3 invitados o 0 categorías.
8. Voto: token de otra posada rechazado; doble voto rechazado; autovoto bloqueado cuando corresponde; voto en categoría no activa rechazado.
9. Cierre automático cuando vota el último del quórum, con avance automático a la siguiente categoría; los ausentes no cuentan en el quórum.
10. Cierre por temporizador (usar un timer corto en pruebas) y recuperación de timers tras reiniciar; "+30 s" extiende el cierre; tiempos fuera de {60, 120} rechazados.
10b. Reingreso: el código es de un solo uso, caduca, invalida el token anterior y conserva los votos.
11. Ranking: empates (1, 1, 3), corte en el lugar 10 con empate, solo invitados con ≥ 1 voto, grupos que se ajustan con < 10 lugares, desempate del ranking general.
12. La secuencia de la ceremonia se congela y se puede retomar en el mismo paso.
13. Ningún snapshot de invitado o TV expone conteos ni quién votó por quién antes de la ceremonia.

---

## 11. Fuera de alcance (v1)
Registro público de admins, recuperación por email, pagos, multi-idioma, unirse tarde una vez iniciada la votación, cambiar el voto, varias instancias del servidor.
