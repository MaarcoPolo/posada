// Teclado para abrir la pantalla con un código de 4 números, pensado para el control remoto:
// sirve con las flechas y OK, con las teclas numéricas o con el puntero.
import { post } from '../lib/api.js';
import { h } from '../lib/dom.js';

const LARGO = 4;
const COLUMNAS = 3;

export const esCodigo = (texto) => /^\d{4}$/.test(texto);
export const canjearCodigo = (codigo) => post('/api/publico/tv', { codigo });

/** Muestra el teclado y resuelve con { slug, key } cuando el código es correcto. */
export function pedirCodigo(contenedor, errorInicial = '') {
  return new Promise((resolver) => {
    let codigo = '';
    let revisando = false;

    const casillas = Array.from({ length: LARGO }, () => h('span', { class: 'casilla' }));
    const error = h('p', { class: 'codigo-error', role: 'alert', text: errorInicial });
    const tecla = (texto, accion, etiqueta) =>
      h('button', { class: 'tecla', type: 'button', 'aria-label': etiqueta ?? texto, on: { click: accion } }, texto);
    const numero = (n) => tecla(String(n), () => agregar(String(n)));
    const teclas = [
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(numero),
      tecla('✖', () => poner(''), 'Borrar todo'),
      numero(0),
      tecla('⌫', () => poner(codigo.slice(0, -1)), 'Borrar el último'),
    ];

    function poner(nuevo) {
      if (revisando) return;
      codigo = nuevo;
      casillas.forEach((c, i) => (c.textContent = codigo[i] ?? ''));
    }

    async function agregar(digito) {
      if (revisando || codigo.length >= LARGO) return;
      error.textContent = '';
      poner(codigo + digito);
      if (codigo.length < LARGO) return;
      revisando = true;
      try {
        const acceso = await canjearCodigo(codigo);
        document.removeEventListener('keydown', alTeclear);
        resolver(acceso);
      } catch (e) {
        revisando = false;
        poner('');
        error.textContent = e.message;
      }
    }

    const MOVER = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNAS, ArrowDown: COLUMNAS };
    function alTeclear(e) {
      if (/^\d$/.test(e.key)) agregar(e.key);
      else if (e.key === 'Backspace') poner(codigo.slice(0, -1));
      else if (e.key in MOVER) {
        const actual = teclas.indexOf(document.activeElement);
        teclas[actual < 0 ? 0 : actual + MOVER[e.key]]?.focus();
      } else return;
      e.preventDefault();
    }
    document.addEventListener('keydown', alTeclear);

    contenedor.replaceChildren(
      h(
        'section',
        { class: 'codigo-tv' },
        h(
          'div',
          { class: 'codigo-texto' },
          h('h1', { text: '📺 Escribe el código' }),
          h('p', { text: 'Son 4 números. Están en el panel de quien organiza, pestaña "QR y TV".' }),
          h('div', { class: 'casillas', 'aria-live': 'polite' }, ...casillas),
          error,
        ),
        h('div', { class: 'teclado' }, ...teclas),
      ),
    );
    teclas[0].focus();
  });
}
