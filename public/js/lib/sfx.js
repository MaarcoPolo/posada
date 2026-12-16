// Efectos de sonido sintetizados con Web Audio API (cero archivos, cero licencias).
// Si existe /sounds/<nombre>.mp3|.ogg (CC0, registrado en CREDITS.md) se usa ese archivo en su lugar.
// Solo suena en la TV; los celulares usan vibración.

const CLAVE_SILENCIO = 'posada:silencio';
const CLAVE_MUSICA = 'posada:musica';

// Frecuencias (Hz)
const N = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77, C6: 1046.5, E6: 1318.51, G6: 1567.98,
};

// "Jingle Bells" (James Lord Pierpont, 1857 — dominio público). [nota, tiempos]
const JINGLE_BELLS = [
  ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
  ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
  ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4], [null, 4],
];

// "Noche de Paz" (Franz Xaver Gruber, 1818 — dominio público). Tiempos en corcheas (6/8).
const NOCHE_DE_PAZ = [
  ['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3], ['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3],
  ['D5', 2], ['D5', 1], ['B4', 3], ['C5', 2], ['C5', 1], ['G4', 3],
  ['A4', 2], ['A4', 1], ['C5', 1.5], ['B4', 0.5], ['A4', 1], ['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3],
  ['A4', 2], ['A4', 1], ['C5', 1.5], ['B4', 0.5], ['A4', 1], ['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3],
  ['D5', 2], ['D5', 1], ['F5', 1.5], ['D5', 0.5], ['B4', 1], ['C5', 3], ['E5', 3],
  ['C5', 1.5], ['G4', 0.5], ['E4', 1], ['G4', 1.5], ['F4', 0.5], ['D4', 1], ['C4', 6], [null, 6],
];

const CANCIONES = [
  { notas: JINGLE_BELLS, tiempo: 0.26 },
  { notas: NOCHE_DE_PAZ, tiempo: 0.3 },
];

class Sfx {
  ctx = null;
  maestro = null;
  musicaGanancia = null;
  archivos = new Map();
  silencio = localStorage.getItem(CLAVE_SILENCIO) === '1';
  musicaActiva = localStorage.getItem(CLAVE_MUSICA) !== '0';
  musicaSonando = false;
  temporizadorMusica = 0;
  cancion = 0;

  get activo() {
    return !!this.ctx;
  }

  /** Debe llamarse desde un gesto del usuario (política de autoplay). */
  async activar() {
    if (this.ctx) return this.ctx.resume();
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!Contexto) return;
    this.ctx = new Contexto();
    this.maestro = this.ctx.createGain();
    this.maestro.gain.value = this.silencio ? 0 : 0.9;
    // Compresor suave para que los efectos fuertes no saturen las bocinas de la tele.
    const compresor = this.ctx.createDynamicsCompressor();
    compresor.threshold.value = -14;
    this.maestro.connect(compresor).connect(this.ctx.destination);
    this.musicaGanancia = this.ctx.createGain();
    this.musicaGanancia.gain.value = 0.14;
    this.musicaGanancia.connect(this.maestro);
    await this.ctx.resume();
    this.cargarArchivos();
  }

  async cargarArchivos() {
    try {
      const res = await fetch('/api/publico/sonidos');
      const { archivos } = await res.json();
      for (const [nombre, url] of Object.entries(archivos)) {
        const datos = await (await fetch(url)).arrayBuffer();
        this.archivos.set(nombre, await this.ctx.decodeAudioData(datos));
      }
    } catch {
      /* sin archivos: todo sintetizado */
    }
  }

  setSilencio(valor) {
    this.silencio = valor;
    localStorage.setItem(CLAVE_SILENCIO, valor ? '1' : '0');
    if (this.maestro) this.maestro.gain.setTargetAtTime(valor ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  /** Reproduce un efecto por nombre. Devuelve su duración aproximada en segundos. */
  tocar(nombre, opciones = {}) {
    if (!this.ctx) return 0;
    const buffer = this.archivos.get(nombre);
    if (buffer) {
      const fuente = this.ctx.createBufferSource();
      fuente.buffer = buffer;
      fuente.connect(this.maestro);
      fuente.start();
      return buffer.duration;
    }
    return this[`_${nombre}`]?.(opciones) ?? 0;
  }

  // ---------- Bloques ----------

  ruido(segundos) {
    const largo = Math.ceil(this.ctx.sampleRate * segundos);
    const buffer = this.ctx.createBuffer(1, largo, this.ctx.sampleRate);
    const datos = buffer.getChannelData(0);
    for (let i = 0; i < largo; i++) datos[i] = Math.random() * 2 - 1;
    const fuente = this.ctx.createBufferSource();
    fuente.buffer = buffer;
    return fuente;
  }

  envolvente(ganancia, t, ataque, pico, caida) {
    ganancia.gain.setValueAtTime(0.0001, t);
    ganancia.gain.exponentialRampToValueAtTime(pico, t + ataque);
    ganancia.gain.exponentialRampToValueAtTime(0.0001, t + ataque + caida);
  }

  campana(frecuencia, t, volumen = 0.35, duracion = 1.4, destino = this.maestro) {
    // Parciales inarmónicos de campana.
    for (const [razon, vol] of [
      [1, 1],
      [2.0, 0.5],
      [3.0, 0.25],
      [4.2, 0.18],
      [5.4, 0.1],
    ]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.frequency.value = frecuencia * razon;
      this.envolvente(g, t, 0.004, volumen * vol, duracion / razon ** 0.4);
      osc.connect(g).connect(destino);
      osc.start(t);
      osc.stop(t + duracion + 0.1);
    }
  }

  cascabeles(t, golpes = 6, volumen = 0.25) {
    for (let i = 0; i < golpes; i++) {
      const ti = t + i * 0.07 + Math.random() * 0.02;
      const fuente = this.ruido(0.12);
      const filtro = this.ctx.createBiquadFilter();
      filtro.type = 'bandpass';
      filtro.frequency.value = 6500 + Math.random() * 2500;
      filtro.Q.value = 6;
      const g = this.ctx.createGain();
      this.envolvente(g, ti, 0.002, volumen, 0.1);
      fuente.connect(filtro).connect(g).connect(this.maestro);
      fuente.start(ti);
    }
  }

  // ---------- Efectos ----------

  _campanita() {
    const t = this.ctx.currentTime;
    this.campana(N.E6, t, 0.22, 1.2);
    this.campana(N.G6, t + 0.11, 0.18, 1.4);
    return 1.5;
  }

  _tic({ urgente = false } = {}) {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = urgente ? 1400 : 1000;
    this.envolvente(g, t, 0.001, 0.12, 0.05);
    osc.connect(g).connect(this.maestro);
    osc.start(t);
    osc.stop(t + 0.08);
    return 0.1;
  }

  _cierre() {
    const t = this.ctx.currentTime;
    this.cascabeles(t, 8, 0.22);
    // Whoosh: ruido con filtro que barre hacia arriba.
    const fuente = this.ruido(0.9);
    const filtro = this.ctx.createBiquadFilter();
    filtro.type = 'bandpass';
    filtro.Q.value = 1.2;
    filtro.frequency.setValueAtTime(300, t + 0.2);
    filtro.frequency.exponentialRampToValueAtTime(3500, t + 0.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
    fuente.connect(filtro).connect(g).connect(this.maestro);
    fuente.start(t + 0.2);
    this.campana(N.C6, t + 0.75, 0.16, 1.2);
    return 1.6;
  }

  /** Redoble de tambor: ruido filtrado con trémolo y crescendo. */
  _redoble({ duracion = 2.4 } = {}) {
    const t = this.ctx.currentTime;
    const fuente = this.ruido(duracion + 0.1);
    const filtro = this.ctx.createBiquadFilter();
    filtro.type = 'bandpass';
    filtro.frequency.value = 900;
    filtro.Q.value = 0.8;
    const tremolo = this.ctx.createGain();
    const lfo = this.ctx.createOscillator();
    const profundidad = this.ctx.createGain();
    lfo.frequency.setValueAtTime(16, t);
    lfo.frequency.linearRampToValueAtTime(28, t + duracion);
    profundidad.gain.value = 0.5;
    tremolo.gain.value = 0.5;
    lfo.connect(profundidad).connect(tremolo.gain);
    const volumen = this.ctx.createGain();
    volumen.gain.setValueAtTime(0.05, t);
    volumen.gain.exponentialRampToValueAtTime(0.7, t + duracion);
    volumen.gain.exponentialRampToValueAtTime(0.0001, t + duracion + 0.08);
    fuente.connect(filtro).connect(tremolo).connect(volumen).connect(this.maestro);
    fuente.start(t);
    lfo.start(t);
    lfo.stop(t + duracion + 0.1);
    return duracion;
  }

  /** Golpe de revelación: bombo + platillo corto. */
  _golpe() {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.35);
    this.envolvente(g, t, 0.003, 0.9, 0.45);
    osc.connect(g).connect(this.maestro);
    osc.start(t);
    osc.stop(t + 0.5);
    const platillo = this.ruido(0.5);
    const filtro = this.ctx.createBiquadFilter();
    filtro.type = 'highpass';
    filtro.frequency.value = 5000;
    const gp = this.ctx.createGain();
    this.envolvente(gp, t, 0.002, 0.18, 0.4);
    platillo.connect(filtro).connect(gp).connect(this.maestro);
    platillo.start(t);
    return 0.5;
  }

  /** Fanfarria brillante para el primer lugar. */
  _fanfarria() {
    const t = this.ctx.currentTime;
    const metal = (frec, inicio, dur, vol = 0.12) => {
      for (const detune of [-6, 6]) {
        const osc = this.ctx.createOscillator();
        const filtro = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = frec;
        osc.detune.value = detune;
        filtro.type = 'lowpass';
        filtro.frequency.setValueAtTime(1200, inicio);
        filtro.frequency.linearRampToValueAtTime(3200, inicio + 0.08);
        g.gain.setValueAtTime(0.0001, inicio);
        g.gain.exponentialRampToValueAtTime(vol, inicio + 0.03);
        g.gain.setValueAtTime(vol, inicio + dur - 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, inicio + dur + 0.25);
        osc.connect(filtro).connect(g).connect(this.maestro);
        osc.start(inicio);
        osc.stop(inicio + dur + 0.3);
      }
    };
    // Ta-ta-ta-táaa
    metal(N.G4, t, 0.14);
    metal(N.C5, t + 0.16, 0.14);
    metal(N.E5, t + 0.32, 0.14);
    metal(N.G5, t + 0.48, 0.32);
    metal(N.E5, t + 0.84, 0.14);
    for (const f of [N.C5, N.E5, N.G5, N.C6]) metal(f, t + 1.02, 1.4, 0.09);
    this.cascabeles(t + 1.02, 10, 0.18);
    this.campana(N.C6, t + 1.02, 0.15, 2);
    return 2.6;
  }

  _pop() {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(900, t);
    osc.frequency.exponentialRampToValueAtTime(180, t + 0.09);
    this.envolvente(g, t, 0.002, 0.35, 0.1);
    osc.connect(g).connect(this.maestro);
    osc.start(t);
    osc.stop(t + 0.15);
    const fuente = this.ruido(0.08);
    const filtro = this.ctx.createBiquadFilter();
    filtro.type = 'highpass';
    filtro.frequency.value = 2500;
    const gr = this.ctx.createGain();
    this.envolvente(gr, t, 0.001, 0.25, 0.06);
    fuente.connect(filtro).connect(gr).connect(this.maestro);
    fuente.start(t);
    return 0.15;
  }

  // ---------- Música de fondo (caja musical) ----------

  setMusica(activa) {
    this.musicaActiva = activa;
    localStorage.setItem(CLAVE_MUSICA, activa ? '1' : '0');
    if (!activa) this.detenerMusica();
  }

  /** Empieza la música si está activada (solo en el lobby). */
  iniciarMusica() {
    if (!this.ctx || !this.musicaActiva || this.musicaSonando) return;
    this.musicaSonando = true;
    this.musicaGanancia.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.3);
    this.tocarCancion();
  }

  detenerMusica() {
    this.musicaSonando = false;
    clearTimeout(this.temporizadorMusica);
    if (this.musicaGanancia) this.musicaGanancia.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
  }

  tocarCancion() {
    if (!this.musicaSonando) return;
    const archivo = this.archivos.get('musica');
    if (archivo) {
      const fuente = this.ctx.createBufferSource();
      fuente.buffer = archivo;
      fuente.connect(this.musicaGanancia);
      fuente.start();
      this.temporizadorMusica = setTimeout(() => this.tocarCancion(), archivo.duration * 1000);
      return;
    }
    const { notas, tiempo } = CANCIONES[this.cancion % CANCIONES.length];
    this.cancion++;
    // Se reafirma el volumen (pudo bajar a 0 al detener).
    this.musicaGanancia.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.1);
    let t = this.ctx.currentTime + 0.1;
    for (const [nota, tiempos] of notas) {
      if (nota) this.campana(N[nota], t, 0.5, Math.max(0.9, tiempos * tiempo * 2.2), this.musicaGanancia);
      t += tiempos * tiempo;
    }
    const total = t - this.ctx.currentTime;
    this.temporizadorMusica = setTimeout(() => this.tocarCancion(), total * 1000 + 2500);
  }
}

export const sfx = new Sfx();

/** Vibración corta en celulares (si el dispositivo la soporta). */
export function vibrar(patron = 30) {
  navigator.vibrate?.(patron);
}
