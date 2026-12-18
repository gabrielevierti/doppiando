// Doppiando — effetti sulla voce. Le stesse catene servono per l'ascolto e per l'esportazione.

export const PRESETS = [
  { id: 'telefono', name: 'Telefono', hint: 'Una voce che arriva da una cornetta o da un cellulare.' },
  { id: 'radio', name: 'Radio', hint: 'Walkie-talkie, radio di bordo, interfono.' },
  { id: 'megafono', name: 'Megafono', hint: 'Altoparlante, annuncio in piazza.' },
  { id: 'microfono', name: 'Al microfono', hint: 'Discorso su un palco, conferenza, presentatore.' },
  { id: 'stanza', name: 'Stanza', hint: 'Un ambiente chiuso piccolo: rende la voce meno «da studio».' },
  { id: 'chiesa', name: 'Chiesa', hint: 'Riverbero lungo di navata in pietra.' },
  { id: 'grotta', name: 'Grotta', hint: 'Riverbero scuro con ritorno d’eco.' },
  { id: 'bagno', name: 'Bagno', hint: 'Piastrelle: riverbero corto e brillante.' },
  { id: 'lontano', name: 'Da lontano', hint: 'Il personaggio parla dal fondo della scena.' },
  { id: 'muro', name: 'Oltre il muro', hint: 'Dietro una porta chiusa, nella stanza accanto.' },
  { id: 'eco', name: 'Eco', hint: 'Montagna, canyon: la voce torna indietro.' },
  { id: 'pensiero', name: 'Pensiero', hint: 'Voce interiore, ricordo, voce narrante sognante.' },
  { id: 'robot', name: 'Robot', hint: 'Macchina, intelligenza artificiale, androide.' },
  { id: 'mostro', name: 'Mostro', hint: 'Voce più grave e cupa.' },
  { id: 'folletto', name: 'Folletto', hint: 'Voce più acuta, da creatura piccola.' },
];
export const presetName = (id) => PRESETS.find((p) => p.id === id)?.name ?? id;

/* ---------------- risposte all'impulso sintetiche (deterministiche) ---------------- */
function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ROOMS = {
  stanza: { len: 0.55, decay: 0.32, pre: 0.006, damp: 0.55, seed: 11 },
  chiesa: { len: 4.2, decay: 3.4, pre: 0.035, damp: 0.25, seed: 23 },
  grotta: { len: 3.0, decay: 2.3, pre: 0.02, damp: 0.12, seed: 37 },
  bagno: { len: 1.0, decay: 0.75, pre: 0.004, damp: 0.75, seed: 41 },
  sala: { len: 1.2, decay: 0.9, pre: 0.012, damp: 0.4, seed: 53 },
  sogno: { len: 2.4, decay: 1.8, pre: 0.02, damp: 0.3, seed: 67 },
};
const irCache = new WeakMap();
function impulse(ctx, kind) {
  let m = irCache.get(ctx);
  if (!m) irCache.set(ctx, (m = new Map()));
  if (m.has(kind)) return m.get(kind);
  const r = ROOMS[kind], sr = ctx.sampleRate, n = Math.floor(r.len * sr), buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), rand = rng(r.seed + c * 101);
    let lp = 0;
    const pre = Math.floor(r.pre * sr);
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      // lo smorzamento delle alte cresce col tempo: il riverbero si scurisce
      const a = Math.min(0.97, r.damp * 0.3 + (t / r.decay) * 0.6);
      lp = lp * a + (rand() * 2 - 1) * (1 - a);
      d[i] = lp * Math.exp((-6.9 * t) / r.decay);
    }
    // qualche prima riflessione
    for (let k = 1; k <= 6; k++) { const at = pre + Math.floor((0.004 + rand() * 0.03 * r.len) * sr); if (at < n) d[at] += (rand() > 0.5 ? 1 : -1) * 0.5 / k; }
    let e = 0;
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    const g = 1 / Math.sqrt(e || 1);
    for (let i = 0; i < n; i++) d[i] *= g * 0.6;
  }
  m.set(kind, buf);
  return buf;
}

/* ---------------- mattoncini ---------------- */
const filt = (ctx, type, f, Q = 0.7, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; b.gain.value = gain; return b; };
const gainN = (ctx, v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
function shaper(ctx, drive) {
  const s = ctx.createWaveShaper(), n = 2048, c = new Float32Array(n), k = Math.tanh(drive);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(drive * x) / k; }
  s.curve = c; s.oversample = '2x';
  return s;
}
function comp(ctx, th = -24, ratio = 4) { const c = ctx.createDynamicsCompressor(); c.threshold.value = th; c.ratio.value = ratio; c.attack.value = 0.005; c.release.value = 0.15; c.knee.value = 6; return c; }
function chain(ctx, ...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes; }
function reverb(ctx, input, output, kind, wet, dry = 1) {
  const cv = ctx.createConvolver();
  cv.normalize = false;
  cv.buffer = impulse(ctx, kind);
  const w = gainN(ctx, wet), d = gainN(ctx, dry);
  input.connect(cv); cv.connect(w); w.connect(output);
  input.connect(d); d.connect(output);
}
function echo(ctx, input, output, time, fb, wet, tone = 3000) {
  const dl = ctx.createDelay(2), f = gainN(ctx, fb), w = gainN(ctx, wet), lp = filt(ctx, 'lowpass', tone);
  input.connect(dl); dl.delayTime.value = time; dl.connect(lp); lp.connect(f); f.connect(dl); lp.connect(w); w.connect(output);
}
function pitch(ctx, ratio) {
  try { const n = new AudioWorkletNode(ctx, 'tono', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }); n.parameters.get('ratio').value = ratio; return n; }
  catch { return gainN(ctx, 1); }
}

/** Costruisce la catena di un effetto: { input, output } con il suono già trattato (niente segnale pulito). */
export function buildPreset(ctx, id) {
  const input = gainN(ctx, 1), output = gainN(ctx, 1);
  switch (id) {
    case 'telefono': chain(ctx, input, filt(ctx, 'highpass', 380), filt(ctx, 'highpass', 380), filt(ctx, 'peaking', 1600, 1, 6), filt(ctx, 'lowpass', 3300), filt(ctx, 'lowpass', 3300), shaper(ctx, 2.2), comp(ctx, -26, 6), gainN(ctx, 1.25), output); break;
    case 'radio': chain(ctx, input, filt(ctx, 'highpass', 650), filt(ctx, 'highpass', 650), filt(ctx, 'lowpass', 2500), filt(ctx, 'lowpass', 2500), shaper(ctx, 6), comp(ctx, -30, 10), gainN(ctx, 0.9), output); break;
    case 'megafono': chain(ctx, input, filt(ctx, 'highpass', 520), filt(ctx, 'peaking', 1900, 2.2, 10), filt(ctx, 'lowpass', 4200), shaper(ctx, 9), gainN(ctx, 0.75), output); break;
    case 'microfono': {
      const pre = chain(ctx, input, filt(ctx, 'highpass', 110), filt(ctx, 'peaking', 3600, 1, 4), comp(ctx, -22, 3)).at(-1);
      reverb(ctx, pre, output, 'sala', 0.28, 1);
      echo(ctx, pre, output, 0.09, 0.0, 0.12);
      break;
    }
    case 'stanza': reverb(ctx, input, output, 'stanza', 0.45, 0.9); break;
    case 'chiesa': { const pre = chain(ctx, input, filt(ctx, 'lowpass', 7000)).at(-1); reverb(ctx, pre, output, 'chiesa', 0.9, 0.65); break; }
    case 'grotta': { reverb(ctx, input, output, 'grotta', 0.75, 0.7); echo(ctx, input, output, 0.32, 0.3, 0.22, 1800); break; }
    case 'bagno': reverb(ctx, input, output, 'bagno', 0.7, 0.85); break;
    case 'lontano': { const pre = chain(ctx, input, filt(ctx, 'highpass', 220), filt(ctx, 'lowpass', 2600), gainN(ctx, 0.45)).at(-1); reverb(ctx, pre, output, 'sala', 0.6, 0.8); break; }
    case 'muro': { const pre = chain(ctx, input, filt(ctx, 'lowpass', 650), filt(ctx, 'lowpass', 650), filt(ctx, 'highpass', 90), gainN(ctx, 0.7)).at(-1); reverb(ctx, pre, output, 'stanza', 0.4, 1); break; }
    case 'eco': { input.connect(output); echo(ctx, input, output, 0.38, 0.42, 0.5, 2600); break; }
    case 'pensiero': {
      const pre = chain(ctx, input, filt(ctx, 'highpass', 160), filt(ctx, 'lowpass', 6500), gainN(ctx, 0.95)).at(-1);
      // un leggero coro: due copie che oscillano di pochi millisecondi
      for (const [base, rate] of [[0.012, 0.31], [0.019, 0.23]]) {
        const d = ctx.createDelay(0.1), lfo = ctx.createOscillator(), depth = gainN(ctx, 0.0025), g = gainN(ctx, 0.35);
        d.delayTime.value = base; lfo.frequency.value = rate; lfo.connect(depth); depth.connect(d.delayTime); lfo.start();
        pre.connect(d); d.connect(g); g.connect(output);
      }
      reverb(ctx, pre, output, 'sogno', 0.55, 0.85);
      break;
    }
    case 'robot': {
      const hp = filt(ctx, 'highpass', 200), ring = gainN(ctx, 0), osc = ctx.createOscillator();
      osc.type = 'sine'; osc.frequency.value = 55; osc.connect(ring.gain); osc.start();
      input.connect(hp); hp.connect(ring);
      const comb = ctx.createDelay(0.05), fb = gainN(ctx, 0.55);
      comb.delayTime.value = 0.009; ring.connect(comb); comb.connect(fb); fb.connect(comb);
      const mixg = gainN(ctx, 1.6);
      ring.connect(mixg); comb.connect(mixg); chain(ctx, mixg, comp(ctx, -24, 6), output);
      break;
    }
    case 'mostro': chain(ctx, input, pitch(ctx, 0.72), filt(ctx, 'lowshelf', 220, 0.7, 5), shaper(ctx, 1.6), filt(ctx, 'lowpass', 4200), gainN(ctx, 1.1), output); break;
    case 'folletto': chain(ctx, input, pitch(ctx, 1.45), filt(ctx, 'highpass', 180), gainN(ctx, 1), output); break;
    default: input.connect(output);
  }
  return { input, output };
}

/* ---------------- zone d'effetto sulla linea del tempo ---------------- */
/** Inviluppo di una zona: punti [tempo di scena, valore]. */
export function zonePoints(z) {
  const fi = Math.max(0.02, Math.min(z.fadeIn ?? 0.1, (z.end - z.start) / 2));
  const fo = Math.max(0.02, Math.min(z.fadeOut ?? 0.1, (z.end - z.start) / 2));
  const m = z.mix ?? 1;
  return [[z.start, 0], [z.start + fi, m], [z.end - fo, m], [z.end, 0]];
}
export function valueAt(points, t) {
  if (!points.length) return 1;
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [ta, va] = points[i - 1], [tb, vb] = points[i];
    if (t <= tb) return tb === ta ? vb : va + ((vb - va) * (t - ta)) / (tb - ta);
  }
  return points.at(-1)[1];
}
/** Il segnale pulito cala mentre le zone salgono. */
export function dryPoints(zones) {
  const zp = zones.map(zonePoints);
  const ts = [...new Set(zp.flat().map((p) => p[0]))].sort((a, b) => a - b);
  if (!ts.length) return [[0, 1]];
  return ts.map((t) => [t, Math.max(0, 1 - zp.reduce((s, p) => s + (t >= p[0][0] && t <= p.at(-1)[0] ? valueAt(p, t) : 0), 0))]);
}

/**
 * Programma un AudioParam con dei punti in tempo di scena.
 * `t0` è il tempo di scena che corrisponde all'istante `when` del contesto.
 */
export function schedule(param, points, t0, when) {
  param.cancelScheduledValues(0);
  param.setValueAtTime(valueAt(points, t0), when);
  for (const [t, v] of points) if (t > t0) param.linearRampToValueAtTime(v, when + (t - t0));
}

/** Il bus della voce: segnale pulito + una catena per ogni zona, ognuna con il suo inviluppo. */
export function voiceBus(ctx, zones, t0, when) {
  const input = gainN(ctx, 1), output = gainN(ctx, 1), dry = gainN(ctx, 1);
  input.connect(dry); dry.connect(output);
  const active = (zones || []).filter((z) => z.end > z.start && z.preset && z.preset !== 'nessuno');
  schedule(dry.gain, dryPoints(active), t0, when);
  for (const z of active) {
    const c = buildPreset(ctx, z.preset), g = gainN(ctx, 0);
    input.connect(c.input); c.output.connect(g); g.connect(output);
    schedule(g.gain, zonePoints(z), t0, when);
  }
  return { input, output };
}
