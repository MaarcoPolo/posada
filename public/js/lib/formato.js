// Formatos de fecha/hora en español de México.
const zona = 'America/Mexico_City';

/** "2026-12-20" → "sábado 20 de diciembre" (sin desfase de zona horaria). */
export function fechaLarga(iso, { conAnio = false } = {}) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-').map(Number);
  const texto = new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(conAnio ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(a, m - 1, d)));
  return texto.replace(',', '');
}

/** "19:30" → "7:30 p.m." */
export function horaBonita(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2000, 0, 1, h, m)),
  );
}

export const fechaCorta = (ms) =>
  new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: zona }).format(new Date(ms));

export const ESTADOS = {
  borrador: '📝 Preparando',
  registro: '🚪 Registro abierto',
  votacion: '🗳️ Votación',
  ceremonia: '🏆 Ceremonia',
  finalizada: '🎄 Finalizada',
};
