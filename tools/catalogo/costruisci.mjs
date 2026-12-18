#!/usr/bin/env node
// Doppiando — costruisce le scene del catalogo a partire da catalogo/film.json e catalogo/scene.json.
// Uso:   node tools/catalogo/costruisci.mjs [id-scena …] [--forza] [--sorgente film=percorso[:spostamento]]
// Serve ffmpeg nel PATH. Gira su GitHub Actions (vedi .github/workflows/catalogo.yml) o su un Mac.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync, statSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ort from 'onnxruntime-node';
import { separate, HQ3 } from '../../js/mdx.js';
import { envelope, activity, speechThreshold, voicePrint, clusterVoices, guessVoiceCount, resample, HOP } from '../../js/dsp.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SR = 44100;
const COLORS = ['#3E63A8', '#8A4FA8', '#A86A12', '#5B7A1E', '#9C3D6A', '#6B5B4E'];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/* ---------------- argomenti ---------------- */
const args = process.argv.slice(2);
const forza = args.includes('--forza');
const sorgenti = {};
// per le prove: --sorgente film=file[:spostamento]  --colonna film=file[:spostamento]  (tempo nel file = tempo del film + spostamento)
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--sorgente' && args[i] !== '--colonna') continue;
  const [id, rest] = args[i + 1].split('='), [p, off] = rest.split(/:(?=-?[\d.]+$)/);
  sorgenti[id] ||= {};
  if (args[i] === '--sorgente') Object.assign(sorgenti[id], { path: p, offset: +(off || 0) });
  else Object.assign(sorgenti[id], { colonna: p, colonnaOffset: +(off || 0) });
}
const solo = args.filter((a, i) => !a.startsWith('--') && !['--sorgente', '--colonna'].includes(args[i - 1]));
const CACHE = resolve(process.env.DOPPIANDO_CACHE || join(ROOT, '.cache/catalogo'));
mkdirSync(CACHE, { recursive: true });

/* ---------------- strumenti ---------------- */
function run(cmd, argv, { capture = false } = {}) {
  return new Promise((ok, ko) => {
    const p = spawn(cmd, argv, { stdio: ['ignore', capture ? 'pipe' : 'ignore', 'pipe'] });
    const out = [], err = [];
    p.stdout?.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.on('error', ko);
    p.on('close', (code) => (code === 0 ? ok(Buffer.concat(out)) : ko(new Error(`${cmd} ha finito con codice ${code}: ${Buffer.concat(err).toString().slice(-600)}`))));
  });
}

async function scarica(urls, nome) {
  const dest = join(CACHE, nome);
  if (existsSync(dest) && statSync(dest).size > 1e5) return dest;
  for (const url of urls) {
    try {
      log('scarico', url);
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const tmp = dest + '.part', f = createWriteStream(tmp);
      const total = +res.headers.get('content-length') || 0;
      let got = 0, last = 0;
      for await (const chunk of res.body) {
        f.write(chunk); got += chunk.length;
        if (total && got - last > total / 10) { last = got; log(`  ${Math.round((got / total) * 100)}%`); }
      }
      await new Promise((r) => f.end(r));
      if (got < 1e5) throw new Error('file troppo piccolo');
      if (url.endsWith('.zip')) {
        await run('unzip', ['-o', '-j', tmp, '-d', CACHE + '/unz-' + nome]);
        const inner = (await run('sh', ['-c', `ls -S "${CACHE}/unz-${nome}" | head -1`], { capture: true })).toString().trim();
        renameSync(join(CACHE, 'unz-' + nome, inner), dest);
        rmSync(tmp);
      } else renameSync(tmp, dest);
      return dest;
    } catch (e) { log('  non riuscito:', e.message); }
  }
  throw new Error('nessun indirizzo funziona per ' + nome);
}

/** Audio stereo a 44,1 kHz di un pezzo di file, come due Float32Array. */
async function pcm(file, from, dur) {
  const buf = await run('ffmpeg', ['-v', 'error', '-ss', String(Math.max(0, from)), '-t', String(dur), '-i', file, '-vn', '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { capture: true });
  const all = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
  const n = Math.round(dur * SR), L = new Float32Array(n), R = new Float32Array(n);
  const pad = from < 0 ? Math.round(-from * SR) : 0;
  for (let i = 0; i + 1 < all.length && i / 2 + pad < n; i += 2) { L[i / 2 + pad] = all[i]; R[i / 2 + pad] = all[i + 1]; }
  return [L, R];
}

function wav(path, chans) {
  const n = chans[0].length, nc = chans.length, b = Buffer.alloc(44 + n * nc * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * nc * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(nc, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * nc * 2, 28); b.writeUInt16LE(nc * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * nc * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); b.writeInt16LE(Math.round(v < 0 ? v * 32768 : v * 32767), o); o += 2; }
  writeFileSync(path, b);
}

const rms = (x) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / (x.length || 1)); };
const mono = (L, R) => { const m = new Float32Array(L.length); for (let i = 0; i < L.length; i++) m[i] = (L[i] + R[i]) / 2; return m; };

/** Ritardo (in frame da 10 ms) che fa combaciare b con a, e quanto bene combaciano. */
function allinea(a, b, max = 200) {
  const n = Math.min(a.length, b.length);
  const norm = (x) => { let m = 0; for (let i = 0; i < n; i++) m += x[i]; m /= n; return Array.from(x.subarray(0, n), (v) => v - m); };
  const A = norm(a), B = norm(b);
  let best = 0, bc = -Infinity;
  for (let lag = -max; lag <= max; lag++) {
    let c = 0, ea = 0, eb = 0;
    for (let i = Math.max(0, -lag); i < Math.min(n, n - lag); i++) { c += A[i] * B[i + lag]; ea += A[i] * A[i]; eb += B[i + lag] * B[i + lag]; }
    const r = c / Math.sqrt(ea * eb || 1);
    if (r > bc) { bc = r; best = lag; }
  }
  return { lag: best, corr: bc };
}

/* ---------------- modello di separazione ---------------- */
let sessione = null;
async function separa(L, R) {
  if (!sessione) {
    const model = join(ROOT, 'models/UVR-MDX-NET-Inst_HQ_3.onnx');
    const path = existsSync(model) ? model : await scarica(['https://huggingface.co/Acapellas/uvr5-models/resolve/main/UVR-MDX-NET-Inst_HQ_3.onnx'], 'hq3.onnx');
    sessione = await ort.InferenceSession.create(path, { graphOptimizationLevel: 'all' });
  }
  const t0 = Date.now();
  const inp = sessione.inputNames[0], out = sessione.outputNames[0];
  return separate(L, R, async (spec) => (await sessione.run({ [inp]: new ort.Tensor('float32', spec, [1, 4, HQ3.dimF, HQ3.dimT]) }))[out].data, {
    onProgress: (p, i, n) => { if (i === n || i % 4 === 0) log(`  separazione ${i}/${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); },
  });
}

/* ---------------- battute ---------------- */
function rimettiATempo(lines, env, dur) {
  const th = speechThreshold(env);
  // per i bordi uso una soglia più bassa: gli attacchi e le code morbide fanno parte della battuta
  const segs = activity(env, { threshold: th * 0.5, minGap: 0.25, minLen: 0.08 });
  const voiced = new Uint8Array(env.length);
  for (let i = 0; i < env.length; i++) voiced[i] = env[i] > th ? 1 : 0;
  // spostamento globale: i sottotitoli possono essere sfasati rispetto a questa copia del film
  const score = (shift) => { let s = 0; for (const l of lines) for (let t = l.start + shift; t < l.end + shift; t += HOP) { const i = Math.round(t / HOP); if (i >= 0 && i < voiced.length) s += voiced[i]; } return s; };
  const s0 = score(0);
  let best = 0, bs = s0;
  for (let sh = -1.5; sh <= 1.5001; sh += 0.05) { const s = score(sh); if (s > bs) { bs = s; best = sh; } }
  if (bs < s0 * 1.08) best = 0;
  if (best) log(`  sottotitoli spostati di ${best.toFixed(2)} s`);
  const out = lines.map((l) => {
    const a = l.start + best, b = l.end + best;
    const ov = segs.filter((s) => s.end > a - 0.3 && s.start < b + 0.4);
    if (!ov.length) return { ...l, start: a, end: b, _vuota: true };
    const s = Math.max(a - 0.45, ov[0].start), e = Math.min(b + 0.7, ov.at(-1).end);
    return e - s > 0.12 ? { ...l, start: s, end: e } : { ...l, start: a, end: b };
  });
  out.sort((x, y) => x.start - y.start);
  for (let i = 1; i < out.length; i++) if (out[i].start < out[i - 1].end) out[i - 1].end = Math.max(out[i - 1].start + 0.1, out[i].start - 0.02);
  return out.map((l) => ({ ...l, start: +Math.max(0, l.start).toFixed(2), end: +Math.min(dur, l.end).toFixed(2) }));
}

function personaggi(scena, lines, voice16) {
  const chars = (scena.characters || []).map((c, i) => ({ ...c, color: c.color || COLORS[i % COLORS.length] }));
  if (!lines.some((l) => !l.char)) return { chars, lines };
  const prints = lines.map((l) => voicePrint(voice16, 16000, l.start, l.end));
  const k = Math.max(chars.length, guessVoiceCount(prints), 1);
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
    const f0 = prints.filter((_, i) => lab[i] === g).map((p) => p.f0).filter(Boolean).sort((a, b) => a - b);
    const med = f0[f0.length >> 1] || 0;
    const id = 'voce-' + String.fromCharCode(97 + n);
    chars.push({ id, name: (med && med < 165 ? 'Voce maschile ' : med ? 'Voce femminile ' : 'Voce ') + String.fromCharCode(65 + n), color: COLORS[chars.length % COLORS.length], auto: true });
    mappa.set(g, id);
    n++;
  }
  return { chars, lines: lines.map((l, i) => ({ ...l, char: l.char || mappa.get(lab[i]) })) };
}

/* ---------------- una scena ---------------- */
async function costruisci(scena, film) {
  const dir = join(ROOT, 'packs', scena.id);
  if (existsSync(join(dir, 'pack.json')) && !forza) { log(`${scena.id}: c'è già (usa --forza per rifarla)`); return JSON.parse(readFileSync(join(dir, 'pack.json'), 'utf8')); }
  log(`== ${scena.id}: ${scena.title}`);
  mkdirSync(dir, { recursive: true });
  const loc = sorgenti[film.id];
  const fileFilm = loc ? loc.path : await scarica(film.video, film.id + '.video');
  const off = loc ? loc.offset : 0; // tempo nel file = tempo del film + off
  const dur = +(scena.out - scena.in).toFixed(3);
  // battute dal manifesto (o dal pack già esistente, per le scene preparate a mano)
  let src = scena.lines;
  if (!src.length && existsSync(join(dir, 'pack.json'))) src = JSON.parse(readFileSync(join(dir, 'pack.json'), 'utf8')).lines.map((l) => ({ ...l, start: l.start + scena.in, end: l.end + scena.in }));
  let lines = src.map((l, i) => ({ id: l.id || 'l' + String(i + 1).padStart(2, '0'), start: l.start - scena.in, end: l.end - scena.in, char: l.char || null, note: l.note || '', text: l.text, original: l.original, dir: l.dir }));
  // audio e separazione
  log('  estraggo l’audio');
  const [L, R] = await pcm(fileFilm, scena.in + off, dur);
  log('  separo voce e colonna');
  const [bL, bR] = await separa(L, R);
  const vL = new Float32Array(L.length), vR = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) { vL[i] = L[i] - bL[i]; vR[i] = R[i] - bR[i]; }
  const voce = mono(vL, vR);
  let colL = bL, colR = bR, colonna = 'separata con il modello UVR-MDX-NET Inst HQ 3';
  // colonna ufficiale senza voci, se c'è e combacia
  if (film.colonna?.length && !loc?.noColonna) {
    try {
      const fileCol = loc?.colonna || (await scarica(film.colonna, film.id + '.colonna'));
      const [oL, oR] = await pcm(fileCol, scena.in + (loc?.colonnaOffset ?? 0), dur);
      const { lag, corr } = allinea(envelope(mono(bL, bR), SR), envelope(mono(oL, oR), SR));
      log(`  colonna ufficiale: ritardo ${(lag * HOP).toFixed(2)} s, somiglianza ${corr.toFixed(2)}`);
      if (corr > 0.55) {
        const [aL, aR] = lag ? await pcm(fileCol, scena.in + (loc?.colonnaOffset ?? 0) + lag * HOP, dur) : [oL, oR];
        const g = Math.max(0.5, Math.min(2, rms(mono(bL, bR)) / (rms(mono(aL, aR)) || 1)));
        for (let i = 0; i < aL.length; i++) { aL[i] *= g; aR[i] *= g; }
        colL = aL; colR = aR; colonna = 'colonna ufficiale senza voci della Blender Foundation';
      } else log('  la colonna ufficiale non combacia con questa copia del film: uso quella separata');
    } catch (e) { log('  colonna ufficiale non disponibile:', e.message); }
  }
  // battute a tempo e personaggi
  const env = envelope(voce, SR);
  lines = rimettiATempo(lines, env, dur);
  const vuote = lines.filter((l) => l._vuota).length;
  if (vuote) log(`  attenzione: ${vuote} battute senza voce sotto, da controllare`);
  const voice16 = resample(voce, SR, 16000);
  const p = personaggi(scena, lines, voice16);
  // file
  log('  scrivo video, immagine e tracce');
  await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(scena.in + off), '-t', String(dur), '-i', fileFilm, '-an', '-sn', '-vf', "scale='min(1280,iw)':-2", '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-g', '48', '-movflags', '+faststart', join(dir, 'video.mp4')]);
  const posterAt = (p.lines[0]?.start ?? dur / 3) + 0.3;
  await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(posterAt), '-i', join(dir, 'video.mp4'), '-frames:v', '1', '-vf', "scale='min(720,iw)':-2", '-q:v', '4', join(dir, 'poster.jpg')]);
  wav(join(CACHE, 'bed.wav'), [colL, colR]);
  wav(join(CACHE, 'voce.wav'), [voce]);
  await run('ffmpeg', ['-v', 'error', '-y', '-i', join(CACHE, 'bed.wav'), '-c:a', 'flac', '-compression_level', '8', join(dir, 'colonna.flac')]);
  await run('ffmpeg', ['-v', 'error', '-y', '-i', join(CACHE, 'voce.wav'), '-c:a', 'flac', '-compression_level', '8', join(dir, 'voce-originale.flac')]);
  const pack = {
    format: 'doppiando-pack', version: 1, id: scena.id, title: scena.title, summary: scena.summary, language: 'it', originalLanguage: film.originalLanguage,
    level: { base: 'Per cominciare', intermedio: 'Intermedio', avanzato: 'Avanzato' }[scena.level] || scena.level, levelKey: scena.level,
    film: film.title, kind: film.kind, duration: dur,
    media: { video: 'video.mp4', bed: 'colonna.flac', voice: 'voce-originale.flac', poster: 'poster.jpg' },
    credits: film.credits + '. Adattamento italiano a cura di Doppiando.', license: film.license, licenseUrl: film.licenseUrl, source: film.source, licenseNote: film.licenseNote,
    characters: p.chars.map(({ id, name, color }) => ({ id, name, color })),
    lines: p.lines.map(({ id, start, end, char, note, text, original, dir: d }) => ({ id, start, end, char, note: note || undefined, text, original, dir: d || undefined })),
    zones: scena.zones || [],
    _costruzione: { colonna, data: new Date().toISOString().slice(0, 10), personaggiAutomatici: p.chars.filter((c) => c.auto).map((c) => c.name) },
  };
  writeFileSync(join(dir, 'pack.json'), JSON.stringify(pack, null, 2) + '\n');
  writeFileSync(join(dir, 'LICENZA.txt'), `${film.credits}\nLicenza ${film.license}: ${film.licenseUrl}\n${film.licenseNote ? film.licenseNote + '\n' : ''}\nEstratto di ${dur} secondi, ricodificato. Voce originale ${colonna === 'colonna ufficiale senza voci della Blender Foundation' ? 'separata con il modello UVR-MDX-NET Inst HQ 3' : 'e colonna separate con il modello UVR-MDX-NET Inst HQ 3'}; colonna: ${colonna}.\nAdattamento italiano delle battute di Doppiando, CC BY-SA 4.0.\n`);
  log(`  fatta: ${p.lines.length} battute, ${p.chars.length} personaggi`);
  return pack;
}

/* ---------------- tutto ---------------- */
const films = Object.fromEntries(JSON.parse(readFileSync(join(ROOT, 'catalogo/film.json'), 'utf8')).film.map((f) => [f.id, f]));
const scene = JSON.parse(readFileSync(join(ROOT, 'catalogo/scene.json'), 'utf8')).scene.filter((s) => !solo.length || solo.includes(s.id) || solo.includes(s.film));
const indexPath = join(ROOT, 'packs/index.json');
const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : [];
let errori = 0;
for (const s of scene) {
  try {
    if (s.preparata && !forza && existsSync(join(ROOT, 'packs', s.id, 'pack.json'))) { log(`${s.id}: preparata a mano, la lascio com'è`); continue; }
    const pack = await costruisci(s, films[s.film]);
    const entry = { id: s.id, path: `packs/${s.id}/`, title: pack.title, film: films[s.film].title, kind: films[s.film].kind, level: s.level, duration: pack.duration, lines: pack.lines.length, characters: pack.characters.map((c) => c.name), license: pack.license, poster: `packs/${s.id}/poster.jpg`, summary: pack.summary };
    const i = index.findIndex((e) => e.id === s.id);
    if (i >= 0) index[i] = entry; else index.push(entry);
    writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n');
  } catch (e) {
    errori++;
    log(`!! ${s.id} non riuscita: ${e.message}`);
  }
}
log(errori ? `Finito con ${errori} errori.` : 'Finito.');
process.exit(errori ? 1 : 0);
