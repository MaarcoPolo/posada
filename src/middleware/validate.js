import { z } from 'zod';

const vacio = z.strictObject({});
const paramsLibres = z.record(z.string(), z.string());

/**
 * Valida body, params y query con esquemas Zod (estrictos: campos desconocidos se rechazan).
 * Sin esquema de query, cualquier query se rechaza; sin esquema de body, el body se ignora.
 * Los datos validados y transformados quedan en req.datos = { body, params, query }.
 */
export function validar({ body, params = paramsLibres, query = vacio } = {}) {
  const esquemas = { params, query, ...(body ? { body } : {}) };
  return (req, res, next) => {
    const datos = { body: {} };
    const errores = [];
    for (const [donde, esquema] of Object.entries(esquemas)) {
      const r = esquema.safeParse(req[donde] ?? {});
      if (r.success) datos[donde] = r.data;
      else errores.push(...r.error.issues.map((i) => ({ campo: i.path.join('.') || donde, mensaje: i.message })));
    }
    if (errores.length) {
      return res.status(400).json({ error: errores[0].mensaje, codigo: 'DATOS_INVALIDOS', detalles: errores });
    }
    req.datos = datos;
    next();
  };
}
