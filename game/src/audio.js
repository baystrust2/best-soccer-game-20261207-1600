// All sound is synthesised with WebAudio — no audio files, no network.
// Whistle, boot-on-ball thump, crowd bed, goal roar and horn are built from
// oscillators and filtered noise, so the game stays a handful of static files.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crowdGain = null;
    this.crowdSource = null;
    this.excitement = 0.25;
  }

  // Created lazily on the first user gesture: browsers block audio before one.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      this.startCrowdBed();
      return true;
    } catch {
      return false;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.ctx.suspend();
    if (this.ctx && !this.muted) this.ctx.resume();
    return this.muted;
  }

  // The crowd never stops: a looped noise buffer through a low-pass filter,
  // its gain following the match excitement (shots, goals, near misses).
  startCrowdBed() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.96 + white * 0.04; // brown-ish murmur
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0.05;
    source.connect(filter).connect(this.crowdGain).connect(ctx.destination);
    source.start();
    this.crowdSource = source;
  }

  setExcitement(level, dt) {
    this.excitement += (level - this.excitement) * Math.min(1, dt * 1.5);
    if (this.crowdGain && !this.muted) {
      this.crowdGain.gain.value = 0.03 + this.excitement * 0.16;
    }
  }

  // A short swell of the crowd bed: used on shots on target and goals.
  roar(strength = 1) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.crowdGain.gain.cancelScheduledValues(t);
    this.crowdGain.gain.setValueAtTime(this.crowdGain.gain.value, t);
    this.crowdGain.gain.linearRampToValueAtTime(0.05 + 0.22 * strength, t + 0.15);
    this.crowdGain.gain.linearRampToValueAtTime(0.03 + this.excitement * 0.16, t + 2.2);
  }

  thump(power = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.35 * power, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  }

  // Two-tone referee whistle: a short blast, or a long one for full-time.
  whistle(long = false) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const dur = long ? 0.9 : 0.28;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(2350, ctx.currentTime);
    osc.frequency.setValueAtTime(1950, ctx.currentTime + dur * 0.5);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
    gain.gain.setValueAtTime(0.12, ctx.currentTime + dur - 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.05);
  }

  // A low brass-ish horn for goals, three stacked detuned saws.
  horn() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    [220, 277, 330].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 12;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 1.5);
    });
  }
}
