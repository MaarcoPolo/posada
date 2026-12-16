import { z } from 'zod';

const VALORES_DE_EJEMPLO = new Set(['cambia-esto', 'cambia-esto-por-una-cadena-larga-y-aleatoria']);

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DOMINIO: z.string().min(1).default('localhost'),
  PUBLIC_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  OWNER_USUARIO: z.string().regex(/^[a-zA-Z0-9._-]{3,32}$/, 'OWNER_USUARIO: 3–32 letras, números, punto, guion o guion bajo'),
  OWNER_PASSWORD: z.string().min(10, 'OWNER_PASSWORD debe tener al menos 10 caracteres'),
  OWNER_NOMBRE: z.string().trim().min(1).max(60).default('Administrador del sistema'),
  DATA_DIR: z.string().min(1).default('./data'),
  MAX_INVITADOS_TOPE: z.coerce.number().int().min(3).max(1000).default(100),
  TZ: z.string().default('America/Mexico_City'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
});

/** Lee y valida las variables de entorno. Lanza un error legible si falta algo crítico. */
export function cargarConfig(env = process.env) {
  const r = esquema.safeParse(env);
  if (!r.success) {
    throw new Error(`Configuración inválida:\n${z.prettifyError(r.error)}`);
  }
  const e = r.data;
  const produccion = e.NODE_ENV === 'production';

  if (produccion) {
    for (const clave of ['JWT_SECRET', 'OWNER_PASSWORD']) {
      if (VALORES_DE_EJEMPLO.has(e[clave])) {
        throw new Error(`Configuración inválida: ${clave} todavía tiene el valor de ejemplo de .env.example`);
      }
    }
  }

  const url = new URL(e.PUBLIC_URL);
  return Object.freeze({
    entorno: e.NODE_ENV,
    produccion,
    puerto: e.PORT,
    dominio: e.DOMINIO,
    publicUrl: url.origin,
    wsUrl: `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}`,
    jwtSecret: e.JWT_SECRET,
    owner: { usuario: e.OWNER_USUARIO, password: e.OWNER_PASSWORD, nombre: e.OWNER_NOMBRE },
    dataDir: e.DATA_DIR,
    maxInvitadosTope: e.MAX_INVITADOS_TOPE,
    zonaHoraria: e.TZ,
    // La SPEC pide costo 12; en pruebas se baja para que la suite no tarde minutos.
    bcryptCosto: e.NODE_ENV === 'test' ? 4 : 12,
    logLevel: e.LOG_LEVEL ?? (e.NODE_ENV === 'test' ? 'silent' : produccion ? 'info' : 'debug'),
  });
}
