// Doppiando — scene e pack: caricamento, archivio locale, esportazione e importazione.
import { zipSync, unzipSync, strToU8, strFromU8 } from './vendor/fflate.js';
import { db, saveProject, loadProject, loadTake, saveTake, uid } from './store.js';
import { engine } from './audio.js';
import { envelope, mono, resample, wordTimes, encodeWav } from './dsp.js';

export const FORMAT = 'doppiando-pack';
export const CHAR_COLORS = ['#3E63A8', '#8A4FA8', '#A86A12', '#5B7A1E', '#9C3D6A', '#6B5B4E'];

/** Il catalogo delle scene incluse nel sito (packs/index.json). */
let catalogCache = null;
export async function builtinPacks() {
  if (catalogCache) return catalogCache;
  try {
    const list = await (await fetch('packs/index.json', { cache: 'no-cache' })).json();
    catalogCache = (await Promise.all(list.map(async (e) => {
      if (e.title && e.lines) return { ...e, media: { poster: e.poster ? e.poster.slice(e.path.length) : null } };
      try { const p = await (await fetch(e.path + 'pack.json')).json(); return { ...e, ...p, path: e.path, lines: p.lines.length, characters: p.characters.map((c) => c.name), level: p.levelKey || e.level }; } catch { return null; }
    }))).filter(Boolean);
    return catalogCache;
  } catch { return []; }
}

/** Controlla e normalizza un pack letto da file. Lancia un errore leggibile se non va. */
export function normalizePack(p) {
  if (!p || p.format !== FORMAT) throw new Error('Questo file non è un pack di Doppiando.');
  if (!Array.isArray(p.lines)) throw new Error('Il pack non contiene battute.');
  const chars = Array.isArray(p.characters) && p.characters.length ? p.characters : [{ id: 'voce-a', name: 'Voce A' }];
  chars.forEach((c, i) => { c.id ||= 'voce-' + i; c.name ||= 'Voce ' + (i + 1); c.color ||= CHAR_COLORS[i % CHAR_COLORS.length]; });
  const lines = p.lines
    .map((l, i) => ({ id: l.id || 'l' + String(i + 1).padStart(2, '0'), start: +l.start, end: +l.end, char: l.char || chars[0].id, note: l.note || '', text: String(l.text ?? ''), original: l.original || '', dir: l.dir || '', words: l.words }))
    .filter((l) => isFinite(l.start) && isFinite(l.end) && l.end > l.start)
    .sort((a, b) => a.start - b.start);
  const zones = (p.zones || []).filter((z) => z && isFinite(z.start) && isFinite(z.end) && z.end > z.start).map((z, i) => ({ id: z.id || 'z' + i, preset: z.preset, start: +z.start, end: +z.end, mix: z.mix ?? 0.8, fadeIn: z.fadeIn ?? 0.15, fadeOut: z.fadeOut ?? 0.3 }));
  return { ...p, characters: chars, lines, zones, duration: +p.duration || Math.max(...lines.map((l) => l.end), 1) + 2 };
}

function freshProject(pack, extra) {
  return {
    id: extra.id || uid('s-'),
    title: pack.title || 'Scena senza titolo',
    summary: pack.summary || '', level: pack.level || '', language: pack.language || 'it', originalLanguage: pack.originalLanguage || '',
    credits: pack.credits || '', license: pack.license || '', licenseUrl: pack.licenseUrl || '', source: pack.source || '',
    duration: pack.duration, videoOffset: +pack.videoOffset || 0,
    characters: pack.characters, lines: pack.lines, zones: pack.zones || [],
    mix: { bed: 1, orig: 1, voice: 1, ...(pack.mix || {}) },
    role: null, takes: {}, createdAt: Date.now(), updatedAt: Date.now(),
    ...(pack.remoto ? { remoto: pack.remoto } : {}),
    ...extra,
  };
}

/** Apre (o crea) la scena collegata a un pack incluso nel sito. */
export async function openBuiltin(entry) {
  const pack = { ...(await (await fetch(entry.path + 'pack.json')).json()), path: entry.path };
  const id = 'pack-' + pack.id;
  const norm = normalizePack(pack);
  let p = await loadProject(id);
  if (!p) p = freshProject(norm, { id, builtin: pack.path, media: norm.media });
  else if (!p.edited) Object.assign(p, { title: norm.title, summary: norm.summary, credits: norm.credits, license: norm.license, licenseUrl: norm.licenseUrl, characters: norm.characters, lines: norm.lines, zones: p.zonesEdited ? p.zones : norm.zones, duration: norm.duration, media: norm.media, builtin: pack.path });
  await saveProject(p);
  return p;
}

/* ---------------- media di una scena ---------------- */
const mediaCache = new Map();

async function mediaBlob(project, kind) {
  if (project.builtin) {
    const name = project.media?.[kind];
    return name ? project.builtin + name : null; // url
  }
  if (kind === 'video' && project.remoto) return project.remoto; // video che resta in rete (cineteca, senza ritaglio)
  const key = project.mediaKeys?.[kind];
  return key ? db.get('media', key) : null;
}

/** Carica video e tracce audio decodificate di una scena (in memoria finché serve). */
export async function loadMedia(project, onStep) {
  const hit = mediaCache.get(project.id);
  if (hit && hit.stamp === project.mediaStamp) return hit;
  await engine.prepara().catch(() => {}); // non serve che suoni: basta per decodificare
  const out = { stamp: project.mediaStamp, remoto: !!project.remoto, video: null, poster: null, bed: null, voice: null, mix: null };
  const asUrl = (x) => (x == null ? null : typeof x === 'string' ? x : URL.createObjectURL(x));
  out.video = asUrl(await mediaBlob(project, 'video'));
  out.poster = asUrl(await mediaBlob(project, 'poster'));
  for (const kind of ['bed', 'voice', 'mix']) {
    const src = await mediaBlob(project, kind);
    if (!src) continue;
    onStep?.(kind);
    const data = typeof src === 'string' ? await (await fetch(src)).arrayBuffer() : await src.arrayBuffer();
    out[kind] = await engine.decode(data);
  }
  if (!out.bed && !out.mix && out.video && !project.builtin && !project.remoto) {
    // scena senza tracce separate: uso l'audio del video
    try { const v = await mediaBlob(project, 'video'); out.mix = await engine.decode(v); } catch { /* video senza audio */ }
  }
  const ref = out.voice || out.mix;
  if (ref) {
    const m = mono(ref);
    out.voiceEnv = envelope(m, ref.sampleRate);
    out.voice16 = resample(m, ref.sampleRate, 16000);
  }
  for (const k of mediaCache.keys()) if (k !== project.id) mediaCache.delete(k);
  mediaCache.set(project.id, out);
  return out;
}
export const forgetMedia = (id) => mediaCache.delete(id);

/** Tempi delle parole per il gobbo, ricalcolati quando cambia il testo. */
export function lineWords(line, media) {
  const key = line.text + '|' + line.start + '|' + line.end;
  if (line._wk === key && line._w) return line._w;
  const w = wordTimes(line.text, line.start, line.end, media?.voiceEnv);
  Object.defineProperty(line, '_w', { value: w, writable: true, enumerable: false, configurable: true });
  Object.defineProperty(line, '_wk', { value: key, writable: true, enumerable: false, configurable: true });
  return w;
}

/* ---------------- la scena «viva» per il motore audio ---------------- */
const takeCache = new Map();
export async function takeBuffer(id) {
  if (takeCache.has(id)) return takeCache.get(id);
  const t = await loadTake(id);
  if (!t) return null;
  const v = { ...t, buffer: engine.buffer(t.data, t.sr) };
  takeCache.set(id, v);
  return v;
}
export function cacheTake(id, data, sr) { takeCache.set(id, { data, sr, buffer: engine.buffer(data, sr) }); }

export function activeTake(project, lineId) {
  const t = project.takes?.[lineId];
  return t?.list?.find((x) => x.id === t.active) || null;
}

export async function liveScene(project, media) {
  const takes = new Map();
  for (const l of project.lines) {
    const tk = activeTake(project, l.id);
    if (!tk) continue;
    const b = await takeBuffer(tk.id);
    if (b) takes.set(l.id, { buffer: b.buffer, offset: tk.offset + (tk.nudge || 0), gain: tk.gain ?? 1 });
  }
  return { media: { bed: media.bed, voice: media.voice, mix: media.bed ? null : media.mix }, takes, lines: project.lines, zones: project.zones, mix: project.mix, duration: project.duration };
}

/* ---------------- pack su file ---------------- */
export function packJson(project, files = {}) {
  return {
    format: FORMAT, version: 1, id: project.id, title: project.title, summary: project.summary, level: project.level,
    language: project.language, originalLanguage: project.originalLanguage, duration: project.duration, videoOffset: project.videoOffset || 0,
    media: files, remoto: project.remoto || undefined, credits: project.credits, license: project.license, licenseUrl: project.licenseUrl, source: project.source,
    characters: project.characters.map(({ id, name, color }) => ({ id, name, color })),
    lines: project.lines.map(({ id, start, end, char, note, text, original, dir }) => ({ id, start: +start.toFixed(3), end: +end.toFixed(3), char, note: note || undefined, text, original: original || undefined, dir: dir || undefined })),
    zones: project.zones.map(({ id, start, end, preset, mix, fadeIn, fadeOut }) => ({ id, start, end, preset, mix, fadeIn, fadeOut })),
    mix: project.mix,
  };
}

const extOf = (blobOrUrl, kind) => {
  const t = blobOrUrl?.type || '', n = typeof blobOrUrl === 'string' ? blobOrUrl : blobOrUrl?.name || '';
  const m = n.match(/\.([a-z0-9]{2,5})(\?|$)/i);
  if (m) return m[1].toLowerCase();
  if (t.includes('mp4')) return 'mp4';
  if (t.includes('webm')) return 'webm';
  if (t.includes('wav')) return 'wav';
  if (t.includes('flac')) return 'flac';
  if (t.includes('jpeg')) return 'jpg';
  return kind === 'video' ? 'mp4' : 'wav';
};

async function packFiles(project, withMedia) {
  const files = {}, media = {};
  if (withMedia) {
    for (const kind of ['video', 'bed', 'voice', 'mix', 'poster']) {
      const src = await mediaBlob(project, kind);
      if (!src || (kind === 'video' && project.remoto)) continue;
      const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
      const name = { video: 'video', bed: 'colonna', voice: 'voce-originale', mix: 'audio-originale', poster: 'poster' }[kind] + '.' + extOf(typeof src === 'string' ? src : blob, kind);
      files[name] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
      media[kind] = name;
    }
  }
  files['pack.json'] = strToU8(JSON.stringify(packJson(project, media), null, 2));
  return files;
}

/** Esporta un pack .zip. `withMedia` false = solo copione e tempi (si può condividere senza video). */
export async function exportPack(project, { withMedia = true } = {}) {
  return new Blob([zipSync(await packFiles(project, withMedia), { level: 6 })], { type: 'application/zip' });
}

/* ---------------- doppiare in coppia ---------------- */
/** File da mandare a un'altra persona: le tue battute incise per un personaggio (o tutte). */
export async function exportDuet(project, role) {
  const builtinId = project.builtin ? project.id.replace(/^pack-/, '') : null;
  const files = builtinId ? {} : await packFiles(project, true);
  const takes = [];
  for (const l of project.lines) {
    if (role && l.char !== role) continue;
    const tk = activeTake(project, l.id);
    if (!tk) continue;
    const t = await takeBuffer(tk.id);
    if (!t) continue;
    const name = `take-${l.id}.wav`;
    files[name] = [new Uint8Array(encodeWav([t.data], t.sr)), { level: 0 }];
    takes.push({ line: l.id, file: name, offset: tk.offset, nudge: tk.nudge || 0, intention: tk.intention });
  }
  if (!takes.length) throw new Error('non hai ancora inciso battute per questo personaggio');
  files['duetto.json'] = strToU8(JSON.stringify({ format: 'doppiando-duetto', version: 1, builtin: builtinId, title: project.title, role, takes }, null, 2));
  return new Blob([zipSync(files, { level: 6 })], { type: 'application/zip' });
}

async function importDuet(entries, duet) {
  let project;
  if (duet.builtin) {
    const entry = (await builtinPacks()).find((e) => e.id === duet.builtin);
    if (!entry) throw new Error('questa scena non c’è nel catalogo di questo sito');
    project = await openBuiltin(entry);
  } else {
    if (!entries['pack.json']) throw new Error('nel file manca la scena');
    project = await importPackEntries(entries);
  }
  await engine.ready();
  for (const t of duet.takes) {
    const data = entries[t.file];
    if (!data || !project.lines.some((l) => l.id === t.line)) continue;
    const buf = await engine.decode(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    const id = uid('t-'), pcm = buf.getChannelData(0).slice();
    await saveTake(id, pcm, buf.sampleRate);
    cacheTake(id, pcm, buf.sampleRate);
    const slot = (project.takes[t.line] ||= { active: null, list: [] });
    slot.list.push({ id, at: Date.now(), offset: t.offset, sr: buf.sampleRate, len: pcm.length, nudge: t.nudge || 0, from: 'coppia', intention: t.intention });
    while (slot.list.length > 3) { const old = slot.list.shift(); await db.del('takes', old.id); }
    slot.active = id;
  }
  // tocca all'altra persona: il ruolo diventa il personaggio che manca
  const other = project.characters.find((c) => c.id !== duet.role && project.lines.some((l) => l.char === c.id && !project.takes[l.id]?.active));
  project.role = other ? other.id : null;
  await saveProject(project);
  return project;
}

const MIME = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', wav: 'audio/wav', flac: 'audio/flac', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', opus: 'audio/ogg', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** Legge un pack (.zip oppure .json) o un file di coppia e crea la scena nell'archivio locale. */
export async function importPack(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let entries = unzipSync(bytes);
    if (entries['duetto.json']) {
      const p = await importDuet(entries, JSON.parse(strFromU8(entries['duetto.json'])));
      p._duetto = true;
      return p;
    }
    const name = Object.keys(entries).find((n) => n.endsWith('pack.json'));
    if (!name) throw new Error('Nello zip manca pack.json.');
    const dir = name.slice(0, -'pack.json'.length);
    entries = Object.fromEntries(Object.entries(entries).filter(([n]) => n.startsWith(dir)).map(([n, v]) => [n.slice(dir.length), v]));
    return importPackEntries(entries);
  }
  let json;
  try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('File non riconosciuto: serve un pack .zip o .json.'); }
  return importPackEntries({ 'pack.json': strToU8(JSON.stringify(json)) });
}

async function importPackEntries(entries) {
  const json = JSON.parse(strFromU8(entries['pack.json']));
  const pack = normalizePack(json);
  const id = uid('s-');
  const mediaKeys = {};
  for (const [kind, name] of Object.entries(pack.media || {})) {
    const data = entries[name];
    if (!data) continue;
    const ext = name.split('.').pop().toLowerCase();
    const key = id + ':' + kind;
    await db.put('media', key, new Blob([data], { type: MIME[ext] || 'application/octet-stream' }));
    mediaKeys[kind] = key;
  }
  const project = freshProject(pack, { id, mediaKeys, mediaStamp: Date.now(), imported: true });
  delete project.media;
  await saveProject(project);
  return project;
}

/** Collega un video a una scena che ne è senza (pack senza video). */
export async function attachMedia(project, kind, blob) {
  const key = project.id + ':' + kind;
  await db.put('media', key, blob);
  project.mediaKeys = { ...(project.mediaKeys || {}), [kind]: key };
  project.mediaStamp = Date.now();
  forgetMedia(project.id);
  await saveProject(project);
}

export async function duplicateBuiltin(project) {
  // per modificare il copione di una scena inclusa senza perdere l'originale
  const copy = JSON.parse(JSON.stringify(project));
  copy.id = uid('s-');
  copy.title = project.title + ' (copia)';
  copy.takes = {};
  copy.edited = true;
  await saveProject(copy);
  return copy;
}

export { loadProject };
