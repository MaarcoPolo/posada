// Pestaña "Datos": información de la posada, tema y reglas.
import { patch } from '../lib/api.js';
import { h, mostrarError, ocupado, toast } from '../lib/dom.js';
import { manejarError } from '../lib/sesion.js';
import { OPCIONES_TIEMPO, antesDeVotar, campo, segmentado, valorSegmentado } from './campos.js';

const TEMAS = [
  { valor: 'clasica', nombre: 'Clásica', desc: 'Rojo, verde y dorado' },
  { valor: 'nevada', nombre: 'Nevada', desc: 'Azul noche y plata' },
  { valor: 'mexicana', nombre: 'Mexicana', desc: 'Rosa, naranja y morado' },
];

export function pestanaDatos(panel, editor) {
  const p = editor.posada;
  const reglasEditables = antesDeVotar(p);
  const finalizada = p.estado === 'finalizada';

  const entrada = (nombre, valor, extra = {}) =>
    h('input', { name: nombre, value: valor ?? '', autocomplete: 'off', disabled: finalizada, ...extra });

  const nombre = entrada('nombre', p.nombre, { maxlength: 40, required: true });
  const titulo = entrada('titulo', p.titulo, { maxlength: 80, placeholder: p.tituloPorDefecto });
  const fecha = entrada('fecha', p.fecha, { type: 'date' });
  const hora = entrada('hora', p.hora, { type: 'time' });
  const lugar = entrada('lugar', p.lugar, { maxlength: 80, placeholder: 'Casa de la abuela' });
  const anfitrion = entrada('anfitrion', p.anfitrion, { maxlength: 60, placeholder: 'Familia Olivares' });
  const mensaje = h('textarea', { name: 'mensajeBienvenida', maxlength: 280, rows: 3, disabled: finalizada, placeholder: '¡Traigan su taza para el ponche y su mejor suéter navideño!' });
  mensaje.value = p.mensajeBienvenida ?? '';
  const contador = h('small', { class: 'contador-caracteres' });
  const contar = () => (contador.textContent = `${mensaje.value.length}/280`);
  mensaje.addEventListener('input', contar);
  contar();

  // El título por defecto sigue al nombre mientras se escribe.
  nombre.addEventListener('input', () => {
    titulo.placeholder = `Los Premios de ${nombre.value.trim().replace(/\s+/g, ' ')} ${p.anio}`;
  });

  const temas = h(
    'div',
    { class: 'opciones-tema', role: 'radiogroup', 'aria-label': 'Tema' },
    ...TEMAS.map((t) =>
      h(
        'label',
        { class: 'opcion-tema', 'data-tema': t.valor },
        h('input', { type: 'radio', name: 'tema', value: t.valor, checked: p.tema === t.valor, disabled: finalizada }),
        h('span', { class: 'muestras', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
        h('strong', { text: t.nombre }),
        h('small', { class: 'texto-suave', text: t.desc }),
      ),
    ),
  );
  // Vista previa del tema en todo el panel.
  temas.addEventListener('change', (e) => (document.documentElement.dataset.tema = e.target.value));

  const tiempo = segmentado('timerSegundos', OPCIONES_TIEMPO, p.timerSegundos, {
    deshabilitado: !reglasEditables,
    etiqueta: 'Tiempo por categoría',
  });
  const autovoto = h('input', { type: 'checkbox', name: 'permitirAutovoto', checked: p.permitirAutovoto, disabled: !reglasEditables });
  const maxInvitados = h('input', {
    type: 'number',
    name: 'maxInvitados',
    min: 3,
    max: p.maxInvitadosTope,
    value: p.maxInvitados,
    inputmode: 'numeric',
    disabled: !reglasEditables,
  });

  const error = h('p', { class: 'aviso aviso-error', role: 'alert', hidden: true });
  const guardar = h('button', { class: 'boton primario', type: 'submit', disabled: finalizada }, 'Guardar cambios');

  const form = h(
    'form',
    { novalidate: true },
    h(
      'div',
      { class: 'tarjeta bloque' },
      h('h3', { text: '🎄 La posada' }),
      h(
        'div',
        { class: 'rejilla-2' },
        campo('Nombre', nombre),
        campo('Título', titulo, 'Déjalo vacío para usar el título de arriba.'),
        campo('Fecha', fecha),
        campo('Hora', hora),
        campo('Lugar', lugar),
        campo('Anfitrión', anfitrion),
      ),
      h('label', { class: 'campo' }, h('span', { text: 'Mensaje de bienvenida' }), mensaje, contador),
    ),
    h('div', { class: 'tarjeta bloque' }, h('h3', { text: '🎨 Tema' }), temas),
    h(
      'div',
      { class: 'tarjeta bloque' },
      h('h3', { text: '📏 Reglas' }),
      !reglasEditables && h('p', { class: 'aviso aviso-info', text: 'La votación ya empezó: las reglas quedaron fijas.' }),
      h(
        'div',
        { class: 'campo' },
        h('span', { text: 'Tiempo por categoría (para las nuevas)' }),
        tiempo,
        h('small', { class: 'ayuda', text: 'Cada categoría puede tener su propio tiempo; esto es solo el valor inicial.' }),
      ),
      h('label', { class: 'interruptor' }, autovoto, h('span', { text: 'Permitir que cada quien vote por sí mismo' })),
      campo('Máximo de invitados', maxInvitados, `Hasta ${p.maxInvitadosTope} en este servidor.`),
    ),
    error,
    h('div', { class: 'barra-guardar' }, guardar),
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    mostrarError(error, null);
    const valores = {
      nombre: nombre.value,
      titulo: titulo.value.trim() || null,
      fecha: fecha.value || null,
      hora: hora.value || null,
      lugar: lugar.value.trim() || null,
      anfitrion: anfitrion.value.trim() || null,
      mensajeBienvenida: mensaje.value.trim() || null,
      tema: form.querySelector('input[name=tema]:checked')?.value,
    };
    if (reglasEditables) {
      Object.assign(valores, {
        timerSegundos: Number(valorSegmentado(tiempo)),
        permitirAutovoto: autovoto.checked,
        maxInvitados: Number(maxInvitados.value),
      });
    }
    // Solo se envía lo que cambió.
    const actual = editor.posada;
    const cambios = Object.fromEntries(Object.entries(valores).filter(([k, v]) => (actual[k] ?? null) !== v));
    if (!Object.keys(cambios).length) return toast('No hay cambios que guardar');
    try {
      await ocupado(guardar, async () => {
        const r = await patch(`/api/posadas/${actual.id}`, cambios);
        editor.actualizar(r.posada);
        toast('¡Guardado! ✨', 'exito');
      });
    } catch (err) {
      if (err.status === 401) return manejarError(err);
      mostrarError(error, err.message);
    }
  });

  panel.replaceChildren(form);
}
