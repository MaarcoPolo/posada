# Los Premios de la Posada 🎄

Votaciones en vivo para posadas navideñas: los invitados se registran con un QR y votan desde su celular, todo se ve en la tele y al final hay una ceremonia de premiación.

- Especificación: [`docs/SPEC.md`](docs/SPEC.md)
- Plan de implementación: [`docs/PLAN.md`](docs/PLAN.md)

> El README completo (despliegue con Docker + Caddy, respaldos, Nginx) llega en la Fase 6.

## Desarrollo local

Requisitos: **Node.js 24**.

```bash
npm install
cp .env.example .env
```

Edita `.env` para desarrollo:

```ini
NODE_ENV=development
PUBLIC_URL=http://localhost:3000        # o http://<IP-de-tu-PC>:3000 para probar desde el celular
DATA_DIR=./data
JWT_SECRET=<genera uno: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))">
OWNER_USUARIO=dueno
OWNER_PASSWORD=<al menos 10 caracteres>
```

```bash
npm run dev     # http://localhost:3000 (se reinicia al guardar)
npm test        # pruebas
npm run lint    # ESLint
```

El dueño se crea en el primer arranque con `OWNER_USUARIO` / `OWNER_PASSWORD`. Cambiar esas variables después no modifica al dueño ya creado.
