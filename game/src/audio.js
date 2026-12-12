// Synthesised sound: no audio files, just oscillators shaped into
// chimes, thuds and a low vault hum. Starts on the first key or click,
// as browsers require, and M silences it.

export class VaultAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.hum = null;
  }

  wake() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.startHum();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.hum) this.hum.gain.gain.value = this.muted ? 0 : 0.016;
    return this.muted;
  }

  startHum() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 58;
    gain.gain.value = this.muted ? 0 : 0.016;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 0.006;
    lfo.connect(lfoGain).connect(gain.gain);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    lfo.start();
    this.hum = { osc, gain };
  }

  tone(freq, seconds, type = "sine", volume = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + seconds);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }

  step() { this.tone(150 + Math.random() * 40, 0.07, "triangle", 0.025, 90); }
  bump() { this.tone(84, 0.12, "triangle", 0.07, 55); }
  chalk() { this.tone(2400, 0.06, "square", 0.018, 1500); }
  flask() { this.tone(520, 0.22, "sine", 0.1, 780); this.tone(1040, 0.3, "sine", 0.05, null, 0.08); }
  shard(count) {
    const base = 660 * Math.pow(1.122, count);
    this.tone(base, 0.5, "sine", 0.13);
    this.tone(base * 1.5, 0.65, "sine", 0.08, null, 0.09);
    this.tone(base * 2, 0.8, "sine", 0.05, null, 0.18);
  }
  gateOpen() {
    for (let i = 0; i < 5; i++) this.tone(392 * Math.pow(1.189, i), 0.7, "triangle", 0.1, null, i * 0.11);
  }
  pulse() { this.tone(1180, 0.45, "sine", 0.07, 590); }
  wispHit() { this.tone(320, 0.35, "sawtooth", 0.09, 110); this.tone(90, 0.4, "triangle", 0.12, 50); }
  denied() { this.tone(196, 0.18, "square", 0.05); this.tone(185, 0.24, "square", 0.05, null, 0.14); }
  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((n, i) => this.tone(n, 0.55, "triangle", 0.11, null, i * 0.13));
  }
  fail() {
    const notes = [392, 349, 311, 262];
    notes.forEach((n, i) => this.tone(n, 0.5, "triangle", 0.09, null, i * 0.16));
  }
}
