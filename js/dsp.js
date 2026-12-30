// Doppiando — calcolo numerico condiviso tra pagina e worker. Niente DOM qui dentro.

/* ---------------- FFT complessa: N = 2^k oppure 3·2^k ---------------- */
export class FFT {
  constructor(n) {
    this.n = n;
    this.r3 = n % 3 === 0;
    const m = (this.m = this.r3 ? n / 3 : n);
    if (m & (m - 1)) throw new Error('FFT: dimensione non supportata ' + n);
    const bits = Math.log2(m);
    this.rev = new Uint32Array(m);
    for (let i = 0; i < m; i++) {
      let r = 0, x = i;
      for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; }
      this.rev[i] = r;
    }
    this.cm = new Float64Array(m / 2); this.sm = new Float64Array(m / 2);
    for (let i = 0; i < m / 2; i++) { this.cm[i] = Math.cos((2 * Math.PI * i) / m); this.sm[i] = -Math.sin((2 * Math.PI * i) / m); }
    if (this.r3) {
      this.cn = new Float64Array(n); this.sn = new Float64Array(n);
      for (let i = 0; i < n; i++) { this.cn[i] = Math.cos((2 * Math.PI * i) / n); this.sn[i] = -Math.sin((2 * Math.PI * i) / n); }
      this.sub = [0, 1, 2].map(() => [new Float64Array(m), new Float64Array(m)]);
    }
  }
  _radix2(re, im) {
    const m = this.m, rev = this.rev, cm = this.cm, sm = this.sm;
    for (let i = 0; i < m; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let size = 2; size <= m; size <<= 1) {
      const half = size >> 1, step = m / size;
      for (let i = 0; i < m; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half, wr = cm[k], wi = sm[k];
          const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
  }
  /** Trasformata diretta (segno −), sul posto. */
  forward(re, im) {
    if (!this.r3) return this._radix2(re, im);
    const m = this.m, n = this.n, S = this.sub, mask = m - 1;
    for (let r = 0; r < 3; r++) {
      const [a, b] = S[r];
      for (let i = 0; i < m; i++) { a[i] = re[3 * i + r]; b[i] = im[3 * i + r]; }
      this._radix2(a, b);
    }
    const [r0, i0] = S[0], [r1, i1] = S[1], [r2, i2] = S[2], cn = this.cn, sn = this.sn;
    for (let k = 0; k < n; k++) {
      const q = k & mask, k2 = (2 * k) % n;
      const c1 = cn[k], s1 = sn[k], c2 = cn[k2], s2 = sn[k2];
      re[k] = r0[q] + r1[q] * c1 - i1[q] * s1 + r2[q] * c2 - i2[q] * s2;
      im[k] = i0[q] + r1[q] * s1 + i1[q] * c1 + r2[q] * s2 + i2[q] * c2;
    }
  }
  /** Trasformata inversa con scala 1/N, sul posto. */
  inverse(re, im) {
    const n = this.n;
    for (let i = 0; i < n; i++) im[i] = -im[i];
    this.forward(re, im);
    const s = 1 / n;
    for (let i = 0; i < n; i++) { re[i] *= s; im[i] = -im[i] * s; }
  }
}

/* ---------------- inviluppo, attività vocale, intonazione ---------------- */
export const HOP = 0.01; // 10 ms per tutte le analisi a frame

/** RMS a finestre di 20 ms ogni 10 ms. */
export function envelope(x, sr, hop = HOP) {
  const h = Math.max(1, Math.round(sr * hop)), w = h * 2, n = Math.max(0, Math.floor((x.length - w) / h) + 1);
  const out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0;
    const a = f * h;
    for (let i = a; i < a + w; i++) s += x[i] * x[i];
    out[f] = Math.sqrt(s / w);
  }
  return out;
}

function percentile(arr, p) {
  const a = Array.from(arr).sort((x, y) => x - y);
  return a.length ? a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : 0;
}

/** Soglia di parlato per un inviluppo: rumore di fondo ×4, almeno il 5% del picco. */
export function speechThreshold(env) {
  let mx = 0;
  for (const v of env) if (v > mx) mx = v;
  return Math.max(percentile(env, 20) * 4, mx * 0.05, 1e-4);
}

/** Tratti parlati: [{start,end}] in secondi. Unisce pause brevi e scarta i colpetti. */
export function activity(env, { hop = HOP, threshold, minGap = 0.3, minLen = 0.18, offset = 0 } = {}) {
  const th = threshold ?? speechThreshold(env);
  const seg = [];
  let i = 0;
  while (i < env.length) {
    if (env[i] > th) { let j = i; while (j < env.length && env[j] > th * 0.6) j++; seg.push([i, j]); i = j; } else i++;
  }
  const merged = [];
  for (const s of seg) {
    if (merged.length && (s[0] - merged.at(-1)[1]) * hop < minGap) merged.at(-1)[1] = s[1];
    else merged.push([...s]);
  }
  return merged.filter((s) => (s[1] - s[0]) * hop >= minLen).map((s) => ({ start: offset + s[0] * hop, end: offset + s[1] * hop }));
}

/** Intonazione con YIN, un valore ogni 10 ms (0 = non intonato). */
export function pitchTrack(x, sr, hop = HOP, fmin = 70, fmax = 500) {
  const h = Math.round(sr * hop), W = Math.round(sr * 0.032);
  const tmin = Math.floor(sr / fmax), tmax = Math.min(W - 1, Math.ceil(sr / fmin));
  const n = Math.max(0, Math.floor((x.length - W - tmax) / h));
  const out = new Float32Array(n), d = new Float64Array(tmax + 1);
  for (let f = 0; f < n; f++) {
    const a = f * h;
    let e = 0;
    for (let i = a; i < a + W; i++) e += x[i] * x[i];
    if (e / W < 1e-6) continue;
    d[0] = 1;
    let run = 0, best = -1;
    for (let t = 1; t <= tmax; t++) {
      let s = 0;
      for (let i = a; i < a + W; i++) { const q = x[i] - x[i + t]; s += q * q; }
      run += s;
      d[t] = run > 0 ? (s * t) / run : 1;
    }
    for (let t = tmin; t <= tmax; t++) {
      if (d[t] < 0.15) { while (t + 1 <= tmax && d[t + 1] < d[t]) t++; best = t; break; }
    }
    if (best > 0) {
      const y0 = d[best - 1], y1 = d[best], y2 = best + 1 <= tmax ? d[best + 1] : d[best];
      const den = y0 - 2 * y1 + y2, off = den ? (0.5 * (y0 - y2)) / den : 0;
      out[f] = sr / (best + off);
    }
  }
  return out;
}

/** Impronta della voce di un tratto: bande mel medie (log) + intonazione mediana. */
export function voicePrint(x, sr, start, end) {
  const a = Math.max(0, Math.floor(start * sr)), b = Math.min(x.length, Math.floor(end * sr));
  const seg = x.subarray(a, b);
  const N = 512, fft = new FFT(N), bands = 24, acc = new Float64Array(bands);
  const re = new Float64Array(N), im = new Float64Array(N);
  const mel = (f) => 2595 * Math.log10(1 + f / 700), lo = mel(80), hi = mel(Math.min(7600, sr / 2 - 1));
  const edges = Array.from({ length: bands + 2 }, (_, i) => { const m = lo + ((hi - lo) * i) / (bands + 1); return (700 * (10 ** (m / 2595) - 1) * N) / sr; });
  let frames = 0;
  for (let s = 0; s + N <= seg.length; s += N / 2) {
    let e = 0;
    for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N); re[i] = seg[s + i] * w; im[i] = 0; e += re[i] * re[i]; }
    if (e < 1e-5) continue;
    fft.forward(re, im);
    for (let bnd = 0; bnd < bands; bnd++) {
      let p = 0;
      for (let k = Math.ceil(edges[bnd]); k < edges[bnd + 2] && k < N / 2; k++) {
        const w = k < edges[bnd + 1] ? (k - edges[bnd]) / (edges[bnd + 1] - edges[bnd]) : (edges[bnd + 2] - k) / (edges[bnd + 2] - edges[bnd + 1]);
        p += w * (re[k] * re[k] + im[k] * im[k]);
      }
      acc[bnd] += Math.log(p + 1e-9);
    }
    frames++;
  }
  const v = Array.from(acc, (s) => (frames ? s / frames : 0));
  const mean = v.reduce((s, q) => s + q, 0) / bands;
  for (let i = 0; i < bands; i++) v[i] -= mean; // il timbro, non il volume
  const p = Array.from(pitchTrack(seg, sr)).filter((f) => f > 0).sort((q, r) => q - r);
  const f0 = p.length ? p[p.length >> 1] : 0;
  return { bands: v, f0, voiced: p.length };
}

/** Raggruppa le battute per voce. Restituisce un indice di gruppo per ogni impronta. */
export function clusterVoices(prints, k) {
  const n = prints.length;
  if (!n) return [];
  k = Math.max(1, Math.min(k, n));
  const f0s = prints.map((p) => p.f0).filter((f) => f > 0);
  const f0m = f0s.length ? f0s.reduce((s, f) => s + f, 0) / f0s.length : 150;
  const vec = prints.map((p) => [...p.bands.map((b) => b * 0.35), p.f0 > 0 ? 6 * Math.log2(p.f0 / f0m) : 0]);
  const dist = (a, b) => a.reduce((s, q, i) => s + (q - b[i]) ** 2, 0);
  // inizializzazione deterministica: il più lontano dal già scelto
  const cent = [vec[0].slice()];
  while (cent.length < k) {
    let bi = 0, bd = -1;
    vec.forEach((v, i) => { const d = Math.min(...cent.map((c) => dist(v, c))); if (d > bd) { bd = d; bi = i; } });
    cent.push(vec[bi].slice());
  }
  let lab = new Array(n).fill(0);
  for (let it = 0; it < 30; it++) {
    const nl = vec.map((v) => { let b = 0, bd = Infinity; cent.forEach((c, j) => { const d = dist(v, c); if (d < bd) { bd = d; b = j; } }); return b; });
    const same = nl.every((l, i) => l === lab[i]);
    lab = nl;
    cent.forEach((c, j) => {
      const mem = vec.filter((_, i) => lab[i] === j);
      if (mem.length) for (let d = 0; d < c.length; d++) c[d] = mem.reduce((s, v) => s + v[d], 0) / mem.length;
    });
    if (same && it) break;
  }
  // il gruppo che parla per primo diventa il numero 0
  const order = [];
  lab.forEach((l) => { if (!order.includes(l)) order.push(l); });
  return lab.map((l) => order.indexOf(l));
}

/** Quante voci sembrano esserci (1..max) con un criterio di separazione semplice. */
export function guessVoiceCount(prints, max = 4) {
  if (prints.length < 3) return Math.min(prints.length, 1) || 1;
  const f0 = prints.map((p) => p.f0).filter((f) => f > 0).sort((a, b) => a - b);
  if (f0.length < 3) return 1;
  const ratio = f0[Math.floor(f0.length * 0.85)] / f0[Math.floor(f0.length * 0.15)];
  return ratio > 1.45 ? Math.min(max, 2) : 1;
}

/* ---------------- testo: sillabe e tempi delle parole ---------------- */
export function syllables(word) {
  const m = word.toLowerCase().match(/[aeiouyàèéìíòóùú]+/g);
  return m ? m.length : 0;
}

/** Divide il testo della battuta in parole con pause segnate da «/» (pausa breve) e «//» (lunga). */
export function tokenize(text) {
  const out = [];
  for (const raw of text.split(/\s+/)) {
    if (!raw) continue;
    if (/^\/+$/.test(raw)) { if (out.length) out.at(-1).pause = raw.length; continue; }
    const stage = /^\(.*\)$/.test(raw) || /^\(/.test(raw);
    out.push({ w: raw, syl: stage ? 0 : Math.max(1, syllables(raw)), stage });
  }
  // le indicazioni tra parentesi su più parole, es. «(RIDE PIANO)»
  let open = false;
  for (const t of out) { if (t.w.startsWith('(')) open = true; if (open) { t.stage = true; t.syl = 0; } if (t.w.endsWith(')')) open = false; }
  return out;
}

/**
 * Tempi di ogni parola per il gobbo: segue il parlato dell'originale quando c'è,
 * altrimenti distribuisce le sillabe in modo uniforme.
 */
export function wordTimes(text, start, end, env, envOffset = 0, hop = HOP) {
  const toks = tokenize(text);
  const syl = toks.reduce((s, t) => s + t.syl, 0) || 1;
  // tratti parlati dell'originale dentro la battuta
  let parts = [];
  if (env && env.length) {
    const a = Math.max(0, Math.floor((start - envOffset) / hop)), b = Math.min(env.length, Math.ceil((end - envOffset) / hop));
    const local = env.subarray(a, b);
    if (local.length > 5) {
      let mx = 0;
      for (const v of local) if (v > mx) mx = v;
      parts = activity(local, { hop, threshold: Math.max(mx * 0.12, 1e-4), minGap: 0.12, minLen: 0.05, offset: envOffset + a * hop });
    }
  }
  if (!parts.length) parts = [{ start, end }];
  // gruppi di parole separati da «/»: si allineano alle pause più lunghe
  const groups = [[]];
  toks.forEach((t, i) => { groups.at(-1).push(t); if (t.pause && i < toks.length - 1) groups.push([]); });
  while (parts.length > groups.length) {
    let bi = 0, bg = Infinity;
    for (let i = 0; i < parts.length - 1; i++) { const g = parts[i + 1].start - parts[i].end; if (g < bg) { bg = g; bi = i; } }
    parts.splice(bi, 2, { start: parts[bi].start, end: parts[bi + 1].end });
  }
  if (parts.length < groups.length) {
    // meno tratti che gruppi: dividi il tratto in proporzione alle sillabe
    const span = { start: parts[0].start, end: parts.at(-1).end };
    const gs = groups.map((g) => g.reduce((s, t) => s + t.syl, 0) || 1), tot = gs.reduce((s, q) => s + q, 0);
    const gap = Math.min(0.25, ((span.end - span.start) * 0.1) / Math.max(1, groups.length - 1));
    const usable = span.end - span.start - gap * (groups.length - 1);
    let t = span.start;
    parts = gs.map((q) => { const p = { start: t, end: t + (usable * q) / tot }; t = p.end + gap; return p; });
  }
  const out = [];
  groups.forEach((g, gi) => {
    const p = parts[gi], gs = g.reduce((s, t) => s + t.syl, 0) || 1;
    let t = p.start;
    for (const tok of g) {
      const d = ((p.end - p.start) * tok.syl) / gs;
      out.push({ w: tok.w, t0: +t.toFixed(3), t1: +(t + d).toFixed(3), stage: tok.stage || undefined, pause: tok.pause || undefined });
      t += d;
    }
  });
  return out;
}

/* ---------------- confronto tra originale e take ---------------- */
function smooth(a, r = 3) {
  const o = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { s += a[j]; c++; }
    o[i] = s / c;
  }
  return o;
}

/** Distanza con segno di x dall'intervallo [a, b]: zero se ci cade dentro. */
const scarto = (x, a, b) => (x < a ? x - a : x > b ? x - b : 0);

/**
 * Confronta l'inviluppo dell'originale con quello del take sulla finestra della battuta.
 * Gli inviluppi sono già campionati ogni 10 ms a partire da `from` (secondi di scena).
 */
export function compareTake({ orig, take, from, line, origPitch, takePitch, hop = HOP }) {
  const n = Math.min(orig?.length ?? 0, take.length);
  const thT = Math.max(speechThreshold(take), 0.008);
  const actT = activity(take, { hop, threshold: thT, minGap: 0.25, minLen: 0.08, offset: from });
  const res = { from, hop };
  if (!actT.length) return { ...res, silent: true, score: 0 };
  res.onset = actT[0].start; res.offset = actT.at(-1).end;
  res.attack = res.onset - line.start; res.release = res.offset - line.end;
  res.duration = res.offset - res.onset; res.target = line.end - line.start;
  let peak = 0;
  for (const v of take) if (v > peak) peak = v;
  res.peak = peak;
  if (orig && n) {
    const thO = speechThreshold(orig);
    const actO = activity(orig, { hop, threshold: thO, minGap: 0.25, minLen: 0.08, offset: from });
    // il riferimento è la voce vera, non solo i segni del copione: un attacco soffiato si sente dopo che la bocca si apre
    const dentro = actO.filter((x) => x.end > line.start + 0.05 && x.start < line.end);
    if (dentro.length) {
      res.origOnset = dentro[0].start; res.origOffset = dentro.at(-1).end;
      if (res.origOnset > line.start) res.attack = scarto(res.onset, line.start, Math.min(res.origOnset, line.end));
      if (res.origOffset < line.end) res.release = scarto(res.offset, Math.max(res.origOffset, line.start), line.end);
      else if (res.origOffset < line.end + 0.4) res.release = scarto(res.offset, line.end, res.origOffset);
    }
    let inter = 0, uni = 0;
    for (let i = 0; i < n; i++) { const a = orig[i] > thO * 0.7, b = take[i] > thT * 0.7; if (a && b) inter++; if (a || b) uni++; }
    res.overlap = uni ? inter / uni : 0;
    const so = smooth(orig, 4), st = smooth(take, 4);
    let mo = 0, mt = 0;
    for (let i = 0; i < n; i++) { mo += so[i]; mt += st[i]; }
    mo /= n; mt /= n;
    let c = 0, vo = 0, vt = 0;
    for (let i = 0; i < n; i++) { const a = so[i] - mo, b = st[i] - mt; c += a * b; vo += a * a; vt += b * b; }
    res.rhythm = vo && vt ? c / Math.sqrt(vo * vt) : 0;
    // dinamica: quanto varia l'energia nel parlato (in dB)
    const spread = (e, th) => { const v = Array.from(e).filter((q) => q > th).map((q) => 20 * Math.log10(q)); if (v.length < 5) return 0; v.sort((a, b) => a - b); return v[Math.floor(v.length * 0.9)] - v[Math.floor(v.length * 0.1)]; };
    res.dynOrig = spread(orig, thO); res.dynTake = spread(take, thT);
    // attacco e chiusura pesano di più: sono quello che si vede sulla bocca. Poi le pause al posto giusto e l'andamento.
    const tra01 = (v) => Math.max(0, Math.min(1, v));
    const att = 1 - tra01((Math.abs(res.attack) - 0.06) / 0.6), chi = 1 - tra01((Math.abs(res.release) - 0.1) / 0.9);
    res.score = Math.round(100 * (0.35 * att + 0.25 * chi + 0.3 * tra01((res.overlap - 0.25) / 0.5) + 0.1 * tra01(res.rhythm / 0.6)));
  } else {
    const t = 1 - Math.min(1, (Math.abs(res.attack) + Math.max(0, res.release) + Math.max(0, -res.release) * 0.5) / Math.max(0.6, res.target));
    res.score = Math.round(100 * Math.max(0, t));
  }
  const semis = (p) => { const v = Array.from(p || []).filter((f) => f > 0).map((f) => 12 * Math.log2(f / 100)); if (v.length < 5) return null; v.sort((a, b) => a - b); return { lo: v[Math.floor(v.length * 0.1)], hi: v[Math.floor(v.length * 0.9)] }; };
  const po = semis(origPitch), pt = semis(takePitch);
  if (po && pt) { res.rangeOrig = po.hi - po.lo; res.rangeTake = pt.hi - pt.lo; }
  return res;
}

/** Le note a matita: frasi brevi e concrete sul take. */
export function takeNotes(m) {
  if (m.silent) return [{ kind: 'red', text: 'Non si sente niente: controlla il microfono.' }];
  const notes = [];
  const s = (v) => Math.abs(v).toFixed(1).replace('.', ',');
  if (m.attack > 0.18) notes.push({ kind: 'red', text: `Parti tardi di ${s(m.attack)} s.` });
  else if (m.attack < -0.18) notes.push({ kind: 'red', text: `Parti in anticipo di ${s(m.attack)} s.` });
  else notes.push({ kind: 'blue', text: 'Attacco a tempo.' });
  if (m.release > 0.25) notes.push({ kind: 'red', text: `Sfori di ${s(m.release)} s: stringi.` });
  else if (m.release < -Math.max(0.35, m.target * 0.2)) notes.push({ kind: 'red', text: `Chiudi ${s(m.release)} s prima della bocca.` });
  else notes.push({ kind: 'blue', text: 'Chiusura giusta.' });
  if (m.peak > 0.97) notes.push({ kind: 'red', text: 'Saturi: allontanati dal microfono.' });
  else if (m.peak < 0.05) notes.push({ kind: 'red', text: 'Volume basso: avvicinati.' });
  if (m.dynOrig && m.dynTake && m.dynTake < m.dynOrig * 0.6) notes.push({ kind: 'red', text: 'Più piatta dell’originale: dai più colore.' });
  if (m.rangeOrig && m.rangeTake && m.rangeTake < m.rangeOrig * 0.55) notes.push({ kind: 'red', text: 'Intonazione monotona: muovi di più la voce.' });
  return notes;
}

/* ---------------- file audio ---------------- */
export function encodeWav(channels, sr) {
  const nc = channels.length, len = channels[0].length, buf = new ArrayBuffer(44 + len * nc * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + len * nc * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, nc, true); v.setUint32(24, sr, true); v.setUint32(28, sr * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, len * nc * 2, true);
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < nc; c++) { const s = Math.max(-1, Math.min(1, channels[c][i])); v.setInt16(o, s < 0 ? s * 32768 : s * 32767, true); o += 2; }
  return buf;
}

/** Media dei canali di un AudioBuffer (o di array). */
export function mono(buf) {
  const ch = buf.numberOfChannels ? Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)) : buf;
  if (ch.length === 1) return ch[0];
  const out = new Float32Array(ch[0].length);
  for (const c of ch) for (let i = 0; i < out.length; i++) out[i] += c[i] / ch.length;
  return out;
}

/** Ricampionamento lineare (per inviluppi e anteprime, non per l'ascolto). */
export function resample(x, from, to) {
  if (from === to) return x;
  const n = Math.floor((x.length * to) / from), out = new Float32Array(n), r = from / to;
  for (let i = 0; i < n; i++) { const p = i * r, j = Math.floor(p), f = p - j; out[i] = (x[j] ?? 0) * (1 - f) + (x[j + 1] ?? x[j] ?? 0) * f; }
  return out;
}

/** Picchi per disegnare una forma d'onda: [min,max] per colonna. */
export function peaks(x, from, to, cols, sr) {
  const out = new Float32Array(cols * 2), a = from * sr, span = ((to - from) * sr) / cols;
  for (let c = 0; c < cols; c++) {
    let lo = 0, hi = 0;
    const s = Math.floor(a + c * span), e = Math.floor(a + (c + 1) * span), step = Math.max(1, Math.floor((e - s) / 64));
    for (let i = Math.max(0, s); i < Math.min(x.length, e); i += step) { const q = x[i]; if (q < lo) lo = q; if (q > hi) hi = q; }
    out[c * 2] = lo; out[c * 2 + 1] = hi;
  }
  return out;
}

export const fmtTime = (t, dec = 1) => {
  const neg = t < 0; t = Math.abs(t);
  const m = Math.floor(t / 60), s = t - m * 60;
  return (neg ? '−' : '') + String(m).padStart(2, '0') + ':' + s.toFixed(dec).padStart(dec ? 3 + dec : 2, '0').replace('.', ',');
};
export const fmtSec = (t) => t.toFixed(1).replace('.', ',') + ' s';
