// Doppiando — processori audio che girano nel thread audio del browser.

/** Registra il microfono campione per campione, con il numero di frame del primo campione. */
class Registratore extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.buf = new Float32Array(4096);
    this.n = 0;
    this.first = 0;
    this.peak = 0;
    this.blocks = 0;
    this.port.onmessage = (e) => {
      if (e.data === 'start') { this.on = true; this.n = 0; }
      else if (e.data === 'stop') { this.flush(); this.on = false; this.port.postMessage({ type: 'stopped' }); }
    };
  }
  flush() {
    if (this.n) this.port.postMessage({ type: 'data', frame: this.first, data: this.buf.slice(0, this.n) });
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > this.peak) this.peak = a; }
      if (this.on) {
        if (this.n === 0) this.first = currentFrame;
        if (this.n + ch.length > this.buf.length) { this.flush(); this.first = currentFrame; }
        this.buf.set(ch, this.n);
        this.n += ch.length;
      }
    }
    if (++this.blocks >= 8) { this.port.postMessage({ type: 'level', peak: this.peak }); this.peak = 0; this.blocks = 0; }
    return true;
  }
}

/** Cambio di tono senza cambiare velocità: due letture di una linea di ritardo che si alternano. */
class Tono extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.N = 16384;
    this.buf = new Float32Array(this.N);
    this.w = 0;
    this.ph = 0;
    this.W = Math.round(sampleRate * 0.05);
  }
  read(pos) {
    const N = this.N, i = Math.floor(pos), f = pos - i;
    const a = this.buf[((i % N) + N) % N], b = this.buf[(((i + 1) % N) + N) % N];
    return a + (b - a) * f;
  }
  process(inputs, outputs, params) {
    const inp = inputs[0] && inputs[0][0], out = outputs[0], o = out[0];
    const r = params.ratio[0], W = this.W, step = (1 - r) / W;
    for (let i = 0; i < o.length; i++) {
      this.buf[this.w] = inp ? inp[i] : 0;
      const p = this.ph, p2 = (p + 0.5) % 1;
      const g1 = Math.sin(Math.PI * p) ** 2;
      o[i] = g1 * this.read(this.w - p * W) + (1 - g1) * this.read(this.w - p2 * W);
      this.ph += step;
      if (this.ph >= 1) this.ph -= 1;
      else if (this.ph < 0) this.ph += 1;
      this.w = (this.w + 1) % this.N;
    }
    for (let c = 1; c < out.length; c++) out[c].set(o);
    return true;
  }
}

registerProcessor('registratore', Registratore);
registerProcessor('tono', Tono);
