// Doppiando — dalla trascrizione e dalla voce separata alle battute del copione.
import { activity, speechThreshold, HOP } from './dsp.js';

// frasi che Whisper inventa sul silenzio o sulla musica
const ALLUCINAZIONI = /(sottotitoli (creati|a cura|e revisione)|amara\.org|qtss|grazie (a tutti )?per la visione|iscriviti al canale|subtitles by|thanks for watching)/i;

const fine = (s) => /[.?!…»"]$/.test(s.trim());

/** Quanta parte di [a,b] è parlata secondo l'inviluppo della voce. */
function voiced(env, th, a, b) {
  if (!env) return 1;
  const i0 = Math.max(0, Math.floor(a / HOP)), i1 = Math.min(env.length, Math.ceil(b / HOP));
  if (i1 <= i0) return 0;
  let n = 0;
  for (let i = i0; i < i1; i++) if (env[i] > th) n++;
  return n / (i1 - i0);
}

/**
 * words: [{text, start, end}] (parole o frasi), env: inviluppo della voce ogni 10 ms dall'inizio della scena.
 * Restituisce battute {start, end, text}.
 */
export function buildLines({ chunks = [], mode = 'word', env = null, duration }) {
  const th = env ? speechThreshold(env) : 0;
  const segs = env ? activity(env, { threshold: th, minGap: 0.35, minLen: 0.15 }) : [];
  const words = chunks
    .map((c) => ({ text: (c.text || '').trim(), start: +c.start, end: c.end == null || !isFinite(c.end) ? +c.start + 0.4 : +c.end }))
    .filter((w) => w.text && isFinite(w.start) && w.end > w.start - 0.01 && !ALLUCINAZIONI.test(w.text));
  let lines = [];
  if (mode === 'word' && words.length) {
    let cur = null;
    for (const w of words) {
      const gap = cur ? w.start - cur.end : 0;
      const nuova = !cur || gap > 0.7 || (fine(cur.parts.at(-1).text) && gap > 0.25) || w.start - cur.start > 7;
      if (nuova) { cur = { start: w.start, end: w.end, parts: [w] }; lines.push(cur); }
      else { cur.parts.push(w); cur.end = Math.max(cur.end, w.end); }
    }
    lines = lines.map((l) => {
      let text = '';
      l.parts.forEach((w, i) => {
        if (i && w.start - l.parts[i - 1].end > 0.35) text += ' /';
        text += (i ? ' ' : '') + w.text;
      });
      return { start: l.start, end: l.end, text: text.replace(/\s+/g, ' ').trim() };
    });
  } else if (words.length) {
    // solo frasi: se una frase copre più tratti parlati lontani, resta una battuta con le pause segnate
    lines = words.map((w) => ({ start: w.start, end: w.end, text: w.text }));
  } else {
    lines = segs.map((s) => ({ start: s.start, end: s.end, text: '' }));
  }
  if (env && segs.length) {
    // stringe ogni battuta sul parlato vero: via il silenzio ai bordi, recupera le code tagliate
    lines = lines
      .filter((l) => !l.text || voiced(env, th, l.start, l.end) > 0.12)
      .map((l) => {
        const ov = segs.filter((s) => s.end > l.start + 0.05 && s.start < l.end - 0.05);
        if (!ov.length) return l;
        const s = Math.max(l.start - 0.4, ov[0].start), e = Math.min(l.end + 0.5, ov.at(-1).end);
        return e - s > 0.15 ? { ...l, start: s, end: e } : l;
      });
  }
  // niente sovrapposizioni, niente battute fuori scena
  lines.sort((a, b) => a.start - b.start);
  for (let i = 1; i < lines.length; i++) if (lines[i].start < lines[i - 1].end) lines[i - 1].end = Math.max(lines[i - 1].start + 0.1, lines[i].start - 0.02);
  return lines
    .map((l) => ({ ...l, start: +Math.max(0, l.start).toFixed(2), end: +Math.min(duration ?? Infinity, l.end).toFixed(2) }))
    .filter((l) => l.end - l.start >= 0.12);
}
