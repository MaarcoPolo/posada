// Vistas del invitado para votación, ceremonia y final.
import { vistaCeremonia, vistaFinal } from './premios.js';
import { vistaVotacion } from './votacion.js';

export const VISTAS_EXTRA = {
  votacion: vistaVotacion,
  ceremonia: vistaCeremonia,
  finalizada: vistaFinal,
};
