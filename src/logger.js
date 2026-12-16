import pino from 'pino';

export function crearLogger(config) {
  return pino({
    level: config.logLevel,
    base: undefined,
    redact: {
      paths: ['password', 'nueva', 'actual', 'token', 'passwordTemporal', '*.password', '*.token', 'headers.cookie', 'headers.authorization'],
      censor: '[oculto]',
    },
  });
}

/** Log de cada petición: solo método, ruta (sin query, para no registrar la llave de la TV), estado y duración. */
export function logPeticiones(logger) {
  return (req, res, next) => {
    const inicio = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
      const nivel = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'info' : 'debug';
      logger[nivel]({ metodo: req.method, ruta: req.path, status: res.statusCode, ms: Math.round(ms) }, 'petición');
    });
    next();
  };
}
