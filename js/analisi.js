// Doppiando — dalla trascrizione e dalla voce separata alle battute del copione.
import { activity, speechThreshold, voicePrint, clusterVoices, guessVoiceCount, HOP } from './dsp.js';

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

/* ---------------- battute già scritte: rimetterle a tempo sulla voce vera ---------------- */
/**
 * I sottotitoli stanno a schermo più a lungo della voce e a volte sono sfasati.
 * Qui ogni battuta si stringe sul parlato che trova sotto di sé. `env` = inviluppo della voce separata, o del mix se `pulita` è falso.
 */
export function rimettiATempo(lines, env, dur, { pulita = true, log = () => {} } = {}) {
  const th = speechThreshold(env);
  // per i bordi uso una soglia più bassa: gli attacchi e le code morbide fanno parte della battuta
  const segs = activity(env, { threshold: th * 0.5, minGap: 0.25, minLen: 0.08 });
  const voiced = new Uint8Array(env.length);
  for (let i = 0; i < env.length; i++) voiced[i] = env[i] > th ? 1 : 0;
  let best = 0;
  if (pulita) {
    // spostamento globale: i sottotitoli possono essere sfasati rispetto a questa copia del film
    const score = (shift) => { let s = 0; for (const l of lines) for (let t = l.start + shift; t < l.end + shift; t += HOP) { const i = Math.round(t / HOP); if (i >= 0 && i < voiced.length) s += voiced[i]; } return s; };
    const s0 = score(0);
    let bs = s0;
    for (let sh = -1.5; sh <= 1.5001; sh += 0.05) { const s = score(sh); if (s > bs) { bs = s; best = sh; } }
    if (bs < s0 * 1.08) best = 0;
    if (best) log(`battute spostate di ${best.toFixed(2)} s`);
  }
  const out = lines.map((l) => {
    const a = l.start + best, b = l.end + best;
    if (!pulita) return { ...l, start: a, end: b }; // musica sotto: meglio non toccare i tempi
    const ov = segs.filter((s) => s.end > a - 0.3 && s.start < b + 0.4);
    if (!ov.length) return { ...l, start: a, end: b, _vuota: true };
    const s = Math.max(a - 0.45, ov[0].start), e = Math.min(b + 0.7, ov.at(-1).end);
    return e - s > 0.12 ? { ...l, start: s, end: e } : { ...l, start: a, end: b };
  });
  out.sort((x, y) => x.start - y.start);
  for (let i = 1; i < out.length; i++) if (out[i].start < out[i - 1].end) {
    // due battute attaccate: il confine resta dove lo mettono i sottotitoli
    const prev = lines.find((x) => x.id === out[i - 1].id), cur = lines.find((x) => x.id === out[i].id);
    const taglio = prev && cur ? Math.max(out[i - 1].start + 0.15, Math.min(out[i].end - 0.15, (prev.end + cur.start) / 2 + best)) : out[i].start;
    out[i - 1].end = taglio - 0.01; out[i].start = Math.max(out[i].start, taglio + 0.01);
  }
  return out.map((l) => ({ ...l, start: +Math.max(0, l.start).toFixed(2), end: +Math.min(dur, Math.max(l.end, l.start + 0.15)).toFixed(2) }));
}

/** Assegna un personaggio alle battute che non ce l'hanno, dal timbro. */
export function assegnaVoci(characters, lines, voice16, colors, quante = 'auto') {
  const chars = (characters || []).map((c, i) => ({ ...c, color: c.color || colors[i % colors.length] }));
  if (!lines.some((l) => !l.char)) return { chars, lines };
  const prints = lines.map((l) => voicePrint(voice16, 16000, l.start, l.end));
  const k = quante === 'auto' ? Math.max(chars.length, guessVoiceCount(prints), 1) : +quante;
  const lab = clusterVoices(prints, Math.min(k, lines.length));
  const mappa = new Map();
  // ogni gruppo prende il nome del personaggio più frequente tra le sue battute già assegnate
  for (const g of new Set(lab)) {
    const conta = {};
    lines.forEach((l, i) => { if (lab[i] === g && l.char) conta[l.char] = (conta[l.char] || 0) + 1; });
    const top = Object.entries(conta).sort((a, b) => b[1] - a[1])[0];
    if (top) mappa.set(g, top[0]);
  }
  let n = 0;
  for (const g of new Set(lab)) if (!mappa.has(g)) {
    const f0 = prints.filter((_, i) => lab[i] === g).map((p) => p.f0).filter(Boolean).sort((a, b) => a - b), med = f0[f0.length >> 1] || 0;
    const id = 'voce-' + String.fromCharCode(97 + n);
    chars.push({ id, name: (med && med < 165 ? 'Voce maschile ' : med ? 'Voce femminile ' : 'Voce ') + String.fromCharCode(65 + n), color: colors[chars.length % colors.length], auto: true });
    mappa.set(g, id);
    n++;
  }
  return { chars, lines: lines.map((l, i) => ({ ...l, char: l.char || mappa.get(lab[i]) })) };
}

/* ---------------- sottotitoli ---------------- */
/** Legge .srt e .vtt. Restituisce [{start, end, text}]. */
export function leggiSottotitoli(testo) {
  const t = (h, m, s, ms) => +(h || 0) * 3600 + +m * 60 + +s + +('0.' + ms);
  const out = [];
  for (const b of testo.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const m = b.match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)\s*-->\s*(?:(\d+):)?(\d+):(\d+)[,.](\d+)[^\n]*\n([\s\S]*)/);
    if (!m) continue;
    const text = m[9].replace(/<[^>]+>|\{\\[^}]*\}/g, '').trim();
    if (text) out.push({ start: t(m[1], m[2], m[3], m[4]), end: t(m[5], m[6], m[7], m[8]), text });
  }
  return out.sort((a, b) => a.start - b.start);
}

const PAROLE_IT = /\b(che|non|sono|è|il|la|di|un|una|per|ma|cosa|perché|ho|hai|questo|come|più|anche|mi|ti|si)\b/gi;
const PAROLE_EN = /\b(the|you|and|is|of|to|that|what|it|this|not|have|are|was|my|your|for|with|don't|i'm)\b/gi;
/** Lingua probabile di un testo: 'it', 'en' o ''. */
export function linguaTesto(s) {
  const it = (s.match(PAROLE_IT) || []).length, en = (s.match(PAROLE_EN) || []).length;
  return it > en * 1.3 ? 'it' : en > it * 1.3 ? 'en' : '';
}

/** Dai sottotitoli alle battute: divide i dialoghi col trattino, toglie i rumori, unisce le frasi spezzate. */
export function sottotitoliInBattute(cue, { unisci = true } = {}) {
  const righe = [];
  for (const c of cue) {
    let text = c.text.replace(/[♪♫#][^♪♫#]*[♪♫#]?/g, ' ').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ');
    // «- Ciao. - Ciao.» sono due persone
    const parti = text.replace(/\n\s*[-–—̶]\s*/g, '\u0001').replace(/^\s*[-–—̶]\s*/, '').replace(/([.?!…"])\s+[-–—]\s*(?=\S)/g, '$1\u0001').split('\u0001')
      .map((x) => x.replace(/^\s*[A-ZÀ-Ý][A-ZÀ-Ý .']{1,20}:\s*/, '').replace(/\s+/g, ' ').trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
    if (!parti.length) continue;
    const tot = parti.reduce((s, x) => s + x.length + 4, 0);
    let t = c.start;
    parti.forEach((x, i) => { const d = ((c.end - c.start) * (x.length + 4)) / tot; righe.push({ start: t, end: t + d, text: x, dialogo: parti.length > 1, fin: i === parti.length - 1 }); t += d; });
  }
  if (!unisci) return righe;
  const out = [];
  for (const r of righe) {
    const p = out.at(-1);
    const continua = p && !p.dialogo && !r.dialogo && !/[.?!"”»]$/.test(p.text.replace(/\.\.\.$|…$/, '')) && r.start - p.end < 0.35 && r.end - p.start < 7;
    if (continua) { p.text = p.text.replace(/(\.\.\.|…)$/, '') + ' ' + r.text.replace(/^(\.\.\.|…)\s*/, ''); p.end = r.end; }
    else out.push({ start: r.start, end: r.end, text: r.text, dialogo: r.dialogo });
  }
  return out.map(({ start, end, text }) => ({ start, end, text }));
}

/** Accosta due versioni dei sottotitoli (italiano e originale) per tempo. */
export function accosta(it, orig) {
  return it.map((l) => {
    const sotto = orig.filter((o) => Math.min(o.end, l.end) - Math.max(o.start, l.start) > Math.min(o.end - o.start, l.end - l.start) * 0.4);
    return { ...l, original: sotto.map((o) => o.text).join(' ') || undefined };
  });
}
