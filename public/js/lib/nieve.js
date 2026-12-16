// Nieve animada en un <canvas> de fondo. Con "reducir movimiento" se dibuja quieta.
const reducir = matchMedia('(prefers-reduced-motion: reduce)');

export function iniciarNieve(canvas, { densidad = 1 } = {}) {
  const ctx = canvas.getContext('2d');
  let copos = [];
  let ancho = 0;
  let alto = 0;
  let raf = 0;

  function medir() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ancho = canvas.clientWidth;
    alto = canvas.clientHeight;
    canvas.width = ancho * dpr;
    canvas.height = alto * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const total = Math.round(((ancho * alto) / 9000) * densidad);
    copos = Array.from({ length: Math.min(total, 400) }, () => nuevo(true));
  }

  function nuevo(enCualquierAltura) {
    const r = Math.random() ** 2 * 3.2 + 0.8;
    return {
      x: Math.random() * ancho,
      y: enCualquierAltura ? Math.random() * alto : -10,
      r,
      vy: r * 0.35 + 0.25,
      fase: Math.random() * Math.PI * 2,
      alfa: 0.35 + Math.random() * 0.55,
    };
  }

  function dibujar() {
    ctx.clearRect(0, 0, ancho, alto);
    for (const c of copos) {
      ctx.globalAlpha = c.alfa;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function cuadro() {
    for (const c of copos) {
      c.fase += 0.012;
      c.y += c.vy;
      c.x += Math.sin(c.fase) * 0.35;
      if (c.y > alto + 10) Object.assign(c, nuevo(false));
    }
    dibujar();
    raf = requestAnimationFrame(cuadro);
  }

  function arrancar() {
    cancelAnimationFrame(raf);
    if (reducir.matches || document.hidden) dibujar();
    else raf = requestAnimationFrame(cuadro);
  }

  medir();
  arrancar();
  window.addEventListener('resize', () => {
    medir();
    arrancar();
  });
  document.addEventListener('visibilitychange', arrancar);
  reducir.addEventListener('change', arrancar);
}
