// Ranking de la ceremonia (funciones puras, sin base de datos).
// Reglas (§6.1): solo invitados con ≥ 1 voto; ranking de competencia (1, 1, 3); máximo 10 lugares, pero si
// el corte cae en un empate entran todos los empatados; el general suma los votos de las categorías no
// omitidas y desempata por más primeros lugares y luego más segundos.

export const MAX_LUGARES = 10;

/** Compara claves numéricas (arreglos) en orden lexicográfico. */
function comparar(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/**
 * Ranking de competencia: ordena de mayor a menor por `clave(entrada)` (arreglo de números)
 * y asigna la misma posición a quienes empatan (1, 1, 3). El id solo da un orden estable de salida.
 */
export function clasificar(entradas, clave) {
  const ordenadas = entradas.map((e) => ({ e, k: clave(e) })).sort((a, b) => comparar(b.k, a.k) || a.e.id - b.e.id);
  let posicion = 0;
  return ordenadas.map((x, i) => {
    if (i === 0 || comparar(x.k, ordenadas[i - 1].k) !== 0) posicion = i + 1;
    return { ...x.e, posicion };
  });
}

/** Deja los primeros `max` lugares (con todos los empatados del corte). */
export const cortar = (lugares, max = MAX_LUGARES) => lugares.filter((l) => l.posicion <= max);

/** conteos: [{ id, votos }] → lugares [{ id, votos, posicion }] */
export function rankingCategoria(conteos) {
  return cortar(clasificar(conteos.filter((c) => c.votos >= 1), (c) => [c.votos]));
}

/**
 * totales: [{ id, votos }] (suma de todas las categorías que cuentan)
 * rankingsCategorias: los rankings ya calculados de cada categoría (para contar 1.º y 2.º lugares).
 */
export function rankingGeneral(totales, rankingsCategorias) {
  const primeros = new Map();
  const segundos = new Map();
  for (const ranking of rankingsCategorias) {
    for (const l of ranking) {
      if (l.posicion === 1) primeros.set(l.id, (primeros.get(l.id) ?? 0) + 1);
      else if (l.posicion === 2) segundos.set(l.id, (segundos.get(l.id) ?? 0) + 1);
    }
  }
  const entradas = totales
    .filter((t) => t.votos >= 1)
    .map((t) => ({ ...t, primeros: primeros.get(t.id) ?? 0, segundos: segundos.get(t.id) ?? 0 }));
  return cortar(clasificar(entradas, (t) => [t.votos, t.primeros, t.segundos]));
}

/**
 * Pasos de revelación de un ranking (D1): un grupo con los lugares 8 en adelante (10→8), otro con 7→4 y
 * el podio en tres pasos (3.º, 2.º, 1.º). Los grupos vacíos se omiten; dentro de un grupo los lugares van
 * del más alto al más bajo (del 10 hacia el 8) y los empatados quedan juntos.
 */
export function gruposDeRevelacion(lugares) {
  const tramo = (min, max) =>
    lugares.filter((l) => l.posicion >= min && l.posicion <= max).sort((a, b) => b.posicion - a.posicion || a.id - b.id);
  const pasos = [];
  for (const [min, max] of [
    [8, Infinity],
    [4, 7],
  ]) {
    const grupo = tramo(min, max);
    if (grupo.length) {
      pasos.push({ tipo: 'grupo', desde: grupo[0].posicion, hasta: grupo.at(-1).posicion, lugares: grupo });
    }
  }
  for (const posicion of [3, 2, 1]) {
    const grupo = tramo(posicion, posicion);
    if (grupo.length) pasos.push({ tipo: 'podio', posicion, lugares: grupo });
  }
  return pasos;
}
