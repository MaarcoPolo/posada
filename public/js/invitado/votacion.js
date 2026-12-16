// Vista de votación en el celular: categoría, cuenta regresiva, cuadrícula de nominados y confirmación.
import { avatar } from '../lib/avatar.js';
import { cada, faltan, faseCategoria, formatoCuenta } from '../lib/cuenta.js';
import { mantenerDespierta } from '../lib/despierta.js';
import { h, reemplazar, toast } from '../lib/dom.js';
import { vibrar } from '../lib/sfx.js';
import { emitirConAck } from '../lib/socket.js';
import { mensajeEstado } from './comun.js';

const ordenNombre = new Intl.Collator('es-MX', { sensitivity: 'base' });

export function vistaVotacion(ctx) {
  const raiz = h('div', { class: 'votacion' });
  const cabeza = h('header', { class: 'vot-cabeza' });
  const numero = h('span', { class: 'chip' });
  const reloj = h('span', { class: 'chip reloj', role: 'timer', 'aria-live': 'off' });
  const categoria = h('section', { class: 'vot-categoria' });
  const cuerpo = h('div', { class: 'vot-cuerpo' });
  raiz.append(cabeza, categoria, cuerpo);
  cabeza.append(numero, reloj);

  let snap = null;
  let categoriaId = null;
  let elegido = null; // id del nominado en confirmación
  let enviando = false;
  let votoLocal = false; // ya votó (antes de que llegue el snapshot)
  let filtro = '';
  let claveCuerpo = '';
  let ultimaFase = '';

  mantenerDespierta(true);

  async function confirmarVoto(nominado) {
    if (enviando) return;
    enviando = true;
    pintar(true);
    const r = await emitirConAck(ctx.conexion.socket, 'votar', { categoriaId, nominadoId: nominado.id });
    enviando = false;
    if (r?.ok || r?.codigo === 'YA_VOTASTE') {
      votoLocal = true;
      elegido = null;
      vibrar([30, 60, 30]);
    } else {
      toast(r?.error ?? 'No se pudo enviar tu voto', 'error', 5000);
      if (r?.codigo === 'AUTOVOTO' || r?.codigo === 'NOMINADO_INVALIDO') elegido = null;
    }
    pintar(true);
  }

  function nominados() {
    const yoId = snap.yo?.id;
    return snap.invitados
      .filter((i) => snap.posada.permitirAutovoto || i.id !== yoId)
      .sort((a, b) => ordenNombre.compare(a.nombre, b.nombre));
  }

  function botonesNominados(todos) {
    const lista = filtro ? todos.filter((i) => i.nombre.toLowerCase().includes(filtro)) : todos;
    if (!lista.length) return [h('p', { class: 'texto-suave', text: 'Nadie se llama así 🤔' })];
    return lista.map((i) =>
      h(
        'button',
        {
          type: 'button',
          class: 'nominado',
          on: {
            click: () => {
              elegido = i.id;
              vibrar(15);
              pintar(true);
            },
          },
        },
        avatar(i),
        h('span', { text: i.nombre }),
      ),
    );
  }

  function cuadricula() {
    const todos = nominados();
    const lista = h('div', { class: 'nominados' }, ...botonesNominados(todos));
    const buscador =
      todos.length > 12 &&
      h('input', {
        type: 'search',
        class: 'vot-buscar',
        placeholder: '🔎 Buscar…',
        'aria-label': 'Buscar nominado',
        value: filtro,
        on: {
          input: (e) => {
            filtro = e.target.value.trim().toLowerCase();
            reemplazar(lista, ...botonesNominados(todos));
          },
        },
      });
    return [h('h2', { class: 'vot-pregunta', text: '¿Quién se lo merece? 🤔' }), buscador, lista];
  }

  function confirmacion() {
    const i = snap.invitados.find((x) => x.id === elegido);
    if (!i) {
      elegido = null;
      return cuadricula();
    }
    return [
      h(
        'section',
        { class: 'tarjeta vot-confirmar' },
        h('div', { class: 'selfie-marco' }, avatar(i)),
        h('h2', {}, '¿Votar por ', h('strong', { text: i.nombre }), '?'),
        h('p', { class: 'texto-suave', text: 'Tu voto es secreto y no se puede cambiar.' }),
        h(
          'div',
          { class: 'vot-acciones' },
          h(
            'button',
            { class: 'boton primario boton-grande', type: 'button', disabled: enviando, on: { click: () => confirmarVoto(i) } },
            enviando ? 'Enviando… 🛷' : '¡Sí, votar! 🗳️',
          ),
          h(
            'button',
            {
              class: 'boton contorno',
              type: 'button',
              disabled: enviando,
              on: {
                click: () => {
                  elegido = null;
                  pintar(true);
                },
              },
            },
            'Cambiar',
          ),
        ),
      ),
    ];
  }

  function pintar(forzar = false) {
    if (!snap?.votacion) return;
    const v = snap.votacion;
    const ahora = ctx.conexion.ahora();
    const fase = faseCategoria(v.categoria, ahora);
    const yaVoto = snap.yaVoto || votoLocal;

    // Reloj (cada cuarto de segundo).
    if (fase === 'preparando') reloj.textContent = `⏳ ${formatoCuenta(v.categoria.abiertaEn - ahora)}`;
    else reloj.textContent = `⏱️ ${formatoCuenta(v.categoria.cierraEn - ahora)}`;
    reloj.classList.toggle('urgente', fase === 'abierta' && v.categoria.cierraEn - ahora <= 10_000);

    const n = faltan(snap);
    const clave = [v.categoria.id, fase, yaVoto, elegido, enviando, yaVoto || fase !== 'abierta' ? n : '', snap.invitados.length].join('|');
    if (!forzar && clave === claveCuerpo) return;
    claveCuerpo = clave;
    if (fase !== ultimaFase && fase === 'abierta' && ultimaFase === 'preparando') vibrar(40);
    ultimaFase = fase;

    numero.textContent = `Categoría ${v.numero} de ${v.total}`;
    reemplazar(
      categoria,
      h('span', { class: 'vot-emoji', 'aria-hidden': 'true' }, v.categoria.emoji),
      h('h1', { class: 'vot-nombre', text: v.categoria.nombre }),
      v.categoria.descripcion && h('p', { class: 'texto-suave', text: v.categoria.descripcion }),
    );

    let contenido;
    if (yaVoto) {
      contenido = mensajeEstado(
        '🌟',
        '¡Tu voto ya está en el nacimiento!',
        n > 0 ? `Esperando a los demás… ${n === 1 ? 'falta 1' : `faltan ${n}`}` : '¡Ya votaron todos! 🎉',
        h('span', { class: 'pulso', 'aria-hidden': 'true' }, '⭐'),
      );
    } else if (fase === 'preparando') {
      contenido = mensajeEstado('🎁', '¡Prepárate!', 'La categoría abre en un instante…');
    } else if (fase === 'agotada') {
      contenido = mensajeEstado('⏰', '¡Se acabó el tiempo!', 'Espera la siguiente categoría, ¡no te la pierdas!');
    } else if (elegido) {
      contenido = confirmacion();
    } else {
      contenido = cuadricula();
    }
    reemplazar(cuerpo, contenido);
  }

  const detener = cada(250, () => pintar());

  return {
    raiz,
    actualizar(nuevo) {
      snap = nuevo;
      const id = nuevo.votacion?.categoria.id ?? null;
      if (id !== categoriaId) {
        categoriaId = id;
        elegido = null;
        votoLocal = false;
        filtro = '';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (!nuevo.votacion) {
        reemplazar(raiz, mensajeEstado('❄️', '¡Categoría cerrada!', 'Siguiente…'));
        return;
      }
      if (!raiz.contains(cabeza)) {
        raiz.replaceChildren(cabeza, categoria, cuerpo);
        claveCuerpo = '';
      }
      // Sin forzar: los votos de los demás no repintan la cuadrícula (ni borran la búsqueda).
      pintar();
    },
    destruir() {
      detener();
      mantenerDespierta(false);
    },
  };
}
