import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { invalido } from './errores.js';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export const dirFotos = (config) => join(config.dataDir, 'fotos');

export function asegurarDirFotos(config) {
  mkdirSync(dirFotos(config), { recursive: true });
}

/** Nombre de archivo seguro (solo lo que genera el servidor: hex + .webp). */
export const NOMBRE_FOTO = /^[a-f0-9]{32}\.webp$/;

export function rutaFoto(config, archivo) {
  if (!NOMBRE_FOTO.test(archivo)) return null;
  return join(dirFotos(config), archivo);
}

/** Borra archivos de fotos sin fallar si alguno ya no existe. */
export function borrarFotos(config, archivos) {
  for (const archivo of archivos) {
    const ruta = archivo && rutaFoto(config, archivo);
    if (ruta) rmSync(ruta, { force: true });
  }
}

export const TAMANO_SELFIE = 512;
// Solo formatos de foto: sharp también abre SVG/PDF, que no tienen nada que hacer aquí.
const FORMATOS_FOTO = new Set(['jpeg', 'png', 'webp', 'gif', 'heif', 'avif', 'tiff']);

/**
 * Valida y reprocesa una selfie: debe decodificarse como imagen; se orienta según EXIF,
 * se recorta cuadrada al centro, 512×512 WebP calidad 80 y SIN metadatos (EXIF/GPS se pierden).
 * Devuelve el nombre del archivo guardado (aleatorio, no adivinable).
 */
export async function guardarSelfie(config, buffer) {
  let webp;
  try {
    const imagen = sharp(buffer, { failOn: 'error', limitInputPixels: 40_000_000 });
    const { format } = await imagen.metadata();
    if (!FORMATOS_FOTO.has(format)) throw new Error(`formato ${format}`);
    webp = await imagen
      .rotate()
      .resize(TAMANO_SELFIE, TAMANO_SELFIE, { fit: 'cover', position: 'centre' })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw invalido('Esa foto no se pudo leer 🤔 Prueba con otra (JPG o PNG).', 'FOTO_INVALIDA');
  }
  asegurarDirFotos(config);
  const archivo = `${randomBytes(16).toString('hex')}.webp`;
  await writeFile(rutaFoto(config, archivo), webp);
  return archivo;
}
