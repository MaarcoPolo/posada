import QRCode from 'qrcode';
import sharp from 'sharp';
import { ICONOS } from './qr-iconos.js';

export const QR_DEFECTO = Object.freeze({
  colorModulos: '#0a1322',
  colorFondo: '#ffffff',
  icono: 'arbol',
  estilo: 'redondeado',
});

export const CONTRASTE_MINIMO = 4.5;

// ---------- Contraste WCAG ----------

function luminancia(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a, b) {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Normaliza la configuración guardada (JSON) con los valores por defecto. */
export function leerQrConfig(texto) {
  let guardado = {};
  try {
    guardado = JSON.parse(texto || '{}');
  } catch {
    /* JSON dañado: usar defectos */
  }
  return { ...QR_DEFECTO, ...guardado };
}

// ---------- Dibujo ----------

const ZONA_SILENCIO = 4;
const PROPORCION_ICONO = 0.22;

/** ¿El módulo (fila, col) pertenece a uno de los tres patrones de esquina? */
function esPatronEsquina(f, c, n) {
  return (f < 7 && c < 7) || (f < 7 && c >= n - 7) || (f >= n - 7 && c < 7);
}

/** Patrón de esquina redondeado: anillo exterior 7×7 + centro 3×3. */
function esquinaRedondeada(x, y) {
  return (
    `<path fill-rule="evenodd" d="M${x + 2} ${y}h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z` +
    `M${x + 2.25} ${y + 1}h2.5a1.25 1.25 0 0 1 1.25 1.25v2.5a1.25 1.25 0 0 1-1.25 1.25h-2.5a1.25 1.25 0 0 1-1.25-1.25v-2.5a1.25 1.25 0 0 1 1.25-1.25Z"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.9"/>`
  );
}

/**
 * Genera el SVG del QR: módulos cuadrados o redondeados, icono central opcional sobre un círculo
 * del color de fondo (corrección de errores H, icono ≤ 22% del ancho).
 */
export function qrSvg(texto, cfg = QR_DEFECTO, { tamano = 1024 } = {}) {
  const { modules } = QRCode.create(texto, { errorCorrectionLevel: 'H' });
  const n = modules.size;
  const total = n + ZONA_SILENCIO * 2;
  const centro = total / 2;
  const conIcono = cfg.icono && cfg.icono !== 'ninguno' && ICONOS[cfg.icono];
  const radioIcono = (n * PROPORCION_ICONO) / 2;
  const redondeado = cfg.estilo === 'redondeado';

  const bajoIcono = (f, c) => {
    if (!conIcono) return false;
    const dx = c + ZONA_SILENCIO + 0.5 - centro;
    const dy = f + ZONA_SILENCIO + 0.5 - centro;
    return Math.hypot(dx, dy) < radioIcono + 0.6;
  };

  const partes = [];
  let trazo = '';
  for (let f = 0; f < n; f++) {
    for (let c = 0; c < n; c++) {
      if (!modules.get(f, c) || bajoIcono(f, c)) continue;
      if (redondeado && esPatronEsquina(f, c, n)) continue;
      const x = c + ZONA_SILENCIO;
      const y = f + ZONA_SILENCIO;
      if (redondeado) {
        partes.push(`<rect x="${x + 0.03}" y="${y + 0.03}" width="0.94" height="0.94" rx="0.3"/>`);
      } else {
        // Agrupa corridas horizontales en un solo segmento de path.
        let largo = 1;
        while (c + largo < n && modules.get(f, c + largo) && !bajoIcono(f, c + largo)) largo++;
        trazo += `M${x} ${y}h${largo}v1h-${largo}Z`;
        c += largo - 1;
      }
    }
  }
  if (redondeado) {
    for (const [f, c] of [
      [0, 0],
      [0, n - 7],
      [n - 7, 0],
    ]) {
      partes.push(esquinaRedondeada(c + ZONA_SILENCIO, f + ZONA_SILENCIO));
    }
  }

  let icono = '';
  if (conIcono) {
    const lado = radioIcono * 2 * 0.78;
    const escala = lado / 64;
    icono =
      `<circle cx="${centro}" cy="${centro}" r="${radioIcono}" fill="${cfg.colorFondo}"/>` +
      `<g transform="translate(${centro - lado / 2} ${centro - lado / 2}) scale(${escala})">${ICONOS[cfg.icono]}</g>`;
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${tamano}" height="${tamano}"` +
    `${redondeado ? '' : ' shape-rendering="crispEdges"'}>` +
    `<rect width="${total}" height="${total}" fill="${cfg.colorFondo}"/>` +
    `<g fill="${cfg.colorModulos}">${redondeado ? partes.join('') : `<path d="${trazo}"/>`}</g>` +
    icono +
    `</svg>`
  );
}

export async function qrPng(texto, cfg, tamano = 1024) {
  return sharp(Buffer.from(qrSvg(texto, cfg, { tamano }))).png().toBuffer();
}
