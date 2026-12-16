import multer from 'multer';
import { ErrorHttp } from '../services/errores.js';

export const MAX_FOTO_BYTES = 5 * 1024 * 1024;

const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FOTO_BYTES, files: 1, fields: 2, fieldSize: 1024, parts: 3 },
}).single('foto');

/** Recibe multipart con un campo opcional "foto" (en memoria, máx. 5 MB) y traduce los errores. */
export function subirFoto(req, res, next) {
  subir(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ErrorHttp(413, 'La foto pesa más de 5 MB 📸 Prueba con otra.', 'FOTO_GRANDE'));
    if (err instanceof multer.MulterError) return next(new ErrorHttp(400, 'No pudimos recibir los datos, intenta de nuevo', 'SUBIDA_INVALIDA'));
    next(err);
  });
}
