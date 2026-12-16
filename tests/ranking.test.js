// Ranking (§10.11): empates 1-1-3, corte en el lugar 10 con empate, solo ≥ 1 voto, grupos que se ajustan
// y desempate del ranking general.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { clasificar, gruposDeRevelacion, rankingCategoria, rankingGeneral } from '../src/services/ranking.js';

const conteos = (...votos) => votos.map((v, i) => ({ id: i + 1, votos: v }));
const posiciones = (lugares) => lugares.map((l) => l.posicion);
const forma = (pasos) => pasos.map((p) => (p.tipo === 'grupo' ? `${p.desde}→${p.hasta}` : `podio${p.posicion}`));

describe('ranking por categoría', () => {
  test('empates con ranking de competencia (1, 1, 3)', () => {
    const r = rankingCategoria(conteos(5, 3, 5, 1));
    assert.deepEqual(posiciones(r), [1, 1, 3, 4]);
    assert.deepEqual(
      r.map((l) => l.id),
      [1, 3, 2, 4],
    );
  });

  test('solo entran invitados con al menos un voto', () => {
    const r = rankingCategoria(conteos(0, 2, 0, 1));
    assert.deepEqual(
      r.map((l) => l.id),
      [2, 4],
    );
  });

  test('máximo 10 lugares; si el corte cae en un empate entran todos los empatados', () => {
    // 9 lugares claros (20…12), luego tres empatados en el 10 y uno en el 13.
    const r = rankingCategoria(conteos(20, 19, 18, 17, 16, 15, 14, 13, 12, 5, 5, 5, 4));
    assert.equal(r.length, 12);
    assert.deepEqual(posiciones(r).slice(-3), [10, 10, 10]);
    assert.ok(!r.some((l) => l.votos === 4));

    // Sin empate en el corte: exactamente 10.
    assert.equal(rankingCategoria(conteos(12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1)).length, 10);
  });

  test('una categoría sin votos queda vacía y sin pasos', () => {
    assert.deepEqual(rankingCategoria(conteos(0, 0)), []);
    assert.deepEqual(gruposDeRevelacion([]), []);
  });
});

describe('grupos de revelación', () => {
  test('con 10 lugares: 10→8, 7→4 y el podio en tres pasos', () => {
    const r = rankingCategoria(conteos(10, 9, 8, 7, 6, 5, 4, 3, 2, 1));
    const pasos = gruposDeRevelacion(r);
    assert.deepEqual(forma(pasos), ['10→8', '7→4', 'podio3', 'podio2', 'podio1']);
    // Dentro del grupo se revela del lugar más alto al más bajo.
    assert.deepEqual(posiciones(pasos[0].lugares), [10, 9, 8]);
  });

  test('los grupos se ajustan: con 6 lugares 6→4 y podio; con 3 o menos, solo podio', () => {
    assert.deepEqual(forma(gruposDeRevelacion(rankingCategoria(conteos(6, 5, 4, 3, 2, 1)))), ['6→4', 'podio3', 'podio2', 'podio1']);
    assert.deepEqual(forma(gruposDeRevelacion(rankingCategoria(conteos(3, 2, 1)))), ['podio3', 'podio2', 'podio1']);
    assert.deepEqual(forma(gruposDeRevelacion(rankingCategoria(conteos(2, 1)))), ['podio2', 'podio1']);
  });

  test('empate en el podio: los empatados se revelan juntos y los lugares vacíos se saltan', () => {
    const pasos = gruposDeRevelacion(rankingCategoria(conteos(4, 4, 2)));
    assert.deepEqual(forma(pasos), ['podio3', 'podio1']);
    assert.equal(pasos[1].lugares.length, 2);
  });

  test('empate que cruza el corte: el grupo 10→8 incluye a todos', () => {
    // 9 lugares claros y tres empatados en el 10: el grupo tiene 10, 10, 10, 9, 8.
    const r = rankingCategoria(conteos(20, 19, 18, 17, 16, 15, 14, 13, 12, 5, 5, 5));
    const pasos = gruposDeRevelacion(r);
    assert.deepEqual(posiciones(pasos[0].lugares), [10, 10, 10, 9, 8]);
    assert.equal(`${pasos[0].desde}→${pasos[0].hasta}`, '10→8');
  });
});

describe('ranking general', () => {
  test('suma de votos con desempate por primeros y luego segundos lugares', () => {
    // Categoría A: 1 gana (3), 2 segundo (2). Categoría B: 2 gana (4), 3 segundo (3), 1 tercero (2).
    const catA = rankingCategoria([
      { id: 1, votos: 3 },
      { id: 2, votos: 2 },
    ]);
    const catB = rankingCategoria([
      { id: 2, votos: 4 },
      { id: 3, votos: 3 },
      { id: 1, votos: 2 },
    ]);
    // Totales: 1 → 5, 2 → 6, 3 → 3.
    const g = rankingGeneral(
      [
        { id: 1, votos: 5 },
        { id: 2, votos: 6 },
        { id: 3, votos: 3 },
      ],
      [catA, catB],
    );
    assert.deepEqual(
      g.map((l) => [l.id, l.posicion]),
      [
        [2, 1],
        [1, 2],
        [3, 3],
      ],
    );
  });

  test('empate en votos: gana quien tiene más primeros lugares; luego más segundos; si no, comparten', () => {
    const cat1 = [
      { id: 1, posicion: 1 },
      { id: 2, posicion: 2 },
    ];
    const cat2 = [
      { id: 1, posicion: 1 },
      { id: 3, posicion: 2 },
    ];
    const cat3 = [
      { id: 2, posicion: 1 },
      { id: 3, posicion: 2 },
    ];
    const totales = [
      { id: 1, votos: 6 },
      { id: 2, votos: 6 },
      { id: 3, votos: 6 },
      { id: 4, votos: 6 },
      { id: 5, votos: 6 },
    ];
    const g = rankingGeneral(totales, [cat1, cat2, cat3]);
    // 1: 2 primeros. 2: 1 primero + 1 segundo. 3: 0 primeros + 2 segundos. 4 y 5: nada → comparten.
    assert.deepEqual(
      g.map((l) => [l.id, l.posicion]),
      [
        [1, 1],
        [2, 2],
        [3, 3],
        [4, 4],
        [5, 4],
      ],
    );
  });

  test('clasificar es estable y no muta la entrada', () => {
    const entrada = [
      { id: 2, votos: 1 },
      { id: 1, votos: 1 },
    ];
    const copia = structuredClone(entrada);
    const r = clasificar(entrada, (e) => [e.votos]);
    assert.deepEqual(entrada, copia);
    assert.deepEqual(
      r.map((l) => [l.id, l.posicion]),
      [
        [1, 1],
        [2, 1],
      ],
    );
  });
});
