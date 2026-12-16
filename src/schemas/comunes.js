import { z } from 'zod';

z.config(z.locales.es());

export const id = z.coerce.number().int().positive();
export const paramsId = z.strictObject({ id });

/** Texto de una línea: recorta y colapsa espacios dobles. */
export const textoLinea = (min, max) =>
  z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(min).max(max));

/**
 * Teléfono mexicano o internacional. Acepta "55 1234 5678", "+52 55 1234 5678", "(55) 1234-5678"…
 * Devuelve solo dígitos con lada de país (formato de wa.me), p. ej. "525512345678".
 */
export const telefono = z
  .string()
  .trim()
  .transform((s, ctx) => {
    const internacional = s.startsWith('+');
    const digitos = s.replace(/[\s\-().]/g, '').replace(/^\+/, '');
    if (!/^\d+$/.test(digitos)) {
      ctx.addIssue({ code: 'custom', message: 'El teléfono solo puede tener números, espacios, guiones y +' });
      return z.NEVER;
    }
    const numero = !internacional && digitos.length === 10 ? `52${digitos}` : digitos;
    if (!/^[1-9]\d{9,14}$/.test(numero)) {
      ctx.addIssue({ code: 'custom', message: 'Escribe un teléfono de 10 dígitos o con lada internacional (+52…)' });
      return z.NEVER;
    }
    return numero;
  });

export const usuario = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9._-]{3,32}$/, 'El usuario debe tener de 3 a 32 letras, números, punto, guion o guion bajo');

export const passwordNueva = z
  .string()
  .min(10, 'La contraseña debe tener al menos 10 caracteres')
  .max(128, 'La contraseña es demasiado larga');
