// Doppiando — piccoli attrezzi per l'interfaccia.

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

/** Crea un elemento: h('button.btn-piccolo', {onclick}, 'testo', figli…) */
export function h(tag, attrs = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) e.style.setProperty(sk, sv); else e.style[sk] = sv; }
    else if (k === 'html') e.innerHTML = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

let toastTimer;
export function toast(msg, ms = 4200) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

export function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}

export const slug = (s) => (s || 'scena').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scena';

/** Il voto a matita rossa: un cerchio fatto a mano attorno al numero. */
export function drawGrade(box, score, label = 'su 100') {
  box.hidden = score == null;
  if (score == null) return;
  let seed = (score + 7) * 9301;
  const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const pts = [];
  const a0 = -1.9, sweep = Math.PI * 2 + 0.55;
  for (let i = 0; i <= 36; i++) {
    const a = a0 + (sweep * i) / 36, k = 1 + (r() - 0.5) * 0.07 + (i / 36) * 0.06;
    pts.push([50 + Math.cos(a) * 46 * k, 40 + Math.sin(a) * 31 * k]);
  }
  const d = 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L');
  box.innerHTML = `<svg viewBox="0 0 100 80" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><b>${score}</b><small>${label}</small>`;
  box.setAttribute('aria-label', `Sincronismo ${score} su 100`);
}

/** Adatta un canvas alla sua dimensione a schermo. Restituisce contesto, larghezza e altezza in px CSS. */
export function fitCanvas(c) {
  const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(10, Math.round(r.width)), hh = Math.max(10, Math.round(r.height));
  if (c.width !== w * dpr || c.height !== hh * dpr) { c.width = w * dpr; c.height = hh * dpr; }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hh);
  return { g, w, h: hh };
}

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

/**
 * Disegna il confronto: inviluppo dell'originale (blu, pieno) e del take (rosso, contorno),
 * con la battuta segnata e, sotto, l'andamento dell'intonazione.
 */
export function drawCompare(c, { from, to, line, origEnv, takeEnv, origPitch, takePitch, playhead, hop = 0.01, live }) {
  const { g, w, h } = fitCanvas(c);
  const blu = css('--blu'), rosso = css('--rosso'), vel = css('--velina');
  const pitchH = 26, top = 4, waveH = h - pitchH - 8, mid = top + waveH / 2;
  const x = (t) => ((t - from) / (to - from)) * w;
  g.fillStyle = 'rgba(95,181,178,0.13)';
  g.fillRect(x(line.start), top, x(line.end) - x(line.start), waveH);
  g.strokeStyle = blu; g.lineWidth = 1.5;
  for (const t of [line.start, line.end]) {
    const X = Math.round(x(t)) + 0.5, d = t === line.start ? 6 : -6;
    g.beginPath(); g.moveTo(X + d, top); g.lineTo(X, top); g.lineTo(X, top + waveH); g.lineTo(X + d, top + waveH); g.stroke();
  }
  g.strokeStyle = vel; g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, mid + 0.5); g.lineTo(w, mid + 0.5); g.stroke();
  const draw = (env, color, fill) => {
    if (!env || !env.length) return;
    let mx = 0;
    for (const v of env) if (v > mx) mx = v;
    if (mx <= 0) return;
    const amp = (i) => Math.min(1, env[i] / mx) * (waveH / 2 - 2);
    g.beginPath();
    for (let i = 0; i < env.length; i++) { const X = x(from + i * hop); i ? g.lineTo(X, mid - amp(i)) : g.moveTo(X, mid - amp(i)); }
    for (let i = env.length - 1; i >= 0; i--) g.lineTo(x(from + i * hop), mid + amp(i));
    g.closePath();
    if (fill) { g.fillStyle = color + '40'; g.fill(); g.strokeStyle = color + 'aa'; g.lineWidth = 1; g.stroke(); }
    else { g.strokeStyle = color; g.lineWidth = 1.6; g.stroke(); }
  };
  draw(origEnv, blu, true);
  draw(takeEnv, rosso, false);
  // intonazione: semitoni, stessa scala per entrambi
  const py = h - pitchH;
  g.fillStyle = 'rgba(35,38,43,0.04)';
  g.fillRect(0, py, w, pitchH);
  const all = [...(origPitch || []), ...(takePitch || [])].filter((f) => f > 0).map((f) => 12 * Math.log2(f / 55));
  if (all.length > 4) {
    all.sort((a, b) => a - b);
    const lo = all[Math.floor(all.length * 0.03)] - 1, hi = all[Math.floor(all.length * 0.97)] + 1;
    const dot = (arr, color) => {
      if (!arr) return;
      g.fillStyle = color;
      for (let i = 0; i < arr.length; i++) {
        if (!(arr[i] > 0)) continue;
        const s = 12 * Math.log2(arr[i] / 55), Y = py + pitchH - 3 - ((s - lo) / Math.max(1, hi - lo)) * (pitchH - 6);
        g.fillRect(x(from + i * hop) - 1, Y - 1, 2, 2);
      }
    };
    dot(origPitch, blu);
    dot(takePitch, rosso);
  }
  if (playhead != null && playhead >= from && playhead <= to) {
    g.fillStyle = live ? rosso : css('--grafite');
    g.fillRect(Math.round(x(playhead)), 0, 2, h);
  }
}

/** Forma d'onda compatta (per la regia), da un AudioBuffer o da un array. */
export function drawWave(c, data, sr, { from = 0, to, color = '#555', offset = 0 } = {}) {
  const { g, w, h } = fitCanvas(c);
  if (!data) return;
  const dur = to ?? data.length / sr;
  g.fillStyle = color;
  const step = (dur - from) / w;
  for (let px = 0; px < w; px++) {
    const t = from + px * step - offset;
    if (t < 0 || t > data.length / sr) continue;
    const a = Math.floor(t * sr), b = Math.min(data.length, Math.floor((t + step) * sr));
    let lo = 0, hi = 0;
    const s = Math.max(1, Math.floor((b - a) / 48));
    for (let i = a; i < b; i += s) { const v = data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const y0 = h / 2 - hi * h * 0.48, y1 = h / 2 - lo * h * 0.48;
    g.fillRect(px, y0, 1, Math.max(1, y1 - y0));
  }
}

export function isTyping(e) {
  const t = e.target;
  return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}
