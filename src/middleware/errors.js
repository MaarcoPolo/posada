import { ErrorHttp } from '../services/errores.js';

export function noEncontradoApi(req, res) {
  res.status(404).json({ error: 'Esa ruta no existe 🎄', codigo: 'NO_ENCONTRADO' });
}

export function manejadorErrores(logger, config) {
  // eslint-disable-next-line no-unused-vars -- Express identifica al manejador de errores por sus 4 argumentos.
  return (err, req, res, next) => {
    if (err instanceof ErrorHttp) {
      return res.status(err.status).json({ error: err.message, codigo: err.codigo });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Eso pesa demasiado para el trineo 🛷', codigo: 'DEMASIADO_GRANDE' });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'No pudimos leer los datos enviados', codigo: 'JSON_INVALIDO' });
    }
    logger.error({ err, ruta: req.path, metodo: req.method }, 'Error no controlado');
    res.status(500).json({
      error: 'Algo se nos quemó en la cocina 🔥 Intenta de nuevo en un momento.',
      codigo: 'ERROR_INTERNO',
      ...(config.produccion ? {} : { detalle: err.message, stack: err.stack }),
    });
  };
}
