// Temporizadores del servidor (fuente de verdad del tiempo). Uno por clave; reprogramar reemplaza el anterior.

export function crearTimers() {
  const activos = new Map();
  return {
    /** Ejecuta fn cuando llegue el instante `cuando` (ms epoch). */
    programar(clave, cuando, fn) {
      clearTimeout(activos.get(clave));
      // setTimeout acepta como máximo ~24.8 días; aquí nunca pasa de unos minutos.
      const t = setTimeout(() => {
        activos.delete(clave);
        fn();
      }, Math.max(0, cuando - Date.now()));
      t.unref?.();
      activos.set(clave, t);
    },
    cancelar(clave) {
      clearTimeout(activos.get(clave));
      activos.delete(clave);
    },
    tiene: (clave) => activos.has(clave),
    detenerTodo() {
      for (const t of activos.values()) clearTimeout(t);
      activos.clear();
    },
  };
}
