import { z } from 'zod';
import { id, textoLinea } from './comunes.js';

export const nombreInvitado = textoLinea(2, 24);

export const slug = z.strictObject({ slug: z.string().regex(/^[a-z0-9]{10}$/, 'Código inválido') });

export const registro = z.strictObject({ nombre: nombreInvitado });

export const reingreso = z.strictObject({ codigo: z.string().min(10).max(60) });

export const paramsInvitado = z.strictObject({ id, invId: id });

export const actualizarInvitado = z
  .strictObject({
    nombre: nombreInvitado.optional(),
    ausente: z.boolean().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, 'No hay nada que cambiar');
