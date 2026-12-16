import { get } from '../lib/api.js';
import { $, h } from '../lib/dom.js';
import { iniciarPanel, manejarError } from '../lib/sesion.js';

const contenido = $('#contenido');

// Fase 1: el admin entra, cambia su contraseña temporal y ve sus posadas. Crear y configurar posadas llega en la Fase 2.
try {
  const usuario = await iniciarPanel('admin');
  const { posadas } = await get('/api/posadas');
  const primerNombre = usuario.nombre.split(' ')[0];
  contenido.replaceChildren(
    h(
      'section',
      { class: 'seccion', 'aria-labelledby': 'titulo-posadas' },
      h(
        'div',
        { class: 'seccion-cabeza' },
        h('div', {}, h('h2', { id: 'titulo-posadas', text: '🎄 Mis posadas' }), h('p', { text: `¡Qué gusto verte, ${primerNombre}!` })),
      ),
      posadas.length
        ? h('ul', {}, ...posadas.map((p) => h('li', { text: p.nombre })))
        : h(
            'div',
            { class: 'vacio' },
            h('span', { class: 'vacio-emoji', 'aria-hidden': 'true' }, '🪅'),
            h('p', { text: 'Todavía no tienes posadas. Muy pronto podrás crear la primera desde aquí.' }),
          ),
    ),
  );
} catch (e) {
  manejarError(e);
}
