// Synthesized sound for Gloamwick — Web Audio only, no audio files.
// A soft night pad under everything, plus little lantern-and-brass effects.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.padTimer = 0;
    this.chord = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, { type = 'sine', dur = 0.2, gain = 0.15, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.15, gain = 0.12, freq = 900, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  step(sprint) { this.noise({ dur: 0.05, gain: sprint ? 0.05 : 0.03, freq: 420 }); }
  bump() { this.tone(90, { type: 'triangle', dur: 0.08, gain: 0.08 }); }
  gem(n = 0) { this.tone(880 * Math.pow(1.059, n % 8), { type: 'triangle', dur: 0.16, gain: 0.11 }); }
  key() { [659, 880, 1318].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.28, gain: 0.13, delay: i * 0.09 })); }
  door() {
    this.noise({ dur: 0.5, gain: 0.1, freq: 240 });
    this.tone(147, { type: 'sawtooth', dur: 0.55, gain: 0.05, slide: 60 });
    this.tone(587, { type: 'triangle', dur: 0.4, gain: 0.1, delay: 0.35 });
  }
  locked() { this.tone(196, { type: 'square', dur: 0.09, gain: 0.05 }); this.tone(185, { type: 'square', dur: 0.12, gain: 0.05, delay: 0.1 }); }
  hurt() { this.tone(330, { type: 'sawtooth', dur: 0.25, gain: 0.14, slide: -190 }); this.noise({ dur: 0.18, gain: 0.1, freq: 700 }); }
  alert() { this.tone(1175, { type: 'square', dur: 0.1, gain: 0.045 }); this.tone(1175, { type: 'square', dur: 0.1, gain: 0.045, delay: 0.14 }); }
  powerup() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, { type: 'sine', dur: 0.3, gain: 0.11, delay: i * 0.07 })); }
  freeze() { this.tone(1568, { type: 'sine', dur: 0.7, gain: 0.1, slide: -700 }); }
  trap() { this.noise({ dur: 0.12, gain: 0.14, freq: 1800 }); this.tone(220, { type: 'square', dur: 0.15, gain: 0.07, slide: -80 }); }
  clear() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.55, gain: 0.13, delay: i * 0.13 })); }
  over() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.6, gain: 0.12, delay: i * 0.22 })); }
  click() { this.tone(740, { type: 'triangle', dur: 0.06, gain: 0.07 }); }

  // Slow two-note night pad, advanced from the game loop.
  updatePad(dt, playing) {
    if (!this.ctx || this.muted || !playing) return;
    this.padTimer -= dt;
    if (this.padTimer > 0) return;
    this.padTimer = 4.2;
    const chords = [[220, 330], [174.6, 261.6], [196, 293.7], [164.8, 246.9]];
    const [a, b] = chords[this.chord++ % chords.length];
    for (const f of [a, b]) {
      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.028, t0 + 1.4);
      g.gain.linearRampToValueAtTime(0, t0 + 4.4);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + 4.5);
    }
  }
}
