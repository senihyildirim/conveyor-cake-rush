// Tiny synthesized sound effects (WebAudio). No audio files.

const SEAT_SCALE = [0, 4, 7, 12, 16, 19]; // a cake climbs a chord, one note a layer

export class Sfx {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.lastPop = 0;
    this.lastLand = 0;
  }

  // Browsers only allow audio after a user gesture; call this from one.
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  ready() {
    return this.enabled && this.ctx && this.ctx.state === 'running';
  }

  tone({ freq, to = freq, dur = 0.12, type = 'sine', gain = 0.2, delay = 0 }) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noiseBuffer() {
    if (!this.noise) {
      const length = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  // A band of noise that sweeps from one pitch to another.
  hiss({ from, to, dur, gain, q = 1.2, delay = 0 }) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.06, dur * 0.3));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(amp).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  // A layer leaves its stack.
  pop() {
    if (!this.ready() || this.ctx.currentTime - this.lastPop < 0.03) return;
    this.lastPop = this.ctx.currentTime;
    this.tone({ freq: 380, to: 760, dur: 0.09, type: 'sine', gain: 0.2 });
    this.hiss({ from: 1400, to: 3200, dur: 0.12, gain: 0.05, q: 0.8 });
  }

  // It drops onto the belt.
  land() {
    if (!this.ready() || this.ctx.currentTime - this.lastLand < 0.03) return;
    this.lastLand = this.ctx.currentTime;
    this.tone({ freq: 230, to: 170, dur: 0.08, type: 'sine', gain: 0.16 });
  }

  // A layer sits down on a cake. Each layer of a cake sounds a note higher.
  place(seat) {
    const semis = SEAT_SCALE[Math.min(seat, SEAT_SCALE.length - 1)];
    const freq = 523.25 * 2 ** (semis / 12);
    this.tone({ freq, to: freq * 1.02, dur: 0.16, type: 'triangle', gain: 0.22 });
    this.tone({ freq: freq * 2, dur: 0.14, type: 'sine', gain: 0.06, delay: 0.03 });
  }

  // A cake is finished: the bell rings.
  complete() {
    this.tone({ freq: 1318.5, dur: 0.5, type: 'sine', gain: 0.2 });
    this.tone({ freq: 1568, dur: 0.6, type: 'sine', gain: 0.16, delay: 0.1 });
    this.tone({ freq: 2093, dur: 0.7, type: 'sine', gain: 0.12, delay: 0.2 });
  }

  // It is carried off.
  serve() {
    this.hiss({ from: 900, to: 2800, dur: 0.24, gain: 0.12, q: 0.8 });
    this.tone({ freq: 700, to: 1150, dur: 0.12, type: 'sine', gain: 0.1 });
  }

  thud() {
    this.tone({ freq: 150, to: 85, dur: 0.12, type: 'sine', gain: 0.24 });
  }

  // The belt has one place left.
  warn() {
    this.tone({ freq: 880, to: 660, dur: 0.14, type: 'triangle', gain: 0.16 });
  }

  click() {
    this.tone({ freq: 660, to: 880, dur: 0.07, type: 'triangle', gain: 0.18 });
  }

  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      this.tone({ freq, dur: 0.28, type: 'triangle', gain: 0.24, delay: i * 0.09 });
    });
  }

  lose() {
    [392, 330, 262, 196].forEach((freq, i) => {
      this.tone({ freq, to: freq * 0.94, dur: 0.3, type: 'sine', gain: 0.24, delay: i * 0.14 });
    });
  }
}
