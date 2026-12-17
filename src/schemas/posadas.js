import { z } from 'zod';
import { NOMBRES_ICONOS } from '../services/qr-iconos.js';
import { id, textoLinea } from './comunes.js';

const vacioANull = z.union([z.literal(''), z.null()]).transform(() => null);
const opcional = (esquema) => z.union([vacioANull, esquema]).optional();

const colorHex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido (usa formato #RRGGBB)')
  .transform((s) => s.toLowerCase());

export const qrConfig = z.strictObject({
  colorModulos: colorHex,
  colorFondo: colorHex,
  icono: z.enum([...NOMBRES_ICONOS, 'ninguno']),
  estilo: z.enum(['cuadrado', 'redondeado']),
});

/** Mensaje de varias líneas: recorta, quita espacios al final de cada línea y limita a 2 saltos seguidos. */
const textoLargo = (max) =>
  z
    .string()
    .transform((s) =>
      s
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((l) => l.trim().replace(/\s+/g, ' '))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    )
    .pipe(z.string().max(max));

export const timerSegundos = z.union([z.literal(60), z.literal(120)], {
  error: 'El tiempo por categoría solo puede ser de 1 o 2 minutos',
});

export const paramsPosada = z.strictObject({ id });

export const crearPosada = z.strictObject({
  nombre: textoLinea(2, 40),
});

export const actualizarPosada = z
  .strictObject({
    nombre: textoLinea(2, 40).optional(),
    titulo: opcional(textoLinea(2, 80)),
    fecha: opcional(z.iso.date({ error: 'Fecha inválida' })),
    hora: opcional(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (usa HH:MM)')),
    lugar: opcional(textoLinea(1, 80)),
    anfitrion: opcional(textoLinea(1, 60)),
    mensajeBienvenida: opcional(textoLargo(280)),
    tema: z.enum(['clasica', 'nevada', 'mexicana']).optional(),
    timerSegundos: timerSegundos.optional(),
    permitirAutovoto: z.boolean().optional(),
    maxInvitados: z.number().int().min(3).optional(),
    qrConfig: qrConfig.optional(),
    ceremoniaAutoSegundos: z.number().int().min(3).max(60).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, 'No hay nada que cambiar');

/** Vista previa del QR: la misma configuración, pero por query string (todo opcional). */
export const queryQr = z.strictObject({
  colorModulos: z
    .string()
    .regex(/^[0-9a-fA-F]{6}$/)
    .transform((s) => `#${s.toLowerCase()}`)
    .optional(),
  colorFondo: z
    .string()
    .regex(/^[0-9a-fA-F]{6}$/)
    .transform((s) => `#${s.toLowerCase()}`)
    .optional(),
  icono: z.enum([...NOMBRES_ICONOS, 'ninguno']).optional(),
  estilo: z.enum(['cuadrado', 'redondeado']).optional(),
  descargar: z.literal('1').optional(),
});

export const ACCIONES_CONTROL = [
  'abrir_registro',
  'pausar_registro',
  'iniciar_votacion',
  'forzar_cierre',
  'omitir_categoria',
  'agregar_tiempo',
  'ceremonia_siguiente',
  'ceremonia_anterior',
  'finalizar',
];

export const control = z.discriminatedUnion(
  'accion',
  [
    z.strictObject({
      accion: z.literal('ceremonia_auto'),
      activo: z.boolean(),
      segundos: z.number().int().min(3).max(60).optional(),
    }),
    z.strictObject({ accion: z.enum(ACCIONES_CONTROL) }),
  ],
  { error: 'Acción desconocida' },
);

export const borrarPosada = z.strictObject({
  confirmacion: z.string().max(80),
});

export const codigoTv = z.strictObject({
  codigo: z.string().regex(/^\d{4}$/, 'El código de la pantalla son 4 números'),
});
