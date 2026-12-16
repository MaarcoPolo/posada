// Panel del admin: router por hash.  #/  → mis posadas   #/posada/:id/:pestana → editor
import { $ } from '../lib/dom.js';
import { iniciarPanel, manejarError } from '../lib/sesion.js';
import { vistaLista } from './lista.js';
import { vistaPosada } from './posada.js';

const contenido = $('#contenido');
let limpiarVista = null;

async function enrutar() {
  limpiarVista?.();
  limpiarVista = null;
  const partes = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  try {
    if (partes[0] === 'posada' && /^\d+$/.test(partes[1] ?? '')) {
      limpiarVista = await vistaPosada(contenido, Number(partes[1]), partes[2] ?? 'datos');
    } else {
      document.documentElement.dataset.tema = 'clasica';
      await vistaLista(contenido);
    }
  } catch (e) {
    manejarError(e);
  }
  window.scrollTo(0, 0);
}

try {
  window.usuarioActual = await iniciarPanel('admin');
  window.addEventListener('hashchange', enrutar);
  enrutar();
} catch (e) {
  manejarError(e);
}
