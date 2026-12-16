// Escenas de la TV para votación, ceremonia y final.
import { escenaCeremonia } from './ceremonia.js';
import { escenaFinal } from './final.js';
import { escenaVotacion } from './votacion.js';

export const ESCENAS_EXTRA = {
  votacion: escenaVotacion,
  ceremonia: escenaCeremonia,
  finalizada: escenaFinal,
};

/** Escenas donde suena la música de fondo (si está activada). */
export const CON_MUSICA = new Set(['borrador', 'registro', 'finalizada']);
