/** Error con código HTTP y mensaje apto para mostrarse al usuario. */
export class ErrorHttp extends Error {
  constructor(status, mensaje, codigo) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
  }
}

export const noEncontrado = (mensaje = 'No encontramos eso en el nacimiento 🤔') => new ErrorHttp(404, mensaje, 'NO_ENCONTRADO');
export const prohibido = (mensaje = 'No tienes permiso para hacer eso') => new ErrorHttp(403, mensaje, 'PROHIBIDO');
export const conflicto = (mensaje, codigo = 'CONFLICTO') => new ErrorHttp(409, mensaje, codigo);
export const invalido = (mensaje, codigo = 'INVALIDO') => new ErrorHttp(400, mensaje, codigo);
