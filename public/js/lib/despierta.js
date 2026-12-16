// Wake Lock: evita que la pantalla se apague. Solo funciona con HTTPS (o localhost); si no, no pasa nada.
let candado = null;
let quiere = false;

async function pedir() {
  if (!quiere || !('wakeLock' in navigator) || document.hidden) return;
  try {
    candado = await navigator.wakeLock.request('screen');
    candado.addEventListener('release', () => (candado = null));
  } catch {
    /* sin permiso o sin contexto seguro */
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && quiere && !candado) pedir();
});

export function mantenerDespierta(activar = true) {
  quiere = activar;
  if (activar) pedir();
  else candado?.release().catch(() => {});
}
