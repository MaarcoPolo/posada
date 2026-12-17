// Pestaña "QR y TV": diseño del QR con vista previa en vivo, descargas, tarjeta, enlace y pantalla.
import { patch, post } from '../lib/api.js';
import { CONTRASTE_MINIMO, contraste } from '../lib/color.js';
import { confirmar, copiar, h, ocupado, reemplazar, toast } from '../lib/dom.js';
import { manejarError } from '../lib/sesion.js';
import { antesDeVotar, segmentado, valorSegmentado } from './campos.js';

const ICONOS = [
  { valor: 'arbol', emoji: '🎄', nombre: 'Árbol' },
  { valor: 'estrella', emoji: '⭐', nombre: 'Estrella' },
  { valor: 'santa', emoji: '🎅', nombre: 'Santa' },
  { valor: 'pinata', emoji: '🪅', nombre: 'Piñata' },
  { valor: 'muneco', emoji: '☃️', nombre: 'Muñeco de nieve' },
  { valor: 'campana', emoji: '🔔', nombre: 'Campana' },
  { valor: 'regalo', emoji: '🎁', nombre: 'Regalo' },
  { valor: 'ninguno', emoji: '🚫', nombre: 'Sin icono' },
];

function botonCopiar(texto, mensaje) {
  return h(
    'button',
    {
      class: 'boton contorno chico',
      type: 'button',
      on: {
        click: async () => {
          try {
            await copiar(texto());
            toast(mensaje, 'exito');
          } catch {
            toast('No se pudo copiar; selecciónalo y cópialo a mano', 'error');
          }
        },
      },
    },
    '📋 Copiar',
  );
}

export function pestanaQr(panel, editor) {
  const p = () => editor.posada;
  let diseno = { ...p().qrConfig };

  // ---------- Diseño ----------
  const imagen = h('img', { alt: 'Vista previa del código QR', width: 320, height: 320 });
  const indicador = h('p', { class: 'contraste', 'aria-live': 'polite' });
  const colorModulos = h('input', { type: 'color', value: diseno.colorModulos, 'aria-label': 'Color de los puntos' });
  const colorFondo = h('input', { type: 'color', value: diseno.colorFondo, 'aria-label': 'Color de fondo' });
  const estilo = segmentado(
    'estilo-qr',
    [
      { valor: 'redondeado', texto: '● Redondeado' },
      { valor: 'cuadrado', texto: '■ Cuadrado' },
    ],
    diseno.estilo,
    { etiqueta: 'Estilo de los puntos' },
  );
  const iconos = h('div', { class: 'iconos-qr', role: 'group', 'aria-label': 'Icono central' });
  const guardar = h('button', { class: 'boton primario', type: 'button' }, 'Guardar diseño');
  const descargaPng = h('a', { class: 'boton contorno chico', download: '' }, '⬇️ PNG');
  const descargaSvg = h('a', { class: 'boton contorno chico', download: '' }, '⬇️ SVG');

  const params = (extra = {}) =>
    new URLSearchParams({
      colorModulos: diseno.colorModulos.slice(1),
      colorFondo: diseno.colorFondo.slice(1),
      icono: diseno.icono,
      estilo: diseno.estilo,
      ...extra,
    });

  let temporizador;
  function actualizarVista() {
    const c = contraste(diseno.colorModulos, diseno.colorFondo);
    const ok = c >= CONTRASTE_MINIMO;
    indicador.className = `contraste ${ok ? 'ok' : 'mal'}`;
    indicador.textContent = ok
      ? `✅ Contraste ${c.toFixed(1)}:1 — se lee perfecto`
      : `⚠️ Contraste ${c.toFixed(1)}:1 — muy bajo (mínimo ${CONTRASTE_MINIMO}:1). Los celulares podrían no leerlo.`;
    const cambiado = JSON.stringify(diseno) !== JSON.stringify(p().qrConfig);
    guardar.disabled = !ok || !cambiado;
    guardar.textContent = cambiado ? 'Guardar diseño' : 'Diseño guardado ✓';
    iconos.replaceChildren(
      ...ICONOS.map((i) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(diseno.icono === i.valor),
            'aria-label': i.nombre,
            title: i.nombre,
            on: {
              click: () => {
                diseno.icono = i.valor;
                actualizarVista();
              },
            },
          },
          i.emoji,
        ),
      ),
    );
    clearTimeout(temporizador);
    temporizador = setTimeout(() => {
      imagen.src = `/api/posadas/${p().id}/qr.svg?${params()}`;
      descargaPng.href = `/api/posadas/${p().id}/qr.png?${params({ descargar: '1' })}`;
      descargaSvg.href = `/api/posadas/${p().id}/qr.svg?${params({ descargar: '1' })}`;
    }, 150);
  }

  colorModulos.addEventListener('input', () => ((diseno.colorModulos = colorModulos.value), actualizarVista()));
  colorFondo.addEventListener('input', () => ((diseno.colorFondo = colorFondo.value), actualizarVista()));
  estilo.addEventListener('change', () => ((diseno.estilo = valorSegmentado(estilo)), actualizarVista()));
  guardar.addEventListener('click', async () => {
    try {
      await ocupado(guardar, async () => {
        const r = await patch(`/api/posadas/${p().id}`, { qrConfig: diseno });
        editor.actualizar(r.posada);
        diseno = { ...r.posada.qrConfig };
      });
      toast('Diseño del QR guardado 🎨', 'exito');
    } catch (e) {
      manejarError(e);
    }
    actualizarVista();
  });

  const tarjetaDiseno = h(
    'div',
    { class: 'tarjeta' },
    h('h3', { text: '🎨 Código QR' }),
    h(
      'div',
      { class: 'qr-diseno' },
      h('div', { class: 'qr-vista' }, imagen, h('div', { class: 'acciones' }, descargaPng, descargaSvg)),
      h(
        'div',
        {},
        h(
          'div',
          { class: 'campo' },
          h('span', { text: 'Colores' }),
          h(
            'div',
            { class: 'fila-colores' },
            h('label', { class: 'campo-color' }, colorModulos, 'Puntos'),
            h('label', { class: 'campo-color' }, colorFondo, 'Fondo'),
          ),
          indicador,
        ),
        h('div', { class: 'campo' }, h('span', { text: 'Icono central' }), iconos),
        h('div', { class: 'campo' }, h('span', { text: 'Estilo de los puntos' }), estilo),
        guardar,
      ),
    ),
  );

  // ---------- Enlace, tarjeta y TV ----------
  const urlInvitado = h('code', { class: 'url-caja' });
  const urlTv = h('code', { class: 'url-caja' });
  const codigoTv = h('code', { class: 'clave-acceso codigo-grande' });
  const abrirInvitado = h('a', { class: 'boton contorno chico', target: '_blank', rel: 'noopener' }, '↗️ Abrir');
  const abrirTv = h('a', { class: 'boton contorno chico', target: '_blank', rel: 'noopener' }, '📺 Abrir pantalla');
  const accionesCodigo = h('div', { class: 'acciones' });

  function pintarEnlaces() {
    urlInvitado.textContent = p().urlInvitado;
    abrirInvitado.href = p().urlInvitado;
    // Sin https:// ni código: es lo que se teclea en la tele.
    urlTv.textContent = p().urlTv.replace(/^https?:\/\//, '').replace(/\/\d+$/, '');
    codigoTv.textContent = p().tvCodigo;
    abrirTv.href = p().urlTv;
    reemplazar(
      accionesCodigo,
      botonCopiar(() => p().urlInvitado, 'Enlace copiado 📋'),
      abrirInvitado,
      antesDeVotar(p()) &&
        h(
          'button',
          {
            class: 'boton contorno chico',
            type: 'button',
            on: {
              click: async (e) => {
                const boton = e.currentTarget;
                const ok = await confirmar({
                  titulo: '¿Regenerar el código? ⚠️',
                  mensaje:
                    'El QR y el enlace actuales dejarán de funcionar. Tendrás que volver a imprimir o compartir el nuevo. Los invitados ya registrados no se ven afectados.',
                  aceptar: 'Regenerar',
                  peligro: true,
                });
                if (!ok) return;
                try {
                  await ocupado(boton, async () => editor.actualizar((await post(`/api/posadas/${p().id}/regenerar-codigo`)).posada));
                  pintarEnlaces();
                  actualizarVista();
                  toast('Código nuevo listo 🔄', 'exito');
                } catch (err) {
                  manejarError(err);
                }
              },
            },
          },
          '🔄 Regenerar código',
        ),
    );
  }

  const tarjetaEnlace = h(
    'div',
    { class: 'tarjeta' },
    h('h3', { text: '🔗 Enlace para invitados' }),
    h('p', { class: 'texto-suave', text: 'Es lo mismo que abre el QR. Lo puedes mandar por WhatsApp a quien no pueda escanear.' }),
    urlInvitado,
    accionesCodigo,
  );

  const tarjetaImprimible = h(
    'div',
    { class: 'tarjeta' },
    h('h3', { text: '🖨️ Tarjeta con el QR' }),
    h('p', { class: 'texto-suave', text: 'Con el título, la fecha, el lugar y el QR. Imprímela o guárdala como PDF desde el navegador.' }),
    h(
      'div',
      { class: 'acciones' },
      h('a', { class: 'boton contorno', href: `/admin/tarjeta?id=${p().id}&tamano=media-carta`, target: '_blank', rel: 'noopener' }, '📄 Media carta'),
      h('a', { class: 'boton contorno', href: `/admin/tarjeta?id=${p().id}&tamano=pantalla`, target: '_blank', rel: 'noopener' }, '🖥️ Para pantalla'),
    ),
  );

  const tarjetaTv = h(
    'div',
    { class: 'tarjeta' },
    h('h3', { text: '📺 Pantalla (TV)' }),
    h('p', {
      class: 'texto-suave',
      text: 'En el navegador de la tele escribe esta dirección y luego el código. No compartas el código con los invitados.',
    }),
    urlTv,
    codigoTv,
    h(
      'div',
      { class: 'acciones' },
      botonCopiar(() => p().urlTv, 'Dirección de la TV copiada 📋'),
      abrirTv,
      h(
        'button',
        {
          class: 'boton contorno chico',
          type: 'button',
          on: {
            click: async (e) => {
              const boton = e.currentTarget;
              const ok = await confirmar({
                titulo: '¿Cambiar el código de la TV?',
                mensaje: 'Las pantallas abiertas se desconectarán y tendrás que escribir en ellas el código nuevo.',
                aceptar: 'Cambiar código',
                peligro: true,
              });
              if (!ok) return;
              try {
                await ocupado(boton, async () => editor.actualizar((await post(`/api/posadas/${p().id}/regenerar-tv`)).posada));
                pintarEnlaces();
                toast('Código nuevo listo 🔑', 'exito');
              } catch (err) {
                manejarError(err);
              }
            },
          },
        },
        '🔑 Cambiar código',
      ),
    ),
  );

  pintarEnlaces();
  actualizarVista();
  panel.replaceChildren(tarjetaDiseno, tarjetaEnlace, tarjetaImprimible, tarjetaTv);
  editor.alLimpiar(() => clearTimeout(temporizador));
}
