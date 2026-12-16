import { z } from 'zod';
import { telefono, textoLinea, usuario } from './comunes.js';

const nombre = textoLinea(2, 60);
// "" o null = sin teléfono.
const telefonoOpcional = z.union([z.literal('').transform(() => null), z.null(), telefono]);

export const crearAdmin = z.strictObject({
  nombre,
  usuario,
  telefono: telefonoOpcional.optional(),
});

export const actualizarAdmin = z
  .strictObject({
    nombre: nombre.optional(),
    telefono: telefonoOpcional.optional(),
    activo: z.boolean().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, 'No hay nada que cambiar');

export const configuracion = z.strictObject({
  whatsappContacto: telefonoOpcional,
});
