// Cuenta regresiva calculada con la hora del servidor (el servidor es la fuente de verdad).

/** "1:05", "0:09"… redondeando hacia arriba para no mostrar 0:00 antes de tiempo. */
export function formatoCuenta(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Llama fn() de inmediato y cada `ms`; devuelve la función para detenerlo. */
export function cada(ms, fn) {
  fn();
  const id = setInterval(fn, ms);
  return () => clearInterval(id);
}

/**
 * Fase de la categoría actual según la hora del servidor:
 *  - 'preparando': transición antes de abierta_en
 *  - 'abierta': se puede votar
 *  - 'agotada': se acabó el tiempo (el servidor la cerrará en un instante)
 */
export function faseCategoria(categoria, ahora) {
  if (!categoria) return 'agotada';
  if (ahora < categoria.abiertaEn) return 'preparando';
  if (ahora < categoria.cierraEn) return 'abierta';
  return 'agotada';
}

/** Cuántos presentes faltan por votar. */
export function faltan(snap) {
  const v = snap.votacion;
  if (!v) return 0;
  const votaron = new Set(v.votaron);
  return snap.invitados.filter((i) => !i.ausente && !votaron.has(i.id)).length;
}
