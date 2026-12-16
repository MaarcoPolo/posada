export class ErrorApi extends Error {
  constructor(status, mensaje, codigo) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
  }
}

/**
 * Llama a la API del servidor (JSON, o multipart si el cuerpo es FormData).
 * Lanza ErrorApi con un mensaje listo para mostrar.
 */
export async function api(metodo, url, cuerpo, { token } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const esForm = cuerpo instanceof FormData;
  if (cuerpo !== undefined && !esForm) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(url, {
      method: metodo,
      credentials: 'same-origin',
      headers,
      body: cuerpo === undefined ? undefined : esForm ? cuerpo : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi(0, 'Sin conexión… ¿se fue la luz? 🕯️ Revisa tu internet e intenta de nuevo.', 'SIN_RED');
  }
  if (res.status === 204) return null;
  let datos = null;
  try {
    datos = await res.json();
  } catch {
    /* respuesta sin JSON */
  }
  if (!res.ok) {
    throw new ErrorApi(res.status, datos?.error ?? 'Algo salió mal, intenta de nuevo', datos?.codigo);
  }
  return datos;
}

export const get = (url, opciones) => api('GET', url, undefined, opciones);
export const post = (url, cuerpo, opciones) => api('POST', url, cuerpo, opciones);
export const patch = (url, cuerpo) => api('PATCH', url, cuerpo);
export const put = (url, cuerpo) => api('PUT', url, cuerpo);
export const del = (url, cuerpo) => api('DELETE', url, cuerpo);
