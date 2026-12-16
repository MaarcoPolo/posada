// Selfie en el cliente: recorte cuadrado al centro y compresión a JPEG (≤ 1024 px) antes de subir.
import { h } from '../lib/dom.js';

const MAX = 1024;

async function decodificar(archivo) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(archivo, { imageOrientation: 'from-image' });
    } catch {
      /* se intenta con <img> */
    }
  }
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Devuelve un Blob JPEG cuadrado. Lanza un Error con mensaje amable si no se puede leer. */
export async function prepararSelfie(archivo) {
  let imagen;
  try {
    imagen = await decodificar(archivo);
  } catch {
    throw new Error('No pudimos leer esa foto 🤔 Prueba tomar otra.');
  }
  const ancho = imagen.width;
  const alto = imagen.height;
  const lado = Math.min(ancho, alto);
  const salida = Math.min(lado, MAX);
  const canvas = h('canvas', { width: salida, height: salida });
  canvas.getContext('2d').drawImage(imagen, (ancho - lado) / 2, (alto - lado) / 2, lado, lado, 0, 0, salida, salida);
  imagen.close?.();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.86));
  if (!blob) throw new Error('No pudimos preparar tu foto, intenta de nuevo.');
  return blob;
}

/** Input de archivo que abre la cámara frontal en el celular. */
export function inputSelfie(alElegir) {
  const input = h('input', { type: 'file', accept: 'image/*', capture: 'user', 'aria-label': 'Tomar selfie' });
  input.addEventListener('change', () => {
    const archivo = input.files?.[0];
    input.value = '';
    if (archivo) alElegir(archivo);
  });
  return input;
}
