import { get, post } from '../lib/api.js';
import { abrirDialogo, h, mostrarError, ocupado } from '../lib/dom.js';
import { ESTADOS, fechaLarga } from '../lib/formato.js';
import { manejarError } from '../lib/sesion.js';

export async function vistaLista(contenido) {
  const { posadas } = await get('/api/posadas');
  const nombre = window.usuarioActual?.nombre?.split(' ')[0] ?? '';

  contenido.replaceChildren(
    h(
      'section',
      { class: 'seccion', 'aria-labelledby': 'titulo-posadas' },
      h(
        'div',
        { class: 'seccion-cabeza' },
        h('div', {}, h('h2', { id: 'titulo-posadas', text: '🎄 Mis posadas' }), h('p', { text: `¡Qué gusto verte, ${nombre}!` })),
        h('button', { class: 'boton primario', type: 'button', on: { click: dialogoNueva } }, '+ Nueva posada'),
      ),
      posadas.length
        ? h('div', { class: 'lista-tarjetas' }, ...posadas.map(tarjetaPosada))
        : h(
            'div',
            { class: 'vacio' },
            h('span', { class: 'vacio-emoji', 'aria-hidden': 'true' }, '🪅'),
            h('p', { text: 'Todavía no tienes posadas. ¡Crea la primera y empieza a repartir premios!' }),
            h('button', { class: 'boton primario', type: 'button', on: { click: dialogoNueva } }, '+ Crear mi posada'),
          ),
    ),
  );
}

function tarjetaPosada(p) {
  return h(
    'a',
    { class: 'posada-tarjeta', href: `#/posada/${p.id}`, 'data-tema': p.tema },
    h('div', { class: 'franja-tema', 'aria-hidden': 'true' }),
    h('h3', { text: p.tituloEfectivo }),
    h('div', {}, h('span', { class: 'chip chip-estado', 'data-estado': p.estado }, ESTADOS[p.estado])),
    h(
      'p',
      { class: 'persona-meta' },
      p.fecha && h('span', { text: `📅 ${fechaLarga(p.fecha)}` }),
      h('span', { text: `🎅 ${p.totales.invitados} invitados` }),
      h('span', { text: `🏆 ${p.totales.categorias} categorías` }),
    ),
  );
}

function dialogoNueva() {
  const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
  const nombre = h('input', { name: 'nombre', required: true, maxlength: 40, autocomplete: 'off', placeholder: 'Familia Olivares' });
  const vista = h('p', { class: 'texto-suave' });
  const anio = new Date().getFullYear();
  const actualizarVista = () => {
    const n = nombre.value.trim().replace(/\s+/g, ' ');
    vista.textContent = n ? `Se llamará: "Los Premios de ${n} ${anio}" (luego lo puedes cambiar).` : '';
  };
  nombre.addEventListener('input', actualizarVista);
  const crear = h('button', { class: 'boton primario', type: 'submit' }, 'Crear posada 🎉');

  const form = h(
    'form',
    { novalidate: true },
    h('h2', { text: '🎄 Nueva posada' }),
    h(
      'label',
      { class: 'campo' },
      h('span', { text: '¿Cómo se llama tu posada?' }),
      nombre,
      h('small', { class: 'ayuda', text: 'Por ejemplo: "Familia Olivares" o "La Oficina".' }),
    ),
    vista,
    error,
    h(
      'div',
      { class: 'dialogo-acciones' },
      h('button', { class: 'boton contorno', type: 'button', on: { click: () => dlg.close() } }, 'Cancelar'),
      crear,
    ),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    mostrarError(error, null);
    if (nombre.value.trim().length < 2) return mostrarError(error, 'El nombre debe tener al menos 2 letras');
    try {
      await ocupado(crear, async () => {
        const { posada } = await post('/api/posadas', { nombre: nombre.value });
        dlg.close();
        location.hash = `#/posada/${posada.id}/datos`;
      });
    } catch (err) {
      if (err.status === 401) return manejarError(err);
      mostrarError(error, err.message);
    }
  });
  const dlg = abrirDialogo(form, { etiqueta: 'Nueva posada' });
  nombre.focus();
}
