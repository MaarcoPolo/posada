// Iconos del centro del QR, dibujados a mano en SVG (viewBox 0 0 64 64).
// No se usan emojis porque sharp/librsvg no los dibuja sin fuentes de color en el contenedor.

export const ICONOS = {
  arbol: `
    <path d="M32 8 50 34H41L53 52H11L23 34H14Z" fill="#1f7a50"/>
    <rect x="28" y="52" width="8" height="7" rx="1" fill="#7a4a2a"/>
    <path d="m32 1 2.6 5.3 5.8.8-4.2 4 1 5.8L32 14.2 26.8 16.9l1-5.8-4.2-4 5.8-.8Z" fill="#f0b429"/>
    <circle cx="26" cy="31" r="2.8" fill="#e0243a"/>
    <circle cx="38" cy="41" r="2.8" fill="#f0b429"/>
    <circle cx="23" cy="46" r="2.8" fill="#2b8fd6"/>
    <circle cx="36" cy="25" r="2.3" fill="#e0243a"/>
    <circle cx="44" cy="48" r="2.3" fill="#e0243a"/>`,
  estrella: `
    <path d="m32 4 8.2 16.6 18.3 2.7-13.2 12.9 3.1 18.2L32 45.8 15.6 54.4l3.1-18.2L5.5 23.3l18.3-2.7Z" fill="#f0b429" stroke="#c47f00" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="m32 14 4.6 9.4 10.4 1.5" fill="none" stroke="#fff3c4" stroke-width="2.5" stroke-linecap="round"/>`,
  santa: `
    <path d="M14 30C16 14 34 6 48 14l6 14H14Z" fill="#d42335"/>
    <circle cx="54" cy="30" r="5" fill="#f4f4f4" stroke="#c9c9c9"/>
    <circle cx="32" cy="38" r="14" fill="#f6c9a8"/>
    <path d="M17 40c0 13 7 21 15 21s15-8 15-21c-4 4-9 5-15 5s-11-1-15-5Z" fill="#f4f4f4" stroke="#c9c9c9"/>
    <rect x="12" y="27" width="40" height="8" rx="4" fill="#f4f4f4" stroke="#c9c9c9"/>
    <circle cx="26.5" cy="38" r="2" fill="#2a2a2a"/>
    <circle cx="37.5" cy="38" r="2" fill="#2a2a2a"/>
    <circle cx="32" cy="43" r="3" fill="#e57b6e"/>`,
  pinata: `
    <path d="M32 2 37 20 27 20Z" fill="#e4007c"/>
    <path d="M62 32 44 37 44 27Z" fill="#ff7a00"/>
    <path d="M32 62 27 44 37 44Z" fill="#7b2cbf"/>
    <path d="M2 32 20 27 20 37Z" fill="#00a6a6"/>
    <path d="M53 11 43 27 37 21Z" fill="#ffd23f"/>
    <path d="M53 53 37 43 43 37Z" fill="#e4007c"/>
    <path d="M11 53 21 37 27 43Z" fill="#ff7a00"/>
    <path d="M11 11 27 21 21 27Z" fill="#7b2cbf"/>
    <circle cx="32" cy="32" r="14" fill="#ffd23f" stroke="#e4007c" stroke-width="3"/>
    <path d="M20 28h24M19 35h26" stroke="#e4007c" stroke-width="2.5" stroke-dasharray="4 3"/>`,
  muneco: `
    <circle cx="32" cy="45" r="15" fill="#ffffff" stroke="#8aa4c0" stroke-width="2.5"/>
    <circle cx="32" cy="22" r="11" fill="#ffffff" stroke="#8aa4c0" stroke-width="2.5"/>
    <rect x="22" y="3" width="20" height="9" rx="1.5" fill="#1d2433"/>
    <rect x="17" y="11" width="30" height="4" rx="2" fill="#1d2433"/>
    <circle cx="28" cy="20" r="1.8" fill="#1d2433"/>
    <circle cx="36" cy="20" r="1.8" fill="#1d2433"/>
    <path d="M32 23 41 26 32 26.5Z" fill="#ff7a00"/>
    <path d="M21 32h22" stroke="#d42335" stroke-width="4.5" stroke-linecap="round"/>
    <circle cx="32" cy="42" r="1.8" fill="#1d2433"/>
    <circle cx="32" cy="49" r="1.8" fill="#1d2433"/>`,
  campana: `
    <path d="M32 10c-10 0-15 8-15 18v12l-6 8h42l-6-8V28c0-10-5-18-15-18Z" fill="#f0b429" stroke="#c47f00" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="32" cy="53" r="5" fill="#c47f00"/>
    <path d="M32 9c-6-7-16-7-16 0s10 4 16 0c6 4 16 7 16 0s-10-7-16 0Z" fill="#d42335"/>
    <circle cx="32" cy="9" r="3" fill="#a01425"/>
    <path d="M22 28c0-6 3-10 8-11" fill="none" stroke="#fff3c4" stroke-width="3" stroke-linecap="round"/>`,
  regalo: `
    <rect x="9" y="26" width="46" height="32" rx="3" fill="#d42335"/>
    <rect x="6" y="18" width="52" height="11" rx="3" fill="#e0243a"/>
    <rect x="28" y="18" width="8" height="40" fill="#f0b429"/>
    <path d="M32 18c-4-9-15-12-15-5 0 5 9 6 15 5Zm0 0c4-9 15-12 15-5 0 5-9 6-15 5Z" fill="none" stroke="#f0b429" stroke-width="4" stroke-linejoin="round"/>`,
};

export const NOMBRES_ICONOS = Object.keys(ICONOS);
