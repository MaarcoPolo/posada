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
