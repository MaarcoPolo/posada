/** Enlace de WhatsApp con mensaje prellenado. Sin número, WhatsApp deja elegir el contacto. */
export function enlaceWhatsapp(numero, texto) {
  return `https://wa.me/${numero ?? ''}?text=${encodeURIComponent(texto)}`;
}
