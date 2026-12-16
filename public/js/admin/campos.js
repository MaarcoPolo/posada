// Piezas de formulario reutilizables del panel.
import { h } from '../lib/dom.js';

export function campo(etiqueta, control, ayuda) {
  return h('label', { class: 'campo' }, h('span', { text: etiqueta }), control, ayuda && h('small', { class: 'ayuda', text: ayuda }));
}

/** Grupo de radios con estilo de botones. opciones: [{ valor, texto }]. */
export function segmentado(nombre, opciones, valor, { deshabilitado = false, etiqueta } = {}) {
  const grupo = h('div', { class: 'segmentado', role: 'radiogroup', 'aria-label': etiqueta });
  for (const o of opciones) {
    grupo.append(
      h(
        'label',
        {},
        h('input', {
          type: 'radio',
          name: nombre,
          value: String(o.valor),
          checked: String(o.valor) === String(valor),
          disabled: deshabilitado,
        }),
        h('span', { text: o.texto }),
      ),
    );
  }
  return grupo;
}

export const valorSegmentado = (grupo) => grupo.querySelector('input:checked')?.value;

export const OPCIONES_TIEMPO = [
  { valor: 60, texto: '⏱️ 1 minuto' },
  { valor: 120, texto: '⏱️ 2 minutos' },
];

export const textoTiempo = (s) => (s === 120 ? '⏱️ 2 min' : '⏱️ 1 min');

export const antesDeVotar = (p) => p.estado === 'borrador' || p.estado === 'registro';
