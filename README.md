# Los Premios de la Posada 🎄

Votaciones en vivo para posadas navideñas. Los invitados escanean un QR, se toman una selfie y votan desde su celular. Todo se ve en la tele y al final hay una ceremonia de premiación con podio, redoble y confeti.

- Especificación (fuente de verdad): [`docs/SPEC.md`](docs/SPEC.md)
- Plan de implementación: [`docs/PLAN.md`](docs/PLAN.md)
- Créditos y licencias de fuentes y librerías: [`CREDITS.md`](CREDITS.md)

## Cómo se usa una posada

1. **Dueño o dueña del sistema**: entra en `/` con `OWNER_USUARIO` y llega al panel `/owner`. Ahí crea las cuentas de quienes organizan (con una contraseña fácil como `ponche4821`, que no hay que cambiar) y puede restablecer contraseñas o desactivar cuentas.
2. **Quien organiza** (`/admin`):
   - Crea la posada y elige el tema y el máximo de invitados.
   - Arma las categorías. Hay 13 sugeridas, y cada una lleva un temporizador de 1 o 2 minutos.
   - Abre el registro.
3. **TV**: en el navegador de la tele abre `tu-dominio/tv` y escribe con el control remoto el **código de 4 números** que aparece en la pestaña *QR y TV*. Con doble clic se pone en pantalla completa.
4. **Invitados**: escanean el QR de la tele y se registran con nombre y selfie.
5. **Votación** (pestaña *En vivo*):
   - **Iniciar votación**: se necesitan al menos 3 invitados y 1 categoría.
   - Durante la votación tienes **+30 s**, **Forzar cierre**, **Omitir** y **🙈 Se fue** para el quórum. También puedes activar el conteo en vivo, que solo ve quien organiza.
6. **Ceremonia**: avanza con **Siguiente** o actívala en automático. Al terminar, cada invitado ve en su celular sus premios en **Tus premios**.

Si alguien pierde su sesión (cambió de celular o borró el navegador), quien organiza genera en *Invitados → 🔑 Reingreso* un enlace de un solo uso válido por 15 minutos. Se puede copiar o mandar por WhatsApp, y los votos se conservan.

---

## Desarrollo local

Requisitos: **Node.js 24** (`node -v`). No hace falta nada más: SQLite va embebido.

```bash
npm install
cp .env.example .env
```

Edita `.env` para desarrollo:

```ini
NODE_ENV=development
PUBLIC_URL=http://localhost:3000
DATA_DIR=./data
JWT_SECRET=<genera uno: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))">
OWNER_USUARIO=dueno
OWNER_PASSWORD=<al menos 10 caracteres>
```

```bash
npm run dev     # http://localhost:3000 (se reinicia al guardar)
npm test        # pruebas (node:test + supertest + socket.io-client)
npm run lint    # ESLint
```

El usuario dueño se crea en el primer arranque con `OWNER_USUARIO` / `OWNER_PASSWORD`. Si cambias esas variables después, el dueño que ya existe no se modifica.

### Probar con celulares reales en tu red

El QR apunta a `PUBLIC_URL`, así que esa dirección debe abrir desde el celular:

1. Averigua la IP de tu PC en la red local: `ip addr` (Linux), `ipconfig` (Windows) o `ipconfig getifaddr en0` (macOS).
2. Pon `PUBLIC_URL=http://192.168.1.50:3000` (con tu IP) en `.env` y reinicia `npm run dev`.
3. Conecta el celular al mismo Wi-Fi y escanea el QR de la TV.

> En WSL2 el puerto no se ve desde la red. Expónlo desde Windows con
> `netsh interface portproxy add v4tov4 listenport=3000 connectaddress=<IP-de-WSL> connectport=3000`
> y abre el puerto en el firewall.
>
> En `http://` (sin HTTPS) algunos navegadores no permiten la cámara directa ni mantener la pantalla encendida. La selfie sigue funcionando con el selector de archivos del sistema.

### Simulador de posada

[`scripts/simular-posada.js`](scripts/simular-posada.js) crea una posada, registra invitados falsos con selfie, vota y corre la ceremonia. Sirve para ensayar la TV sin juntar a 15 personas:

```bash
# La posada completa de principio a fin (15 invitados, 5 categorías, ceremonia automática):
node scripts/simular-posada.js --usuario ana --password 'su-contraseña' --completa

# Solo llenar el lobby para ver el mosaico de caras en la TV:
node scripts/simular-posada.js --usuario ana --password '…' --invitados 30 --fotos

# Contra el servidor de producción, con votos más lentos y realistas:
node scripts/simular-posada.js --url https://posada.midominio.com --usuario ana --password '…' --completa --lento
```

| Opción | Qué hace |
|---|---|
| `--url` | Servidor (por defecto `http://localhost:3000`) |
| `--usuario`, `--password` | Cuenta de quien organiza (no la del dueño) |
| `--invitados N` | Invitados a registrar (15; máximo 30) |
| `--categorias N\|todas` | Categorías sugeridas a agregar (5) |
| `--fotos` | Sube una selfie generada para cada invitado |
| `--votar` | Inicia la votación y vota con todos |
| `--lento` | Reparte los votos en el tiempo, como gente real |
| `--ceremonia` | Pone la ceremonia en automático y espera a que termine |
| `--completa` | Atajo de `--fotos --votar --ceremonia` |
| `--posada ID` | Usa una posada existente en vez de crear una |

Mientras corre, abre la TV (el script imprime el enlace) y un panel de admin para verlo en vivo.

---

## Despliegue en producción (Docker Compose + Caddy)

Necesitas un servidor Linux con Docker (por ejemplo un VPS de 1 vCPU / 1 GB). Una posada de 100 invitados usa poquísimo; lo que más ocupa son las selfies (~60 KB cada una).

### 1. Dominio y DNS

Crea un registro **A** (y **AAAA** si tienes IPv6) que apunte tu dominio a la IP del servidor, por ejemplo `posada.midominio.com → 203.0.113.10`. Comprueba que ya resuelva antes de seguir:

```bash
dig +short posada.midominio.com
```

Abre los puertos **80** y **443** en el firewall del servidor y del proveedor. Caddy los usa para sacar el certificado HTTPS de Let's Encrypt.

### 2. Código y configuración

```bash
git clone <url-del-repo> /opt/posada-premios
cd /opt/posada-premios
cp .env.example .env
nano .env
```

| Variable | Valor |
|---|---|
| `DOMINIO` | `posada.midominio.com` (Caddy saca el certificado para este nombre) |
| `PUBLIC_URL` | `https://posada.midominio.com` (es la dirección que llevan los QR) |
| `JWT_SECRET` | Al menos 32 caracteres aleatorios: `openssl rand -base64 48` |
| `OWNER_USUARIO` / `OWNER_PASSWORD` | Cuenta del dueño del sistema (contraseña de 10+ caracteres) |
| `OWNER_NOMBRE` | Nombre que se muestra del dueño |
| `MAX_INVITADOS_TOPE` | Tope de invitados por posada (100) |
| `TZ` | `America/Mexico_City` |
| `PUERTO_LOCAL` | Opcional: puerto de `127.0.0.1` donde escucha la app (3000) |

El servidor **no arranca** si `JWT_SECRET` u `OWNER_PASSWORD` se quedan con los valores de ejemplo.

### 3. Levantar

```bash
docker compose --profile caddy up -d --build
docker compose ps                  # app debe decir "healthy"
docker compose logs -f app         # logs en JSON (pino)
```

Abre `https://posada.midominio.com`, entra con el usuario dueño (te lleva a `/owner`) y crea la cuenta de quien organiza. Esa persona entra por la misma página y llega a `/admin`.

Qué queda corriendo:

- **app**: Node 24 como usuario sin privilegios, con los datos en el volumen `posada_data` (`/data`: `posada.db` + `fotos/`). Solo escucha en `127.0.0.1:3000`.
- **caddy**: HTTPS automático con renovación, HTTP/2 y 3, compresión y WebSockets sin configuración extra.

### Actualizar

```bash
cd /opt/posada-premios
scripts/backup.sh                  # por si acaso
git pull
docker compose --profile caddy up -d --build
```

Las migraciones de la base de datos se aplican solas al arrancar. **No actualices en plena posada**: los temporizadores y la ceremonia se recuperan tras un reinicio, pero los celulares se reconectan y la TV parpadea.

### Alternativa: Nginx (u otro proxy que ya tengas)

Levanta solo la app (`docker compose up -d --build`, sin el perfil `caddy`) y apunta tu proxy a `127.0.0.1:3000`. Lo indispensable son los encabezados de **WebSocket** y `Host`:

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name posada.midominio.com;

    ssl_certificate     /etc/letsencrypt/live/posada.midominio.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/posada.midominio.com/privkey.pem;

    client_max_body_size 8m;   # selfies

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}

server {
    listen 80;
    server_name posada.midominio.com;
    return 301 https://$host$request_uri;
}
```

Si falta `Host`, el servidor rechaza las peticiones de admin con **403** por origen distinto. Si faltan `Upgrade`/`Connection`, Socket.io cae a long-polling y todo se siente lento.

---

## Respaldos

[`scripts/backup.sh`](scripts/backup.sh) hace una copia en caliente de la base de datos (API de respaldo de SQLite, segura aunque haya votos entrando) y empaqueta las selfies:

```bash
scripts/backup.sh                         # → ./respaldos/posada-AAAAMMDD-HHMMSS.tar.gz
scripts/backup.sh /opt/respaldos-posada   # otra carpeta
MANTENER=14 scripts/backup.sh             # conservar 14 copias (por defecto 7)
SIN_DOCKER=1 DATA_DIR=./data scripts/backup.sh   # instalación sin Docker
```

Respaldo diario automático con cron (`crontab -e`):

```cron
30 4 * * * cd /opt/posada-premios && scripts/backup.sh /opt/respaldos-posada >> /var/log/posada-backup.log 2>&1
```

Lo ideal es copiar además esa carpeta fuera del servidor (rclone, rsync o el almacenamiento de tu proveedor).

### Restaurar

```bash
cd /opt/posada-premios
docker compose stop app
docker compose run --rm --no-deps -v /opt/respaldos-posada:/respaldos:ro --entrypoint sh app -c '
  cd /data && rm -rf posada.db posada.db-wal posada.db-shm fotos &&
  tar -xzf /respaldos/posada-AAAAMMDD-HHMMSS.tar.gz &&
  mv respaldo.db posada.db'
docker compose --profile caddy up -d
```

Sin Docker es lo mismo: detén el servidor, vacía `DATA_DIR`, extrae el `.tar.gz` ahí, renombra `respaldo.db` a `posada.db` y arranca.

---

## Cómo probar que todo funciona

1. `npm test` y `npm run lint` deben pasar sin errores.
2. **Ensayo general**: con el servidor arriba, corre el simulador con `--completa --lento`. Mientras tanto, abre la TV en una pantalla y el panel *En vivo* en otra. Revisa:
   - el lobby con caras,
   - la votación con temporizador y palomitas,
   - la transición entre categorías,
   - la ceremonia: grupos, redoble, podio y confeti del campeón,
   - y la escena final.
3. **Prueba con personas**:
   - Registra 3 celulares reales y vota.
   - Recarga la TV a media ceremonia: debe volver al mismo paso.
   - Genera un reingreso y ábrelo en otro celular.
4. **En producción**:
   - `curl -I https://posada.midominio.com/health` debe responder `200`.
   - El candado del navegador debe estar en verde.
   - El QR de la TV debe abrir desde datos móviles, no solo desde el Wi-Fi.

## Seguridad, en corto

- Sesión de admin en cookie `httpOnly` + `SameSite=Lax` (`Secure` en producción), con verificación de origen en cada petición que modifica datos. Contraseñas con bcrypt. Los tokens de invitado y los códigos de reingreso se guardan solo como hash SHA-256. El código de la TV tiene 4 números, admite 10 errores cada 15 minutos por IP y se puede cambiar desde *QR y TV* si se filtra.
- CSP estricta sin scripts ni estilos inline, Helmet y HSTS. Todo (fuentes, librerías y sonidos) se sirve desde el propio servidor.
- Validación con Zod `.strict()` en cada ruta y cada evento de socket. Límites de tasa en login, registro y votos.
- Cada operación de admin verifica que la posada le pertenezca (404 si no).
- Votos anónimos: nadie, ni quien organiza, puede ver quién votó por quién. El conteo en vivo solo muestra totales.
- Selfies de hasta 5 MB, reprocesadas con sharp a 512 × 512: sin EXIF ni ubicación.
