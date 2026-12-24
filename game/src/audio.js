// Every sound is synthesized live with WebAudio: no audio files ship
// with the game, so it plays offline from its own folder.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.windGain = null;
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
    this.startWind();
    return true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur, { type = 'sine', vol = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noiseBurst(dur, { vol = 0.15, freq = 1200, delay = 0 } = {}) {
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
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  startWind() {
    const len = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = last * 0.98 + (Math.random() * 2 - 1) * 0.02;
      data[i] = last * 3;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.05;
    src.connect(filter).connect(this.windGain).connect(this.master);
    src.start();
  }

  setWeather(weather) {
    if (this.windGain) {
      const target = weather === 'rain' ? 0.16 : weather === 'fog' ? 0.03 : 0.06;
      this.windGain.gain.linearRampToValueAtTime(target, this.ctx.currentTime + 2);
    }
  }

  swing() { this.noiseBurst(0.14, { vol: 0.1, freq: 2200 }); }
  hit() { this.tone(180, 0.12, { type: 'square', vol: 0.1, slideTo: 70 }); }
  hurt() { this.tone(240, 0.22, { type: 'sawtooth', vol: 0.12, slideTo: 110 }); }
  dash() { this.noiseBurst(0.2, { vol: 0.07, freq: 900 }); }
  pickup() { this.tone(880, 0.16, { vol: 0.14 }); this.tone(1318, 0.24, { vol: 0.12, delay: 0.07 }); }
  coin() { this.tone(1568, 0.1, { type: 'triangle', vol: 0.1 }); }
  herb() { this.tone(523, 0.2, { type: 'triangle', vol: 0.12 }); this.tone(784, 0.3, { type: 'triangle', vol: 0.1, delay: 0.09 }); }
  shard(count) {
    const base = 392 * Math.pow(2, count / 12);
    [0, 4, 7, 12].forEach((step, i) =>
      this.tone(base * Math.pow(2, step / 12), 0.5, { type: 'triangle', vol: 0.13, delay: i * 0.09 }));
  }
  quest() {
    [523, 659, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.45, { type: 'triangle', vol: 0.13, delay: i * 0.11 }));
  }
  levelUp() {
    [440, 554, 659, 880, 1108].forEach((f, i) =>
      this.tone(f, 0.5, { vol: 0.12, delay: i * 0.09 }));
  }
  beacon() {
    [262, 392, 523, 659, 784, 1046].forEach((f, i) =>
      this.tone(f, 1.4, { type: 'triangle', vol: 0.14, delay: i * 0.16 }));
  }
  bird() {
    const f = 2400 + Math.random() * 900;
    this.tone(f, 0.09, { vol: 0.025, slideTo: f * 1.25 });
    this.tone(f * 1.1, 0.08, { vol: 0.02, slideTo: f * 0.9, delay: 0.13 });
  }
}
