# Prompts para Claude Code

## Cómo usarlo
1. Crea el repositorio vacío `posada-premios` y ábrelo en VS Code.
2. Copia `CLAUDE.md` a la raíz y `SPEC.md` a `docs/SPEC.md`. Haz el primer commit.
3. Abre Claude Code en esa carpeta, entra a **modo plan** (Shift+Tab hasta ver "plan mode") y pega el **Prompt 1**.
4. Revisa el plan, corrige lo que no te guste y apruébalo. Después usa los prompts de cada fase (o solo escribe "continúa con la fase N").

---

## Prompt 1 — Arranque y plan

```
Vamos a construir "Los Premios de la Posada": una plataforma web de votaciones en vivo para posadas navideñas.

La especificación completa está en docs/SPEC.md y las reglas del proyecto en CLAUDE.md. Léelas completas antes de hacer cualquier cosa.

Tu tarea en este paso es SOLO planear, sin escribir código todavía:
1. Resume en 10 líneas qué vas a construir, para confirmar que entendiste.
2. Señala cualquier ambigüedad, contradicción o riesgo técnico que veas en la SPEC y propón cómo resolverlo.
3. Propón el plan de implementación en estas 6 fases (ajústalo si ves algo mejor, pero explica por qué):
   - Fase 1: Base del proyecto, configuración, BD, migraciones, auth, panel del dueño y gestión de admins.
   - Fase 2: Posadas, categorías (con sugerencias), QR personalizable y tarjeta imprimible.
   - Fase 3: Registro libre de invitados con selfie y lobby en la TV.
   - Fase 4: Socket.io, votación en secuencia, quórum, temporizador, cierre y avance automático, controles del admin.
   - Fase 5: Ceremonia de premiación, ranking (por categoría y general), escenas finales, sonidos y pulido visual navideño.
   - Fase 6: Endurecimiento de seguridad, pruebas faltantes, Docker, Caddy, respaldos y README.
4. Para cada fase indica los archivos que crearás, las pruebas que escribirás y cómo la puedo probar yo manualmente.

Espera mi aprobación antes de empezar la Fase 1.
```

---

## Prompts por fase

### Fase 1
```
Implementa la Fase 1 según el plan aprobado y docs/SPEC.md (§1, §9.1–9.4, §9.6, §9.7):
- package.json con scripts dev, test y lint; estructura de carpetas de §9.2.
- config.js que valide el .env con Zod y no arranque si falta algo crítico (JWT_SECRET ≥ 32).
- Esquema SQLite completo de §9.3 con migraciones por PRAGMA user_version, WAL y foreign_keys.
- Seed del dueño desde variables de entorno en el primer arranque.
- Login, logout, /auth/yo, cambio obligatorio de contraseña temporal, rate limit de login.
- Panel del dueño (/owner): crear admins con contraseña temporal legible (mostrada una sola vez, con botones Copiar y Enviar por WhatsApp), restablecer contraseña, activar/desactivar, configurar el número de WhatsApp de contacto.
- Login del admin con "¿Olvidaste tu contraseña?" → botón de WhatsApp al número de contacto.
- Base de estilos y temas navideños (temas.css) que usarán todas las vistas.
Pruebas de §10 puntos 1 y 3 (la parte de admins). Al terminar: test, lint, commit, resumen y espera.
```

### Fase 2
```
Implementa la Fase 2 (SPEC §2, §3, §5):
- CRUD de posadas del admin con título por defecto "Los Premios de {nombre} {año}" (año en curso, zona America/Mexico_City), estados y transiciones válidas.
- Categorías: CRUD, reordenar, emoji y botón de sugerencias navideñas.
- QR: slug aleatorio, personalización con vista previa en vivo (colores con validación de contraste, icono central con corrección H), descargas PNG/SVG, regenerar código, URL de la TV con su llave y botón de regenerarla.
- Tarjeta imprimible con los datos de la posada y marco del tema.
- Panel del admin responsivo (se usará desde el celular).
Pruebas de §10 puntos 2 y 4. Al terminar: test, lint, commit, resumen y espera.
```

### Fase 3
```
Implementa la Fase 3 (SPEC §4.1, §4.2, §6 escena Lobby):
- Página del invitado /p/:slug: portada de la posada, registro libre con nombre único normalizado y selfie opcional (capture="user", recorte cuadrado, compresión en el cliente), avatar navideño de respaldo, token en localStorage.
- Procesamiento de selfies con sharp (512×512 WebP, sin EXIF), servidas desde /media con nombres no adivinables.
- Panel del admin: lista de invitados en vivo con renombrar, borrar foto, borrar invitado y marcar ausente.
- TV /tv/:slug?k=: botón "Encender la posada", lobby con QR grande y mosaico de selfies animado al entrar cada invitado.
- Socket.io con autenticación en el handshake para los 3 roles y snapshots de estado por rol (ya deja la base lista para la Fase 4).
Pruebas de §10 puntos 5 y 6. Al terminar: test, lint, commit, resumen y espera.
```

### Fase 4
```
Implementa la Fase 4 (SPEC §4.3–4.5, §9.5):
- Iniciar votación (cierra el registro; requiere ≥3 invitados y ≥1 categoría).
- Categorías en secuencia: voto definitivo con ack, cierre cuando vota todo el quórum (sin ausentes), por temporizador del servidor o forzado por el admin; transición y avance automático a la siguiente; omitir categoría.
- Temporizador con serverNow para corregir el desfase de relojes y recuperación de timers tras reiniciar.
- Vistas: celular (cuadrícula de nominados, confirmación, espera con cuántos faltan, vibración, Wake Lock), TV (categoría, timer circular, progreso, caras que se iluminan), admin (control en vivo e interruptor "Ver conteo en vivo" oculto por defecto).
- Reconexión robusta: al reconectar se pide el snapshot completo.
Pruebas de §10 puntos 7, 8, 9, 10 y 13. Al terminar: test, lint, commit, resumen y espera.
```

### Fase 5
```
Implementa la Fase 5 (SPEC §6.1, §7, §8):
- Servicio de ranking (por categoría y general, empates de competencia, corte en el 10, solo ≥1 voto, desempate del general) y servicio de ceremonia con la secuencia congelada y retomable.
- TV: intro de categoría, grupos 10→8, 7→4 y podio 3→1 con selfies, redobles, fanfarria y confeti; Gran Ranking General; escena final "¡Feliz Navidad!" con el resumen.
- Controles del admin: Siguiente, Anterior y Modo automático.
- Celular: "Mira la pantalla" durante la ceremonia y "Tus premios" al finalizar.
- sfx.js con todos los efectos sintetizados en Web Audio y música de fondo opcional (Jingle Bells / Noche de Paz, dominio público), con soporte de reemplazo por archivos CC0 en /public/sounds.
- Pulido visual: nieve, papel picado, luces, transiciones; prefers-reduced-motion; legibilidad en TV a 4 metros.
Pruebas de §10 puntos 11 y 12. Al terminar: test, lint, commit, resumen y espera.
```

### Fase 6
```
Implementa la Fase 6 (SPEC §9.6, §9.8, §10):
- Revisa la seguridad punto por punto contra §9.6 y corrige lo que falte (CSP, trust proxy, límites, mensajes genéricos, logs sin secretos).
- Completa las pruebas faltantes de §10 hasta que todas pasen.
- Dockerfile multi-etapa (node:24-slim, usuario no root, healthcheck), docker-compose.yml con app + caddy (caddy en profile opcional), Caddyfile, .dockerignore, scripts/backup.sh con rotación.
- README completo: desarrollo local, variables, despliegue en mi servidor con dominio, alternativa con Nginx para WebSockets, respaldo/restauración y primer admin.
- Haz una prueba de punta a punta simulando 15 invitados con socket.io-client (script en scripts/simular-posada.js) que registre, vote todas las categorías y recorra la ceremonia completa.
Al terminar: test, lint, commit y un resumen con checklist de despliegue.
```

---

## Prompts útiles después
- **Revisión de seguridad:** `Haz una auditoría de seguridad de todo el proyecto contra docs/SPEC.md §9.6 y OWASP Top 10. Lista los hallazgos por severidad antes de corregir nada.`
- **Prueba de carga ligera:** `Amplía scripts/simular-posada.js para simular 100 invitados conectados al mismo tiempo y reporta la latencia del voto.`
- **Ajuste visual:** `Toma la escena [X] de la TV y hazla más espectacular sin agregar dependencias; respeta el tema y prefers-reduced-motion.`
