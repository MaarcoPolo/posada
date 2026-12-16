// Utilidades de DOM. Nunca se usa innerHTML: todo texto entra como nodo de texto.

export const $ = (selector, raiz = document) => raiz.querySelector(selector);

/**
 * Crea un elemento. props: { class, text, on: { evento: fn }, dataset, ...atributos }.
 * Los hijos pueden ser nodos, cadenas (se vuelven texto), null/false (se ignoran) o arreglos.
 */
export function h(tag, props = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [clave, valor] of Object.entries(props ?? {})) {
    if (valor == null || valor === false) continue;
    if (clave === 'class') el.className = valor;
    else if (clave === 'text') el.textContent = valor;
    else if (clave === 'on') for (const [evento, fn] of Object.entries(valor)) el.addEventListener(evento, fn);
    else if (clave === 'dataset') Object.assign(el.dataset, valor);
    else if (valor === true) el.setAttribute(clave, '');
    else el.setAttribute(clave, String(valor));
  }
  agregar(el, hijos);
  return el;
}

/** Como el.replaceChildren(), pero ignora null/false y aplana arreglos (igual que h()). */
export function reemplazar(el, ...hijos) {
  el.replaceChildren();
  agregar(el, hijos);
}

function agregar(el, hijos) {
  for (const hijo of hijos) {
    if (hijo == null || hijo === false) continue;
    if (Array.isArray(hijo)) agregar(el, hijo);
    else el.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
}

const zonaMx = 'America/Mexico_City';
const formatoFechaHora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: zonaMx });
export const fechaHora = (ms) => (ms ? formatoFechaHora.format(new Date(ms)) : '—');

export function iniciales(nombre) {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const letras = partes.length > 1 ? partes[0][0] + partes[partes.length - 1][0] : (partes[0] ?? '?').slice(0, 2);
  return letras.toLocaleUpperCase('es-MX');
}

// ---------- Toasts ----------

let contenedorToasts;
export function toast(mensaje, tipo = 'info', ms = 3500) {
  contenedorToasts ??= document.body.appendChild(h('div', { class: 'toasts', 'aria-live': 'polite' }));
  const t = h('div', { class: `toast ${tipo}`, role: tipo === 'error' ? 'alert' : 'status' }, mensaje);
  contenedorToasts.append(t);
  setTimeout(() => t.remove(), ms);
}

// ---------- Diálogos ----------

/** Abre un <dialog> con el contenido dado. Devuelve el dialog (se elimina del DOM al cerrarse). */
export function abrirDialogo(contenido, { cerrable = true, etiqueta } = {}) {
  const dlg = h('dialog', { 'aria-label': etiqueta }, h('div', { class: 'dialogo-cuerpo' }, contenido));
  if (!cerrable) dlg.addEventListener('cancel', (e) => e.preventDefault());
  else dlg.addEventListener('click', (e) => e.target === dlg && dlg.close());
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

/** Diálogo de confirmación. Resuelve true si se acepta. */
export function confirmar({ titulo, mensaje, aceptar = 'Sí', cancelar = 'Cancelar', peligro = false }) {
  return new Promise((resolver) => {
    let resultado = false;
    const dlg = abrirDialogo(
      [
        h('h2', { text: titulo }),
        mensaje && h('p', { class: 'texto-suave', text: mensaje }),
        h(
          'div',
          { class: 'dialogo-acciones' },
          h('button', { class: 'boton contorno', type: 'button', on: { click: () => dlg.close() } }, cancelar),
          h(
            'button',
            {
              class: `boton ${peligro ? 'peligro' : 'primario'}`,
              type: 'button',
              on: {
                click: () => {
                  resultado = true;
                  dlg.close();
                },
              },
            },
            aceptar,
          ),
        ),
      ],
      { etiqueta: titulo },
    );
    dlg.addEventListener('close', () => resolver(resultado));
  });
}

// ---------- Formularios ----------

/** Marca un botón como ocupado mientras corre fn(). */
export async function ocupado(boton, fn) {
  boton.disabled = true;
  boton.setAttribute('aria-busy', 'true');
  try {
    return await fn();
  } finally {
    boton.disabled = false;
    boton.removeAttribute('aria-busy');
  }
}

export function mostrarError(el, mensaje) {
  el.textContent = mensaje ?? '';
  el.hidden = !mensaje;
}

/** Copia texto al portapapeles; con http en la red local (sin contexto seguro) usa el método antiguo. */
export async function copiar(texto) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(texto);
    return;
  }
  const area = h('textarea', { readonly: true, class: 'solo-lectores' });
  area.value = texto;
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('No se pudo copiar');
}
