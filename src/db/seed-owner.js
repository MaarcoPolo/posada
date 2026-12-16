import bcrypt from 'bcryptjs';

/**
 * Crea al dueño desde las variables de entorno si todavía no existe.
 * Si ya existe no se toca: cambiar OWNER_PASSWORD después del primer arranque no tiene efecto.
 */
export function sembrarOwner(db, config, logger) {
  const existe = db.prepare("SELECT id FROM usuarios WHERE rol = 'owner'").get();
  if (existe) return false;
  const { usuario, password, nombre } = config.owner;
  db.prepare(
    "INSERT INTO usuarios (rol, usuario, nombre, password_hash, debe_cambiar_password) VALUES ('owner', ?, ?, ?, 0)",
  ).run(usuario, nombre, bcrypt.hashSync(password, config.bcryptCosto));
  logger.info({ usuario }, 'Dueño creado desde las variables de entorno');
  return true;
}
