import { z } from 'zod';
import { id, textoLinea } from './comunes.js';
import { timerSegundos } from './posadas.js';

const segmentador = new Intl.Segmenter('es', { granularity: 'grapheme' });
const PICTOGRAFICO = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Presentation}/u;

/** Exactamente un emoji (un grafema, incluidas secuencias con ZWJ como 🧑‍🎄 o banderas). */
export const emoji = z
  .string()
  .trim()
  .refine((s) => {
    const grafemas = [...segmentador.segment(s)];
    return grafemas.length === 1 && PICTOGRAFICO.test(s) && s.length <= 16;
  }, 'Elige un solo emoji');

const descripcion = z.union([z.literal(''), z.null()]).transform(() => null).or(textoLinea(1, 120));

export const nuevaCategoria = z.strictObject({
  nombre: textoLinea(2, 60),
  emoji,
  descripcion: descripcion.optional(),
  timerSegundos: timerSegundos.optional(),
});

export const lote = z.strictObject({
  categorias: z.array(nuevaCategoria).min(1).max(30),
});

export const actualizarCategoria = z
  .strictObject({
    nombre: textoLinea(2, 60).optional(),
    emoji: emoji.optional(),
    descripcion: descripcion.optional(),
    timerSegundos: timerSegundos.optional(),
  })
  .refine((o) => Object.keys(o).length > 0, 'No hay nada que cambiar');

export const orden = z.strictObject({
  ids: z.array(id).min(1).max(30),
});

export const paramsCategoria = z.strictObject({ id, catId: id });
