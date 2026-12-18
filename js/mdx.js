// Doppiando — separazione voce / colonna con una rete MDX-Net (Ultimate Vocal Remover, licenza MIT).
// Il modello restituisce la colonna internazionale (musica + effetti); la voce è il mix meno la colonna.
import { FFT } from './dsp.js';

export const HQ3 = { nFft: 6144, hop: 1024, dimF: 3072, dimT: 256, compensate: 1.022, sampleRate: 44100 };

export function plan(cfg = HQ3) {
  const { nFft, hop, dimT } = cfg;
  const chunk = hop * (dimT - 1), trim = nFft / 2, gen = chunk - 2 * trim;
  const win = new Float64Array(nFft);
  for (let i = 0; i < nFft; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / nFft);
  const L = chunk + 2 * trim, wsum = new Float64Array(L);
  for (let t = 0; t < dimT; t++) for (let i = 0; i < nFft; i++) wsum[t * hop + i] += win[i] * win[i];
  return { ...cfg, chunk, trim, gen, win, wsum, L, fft: new FFT(nFft), re: new Float64Array(nFft), im: new Float64Array(nFft), accL: new Float64Array(L), accR: new Float64Array(L) };
}

/** STFT stereo di un pezzo lungo `chunk`, nel formato del modello: [L re, L im, R re, R im][f][t]. */
export function stft(P, L, R, out) {
  const { nFft: n, hop, dimF, dimT, trim, chunk, win, re, im, fft } = P;
  const refl = (j) => (j < 0 ? -j : j >= chunk ? 2 * (chunk - 1) - j : j);
  const plane = dimF * dimT;
  for (let t = 0; t < dimT; t++) {
    const base = t * hop - trim;
    for (let i = 0; i < n; i++) { const s = refl(base + i); re[i] = L[s] * win[i]; im[i] = R[s] * win[i]; }
    fft.forward(re, im);
    for (let f = 0; f < dimF; f++) {
      const g = (n - f) % n, o = f * dimT + t;
      if (f < 3) { out[o] = out[plane + o] = out[2 * plane + o] = out[3 * plane + o] = 0; continue; }
      out[o] = (re[f] + re[g]) / 2;
      out[plane + o] = (im[f] - im[g]) / 2;
      out[2 * plane + o] = (im[f] + im[g]) / 2;
      out[3 * plane + o] = -(re[f] - re[g]) / 2;
    }
  }
}

/** Inversa: dal formato del modello a due canali lunghi `chunk`. */
export function istft(P, spec, outL, outR) {
  const { nFft: n, hop, dimF, dimT, trim, chunk, win, wsum, re, im, fft, accL, accR } = P;
  const plane = dimF * dimT;
  accL.fill(0); accR.fill(0);
  for (let t = 0; t < dimT; t++) {
    re.fill(0); im.fill(0);
    for (let f = 0; f < dimF; f++) {
      const o = f * dimT + t;
      const lr = spec[o], li = f ? spec[plane + o] : 0, rr = spec[2 * plane + o], ri = f ? spec[3 * plane + o] : 0;
      re[f] = lr - ri; im[f] = li + rr;
      if (f) { re[n - f] = lr + ri; im[n - f] = -li + rr; }
    }
    fft.inverse(re, im);
    const base = t * hop;
    for (let i = 0; i < n; i++) { accL[base + i] += re[i] * win[i]; accR[base + i] += im[i] * win[i]; }
  }
  for (let j = 0; j < chunk; j++) { const w = wsum[j + trim] || 1; outL[j] = accL[j + trim] / w; outR[j] = accR[j + trim] / w; }
}

/**
 * Separa un mix stereo a 44,1 kHz. `run(spec)` esegue il modello e restituisce lo spettro della colonna.
 * Restituisce la colonna (L, R); la voce si ottiene sottraendola al mix.
 */
export async function separate(left, right, run, { cfg = HQ3, onProgress, cancelled } = {}) {
  const P = plan(cfg), { chunk, trim, gen, dimF, dimT } = P, N = left.length;
  const pad = gen + trim - (N % gen), total = trim + N + pad, X = 1024;
  const mixL = new Float32Array(total), mixR = new Float32Array(total);
  mixL.set(left, trim); mixR.set(right, trim);
  const accL = new Float32Array(total), accR = new Float32Array(total);
  const spec = new Float32Array(4 * dimF * dimT), oL = new Float32Array(chunk), oR = new Float32Array(chunk);
  const count = Math.floor(total / gen);
  for (let i = 0; i < count; i++) {
    if (cancelled?.()) throw new Error('annullato');
    const s = i * gen;
    stft(P, mixL.subarray(s, s + chunk), mixR.subarray(s, s + chunk), spec);
    const pred = await run(spec);
    istft(P, pred, oL, oR);
    const a = trim - X, b = trim + gen + X;
    for (let j = a; j < b && s + j < total; j++) {
      let w = 1;
      if (i > 0 && j < a + 2 * X) w = (j - a) / (2 * X);
      if (i < count - 1 && j >= b - 2 * X) w = 1 - (j - (b - 2 * X)) / (2 * X);
      accL[s + j] += oL[j] * w; accR[s + j] += oR[j] * w;
    }
    onProgress?.((i + 1) / count, i + 1, count);
  }
  const bedL = new Float32Array(N), bedR = new Float32Array(N), c = cfg.compensate;
  for (let i = 0; i < N; i++) { bedL[i] = accL[trim + i] * c; bedR[i] = accR[trim + i] * c; }
  return [bedL, bedR];
}
