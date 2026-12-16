export function leerConfiguracion(db, clave) {
  return db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get(clave)?.valor ?? null;
}

export function guardarConfiguracion(db, clave, valor) {
  if (valor === null) {
    db.prepare('DELETE FROM configuracion WHERE clave = ?').run(clave);
  } else {
    db.prepare(
      'INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor',
    ).run(clave, valor);
  }
}

export const obtenerWhatsappContacto = (db) => leerConfiguracion(db, 'whatsapp_contacto');
export const guardarWhatsappContacto = (db, numero) => guardarConfiguracion(db, 'whatsapp_contacto', numero);
