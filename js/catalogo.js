// Doppiando — il catalogo: scene scelte e film interi della cineteca.
// Le scene già costruite stanno in packs/; le altre si preparano nel browser la prima volta, leggendo il pezzo da Wikimedia Commons.
import { builtinPacks, openBuiltin } from './pack.js';
import { loadProject, saveProject } from './store.js';
import { leggiSottotitoli } from './analisi.js';
import { conPreparazione } from './preparazione-ui.js';
import { salvaScena, PREP } from './preparatore.js';

const COMMONS = 'https://commons.wikimedia.org/w/api.php?origin=*&format=json&';
let dati = null;

/** { film: [...], scene: [...] } dove ogni scena sa se è già pronta (campo `pack`). */
export async function catalogo() {
  if (dati) return dati;
  const leggi = (u) => fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [f, s, packs] = await Promise.all([leggi('catalogo/film.json'), leggi('catalogo/scene.json'), builtinPacks()]);
  const film = f?.film || [], perId = new Map(film.map((x) => [x.id, x])), pronti = new Map(packs.map((p) => [p.id, p]));
  const scene = (s?.scene || []).filter((x) => perId.has(x.film) || pronti.has(x.id)).map((x) => {
    const fi = perId.get(x.film) || {}, pack = pronti.get(x.id);
    return {
      id: x.id, title: x.title, summary: x.summary, level: x.level, genere: x.genere || fi.genere, kind: fi.kind, film: fi.title, filmId: x.film, anno: fi.year,
      durata: pack?.duration ?? Math.round(x.out - x.in), battute: pack?.lines ?? x.lines.length, personaggi: pack?.characters ?? x.characters.map((c) => c.name),
      license: fi.license || pack?.license, poster: pack?.poster || immagine(fi, 500, (x.lines[0]?.start ?? x.in) + 0.6), pack: pack || null, dati: x,
    };
  });
  for (const p of packs) if (!scene.some((x) => x.id === p.id)) scene.push({ id: p.id, title: p.title, summary: p.summary, level: p.level, genere: p.genere || p.kind, kind: p.kind, film: p.film, durata: p.duration, battute: p.lines, personaggi: p.characters || [], license: p.license, poster: p.poster, pack: p, dati: null });
  dati = { film, scene: scene.filter((x) => x.pack || x.dati.lines.length), filmPerId: perId };
  return dati;
}

/** Un fotogramma del film a un certo secondo, già pronto su Commons. */
export function immagine(film, w = 500, t = film.posterAt || 60) {
  return film.thumb ? film.thumb.replace('{w}', w).replace('{t}', Math.max(0, Math.round(t))) : null;
}

export const idScena = (s) => (s.pack ? 'pack-' + s.id : 'cat-' + s.id);

/** Sottotitoli del film da Commons. lingua = 'it' | 'en'. */
export async function sottotitoli(film, lingua) {
  if (!film.sottotitoli?.includes(lingua)) return [];
  const r = await fetch(COMMONS + new URLSearchParams({ action: 'timedtext', trackformat: 'srt', title: 'File:' + film.commons, lang: lingua }));
  return r.ok ? leggiSottotitoli(await r.text()) : [];
}

/** Indirizzo leggibile del film: quello salvato, o quello che dice Commons se è cambiato. */
export async function indirizzo(film) {
  const u = film.video[0];
  try { const r = await fetch(u, { headers: { Range: 'bytes=0-1' }, cache: 'no-store' }); r.body?.cancel(); if (r.ok) return u; } catch { /* provo con l'API */ }
  const r = await fetch(COMMONS + new URLSearchParams({ action: 'query', redirects: 1, prop: 'videoinfo', viprop: 'url|derivatives', titles: 'File:' + film.commons })).then((x) => x.json()).catch(() => null);
  const v = Object.values(r?.query?.pages || {})[0]?.videoinfo?.[0];
  const d = (re) => v?.derivatives?.find((x) => re.test(x.transcodekey || ''))?.src;
  const nuovo = v && (d(/^480p\.vp9\.webm/) || d(/^360p.*webm/) || d(/^240p.*webm/) || v.url);
  if (!nuovo) throw new Error('Wikimedia Commons non risponde: controlla la connessione e riprova tra poco');
  return nuovo;
}

/** Apre una scena del catalogo: subito se è già pronta o già preparata, altrimenti la prepara. Restituisce il progetto, o null se si annulla. */
export async function apriScena(s, rifai = false) {
  const id = 'cat-' + s.id, gia = await loadProject(id), d = s.dati;
  if (!rifai && s.pack && !(gia && Object.keys(gia.takes || {}).length)) return openBuiltin(s.pack);
  const c = await catalogo(), film = c.filmPerId.get(s.filmId);
  const vecchia = gia && (gia.prep || 1) < PREP;
  if (gia && !vecchia) {
    // il copione del catalogo può essere stato corretto: aggiorno testi e note, non i tempi già sistemati sulla voce
    if (!gia.edited) { for (const l of gia.lines) { const n = d.lines[+l.id.slice(1) - 1]; if (n) Object.assign(l, { text: n.text, dir: n.dir || '', original: n.original }); } gia.title = s.title; gia.summary = s.summary; for (const x of gia.characters) x.name = d.characters.find((y) => y.id === x.id)?.name || x.name; await saveProject(gia); }
    return gia;
  }
  const src = await indirizzo(film);
  const r = await conPreparazione({
    titolo: s.title, immagine: s.poster, nota: vecchia ? 'Rifaccio questa scena: la versione di prima aveva audio e video fuori tempo. I tuoi take restano.' : 'Solo la prima volta: poi la scena resta nel tuo browser e si apre subito.',
    opzioni: {
      src, from: d.in, to: d.out, personaggi: d.characters,
      battute: d.lines.map((l, i) => ({ id: 'l' + String(i + 1).padStart(2, '0'), start: l.start - d.in, end: l.end - d.in, char: l.char || null, note: l.note || '', text: l.text, original: l.original, dir: l.dir || '' })),
    },
  });
  if (!r) return null;
  return salvaScena(r, { id, catalogo: s.id, title: s.title, summary: s.summary, level: s.level, zones: vecchia && gia.zonesEdited ? gia.zones : d.zones || [], originalLanguage: film.originalLanguage, credits: film.credits.replace(/\.$/, '') + '. Adattamento italiano di Doppiando.', license: film.license, licenseUrl: film.licenseUrl, source: film.source, ...(vecchia ? { takes: gia.takes, role: gia.role, mix: gia.mix, createdAt: gia.createdAt } : {}) });
}
