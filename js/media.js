// Doppiando — legge film di qualunque durata (file sul computer o indirizzo web) a pezzi, senza caricarli interi in memoria.
// Si appoggia a Mediabunny (MPL 2.0) e ai codec del browser (WebCodecs).
const SR = 44100;
let MB = null, ac3 = false;
export async function lib() { return (MB ||= await import('./vendor/mediabunny.min.mjs')); }

const LINGUE = { ita: 'Italiano', it: 'Italiano', eng: 'Inglese', en: 'Inglese', fra: 'Francese', fre: 'Francese', fr: 'Francese', spa: 'Spagnolo', es: 'Spagnolo', deu: 'Tedesco', ger: 'Tedesco', de: 'Tedesco', jpn: 'Giapponese', ja: 'Giapponese', por: 'Portoghese', pt: 'Portoghese', rus: 'Russo', kor: 'Coreano', zho: 'Cinese', chi: 'Cinese' };

/**
 * Apre un film. `src` = File, Blob o indirizzo. Legge solo l'indice: durata, tracce, codec.
 * Lancia un errore leggibile se il browser non sa aprire il file.
 */
export async function apriFilm(src) {
  const mb = await lib();
  const source = typeof src === 'string'
    ? new mb.UrlSource(src, { getRetryDelay: (n) => (n < 3 ? 0.6 * (n + 1) : null) })
    : new mb.BlobSource(src);
  const input = new mb.Input({ source, formats: mb.ALL_FORMATS });
  let video = null, audio = [];
  try {
    video = await input.getPrimaryVideoTrack();
    audio = await input.getAudioTracks();
  } catch (e) {
    input.dispose?.();
    throw new Error('non riconosco questo formato. Vanno bene mp4, mov, mkv e webm; gli altri si convertono in mp4 con HandBrake, che è gratuito.');
  }
  // l'audio dei film in mkv è spesso Dolby (AC-3): i browser non lo leggono, serve il decodificatore a parte
  if (!ac3 && audio.some((t) => /^e?ac-?3$/i.test(t.codec || ''))) {
    try { const m = await import('./vendor/mediabunny-ac3.min.mjs'); m.registerAc3Decoder(); ac3 = true; } catch (e) { console.warn('AC-3 non disponibile', e); }
  }
  const tracce = [];
  for (const t of audio) {
    let ok = false;
    try { ok = await t.canDecode(); } catch { /* codec sconosciuto */ }
    const lang = t.languageCode && t.languageCode !== 'und' ? t.languageCode : '';
    tracce.push({ track: t, lingua: lang, nome: [LINGUE[lang] || (lang ? lang.toUpperCase() : `Traccia ${tracce.length + 1}`), t.name || '', t.numberOfChannels > 2 ? 'surround' : ''].filter(Boolean).join(', '), codec: t.codec || 'sconosciuto', leggibile: ok });
  }
  let videoOk = false;
  try { videoOk = !!video && (await video.canDecode()); } catch { /* */ }
  return {
    input, video, videoOk, tracce, src,
    durata: await input.computeDuration(),
    w: video?.displayWidth || 0, h: video?.displayHeight || 0, codecVideo: video?.codec || '',
    chiudi() { try { input.dispose(); } catch { /* */ } },
  };
}

/** La traccia audio da usare: italiana se c'è, altrimenti la prima che si riesce a leggere. */
export function tracciaMigliore(tracce) {
  const buone = tracce.filter((t) => t.leggibile);
  return buone.find((t) => /^(ita|it)$/.test(t.lingua)) || buone[0] || null;
}

/** Riporta i canali di un film a due (nel surround i dialoghi stanno al centro). */
function stereo(b) {
  const n = b.numberOfChannels, len = b.length, L = new Float32Array(len), R = new Float32Array(len);
  const c = (i) => b.getChannelData(i);
  if (n === 1) { L.set(c(0)); R.set(c(0)); return [L, R]; }
  L.set(c(0)); R.set(c(1));
  if (n >= 5) {
    const C = c(2), sl = c(n >= 6 ? 4 : 3), sr = c(n >= 6 ? 5 : 4);
    for (let i = 0; i < len; i++) { L[i] = (L[i] + 0.71 * C[i] + 0.5 * sl[i]) / 1.6; R[i] = (R[i] + 0.71 * C[i] + 0.5 * sr[i]) / 1.6; }
  } else if (n === 3) { const C = c(2); for (let i = 0; i < len; i++) { L[i] = (L[i] + 0.71 * C[i]) / 1.4; R[i] = (R[i] + 0.71 * C[i]) / 1.4; } }
  return [L, R];
}

async function ricampiona(chs, sr) {
  if (sr === SR) return chs;
  const n = Math.ceil((chs[0].length * SR) / sr), ctx = new OfflineAudioContext(2, n, SR);
  const b = new AudioBuffer({ length: chs[0].length, numberOfChannels: 2, sampleRate: sr });
  chs.forEach((c, i) => b.copyToChannel(c, i));
  const s = ctx.createBufferSource();
  s.buffer = b; s.connect(ctx.destination); s.start();
  const r = await ctx.startRendering();
  return [r.getChannelData(0), r.getChannelData(1)];
}

/** Audio stereo a 44,1 kHz del pezzo [from, to]. */
export async function audioPezzo(film, traccia, from, to, onP) {
  const mb = await lib();
  if (traccia?.leggibile) {
    const sink = new mb.AudioBufferSink(traccia.track);
    let sr = 0, L = null, R = null, n = 0, scritto = 0;
    for await (const w of sink.buffers(from, to)) {
      const b = w.buffer;
      if (!sr) { sr = b.sampleRate; n = Math.ceil((to - from) * sr); L = new Float32Array(n); R = new Float32Array(n); }
      const [l, r] = stereo(b);
      let at = Math.round((w.timestamp - from) * sr), skip = 0;
      if (at < 0) { skip = -at; at = 0; }
      const k = Math.min(l.length - skip, n - at);
      if (k > 0) { L.set(l.subarray(skip, skip + k), at); R.set(r.subarray(skip, skip + k), at); scritto += k; }
      onP?.(Math.min(1, (w.timestamp - from) / (to - from)));
    }
    if (!scritto) throw new Error('in questo pezzo non c’è audio');
    return ricampiona([L, R], sr);
  }
  // browser senza AudioDecoder (Safari fino alla 18): si decodifica il file intero, se non è enorme
  if (film.src instanceof Blob && film.src.size < 700e6 && !('AudioDecoder' in window)) {
    const full = await new OfflineAudioContext(2, 1, SR).decodeAudioData(await film.src.arrayBuffer());
    const a = Math.floor(from * SR), b = Math.min(full.length, Math.floor(to * SR));
    if (b <= a) throw new Error('il pezzo scelto è fuori dalla durata dell’audio');
    return [full.getChannelData(0).slice(a, b), (full.numberOfChannels > 1 ? full.getChannelData(1) : full.getChannelData(0)).slice(a, b)];
  }
  const c = film.tracce[0]?.codec;
  throw new Error(c ? `il browser non sa leggere l’audio di questo film (${c}). Convertilo in mp4 con HandBrake, che è gratuito, oppure prova con Chrome.` : 'questo file non ha una traccia audio');
}

/** Il miglior codec video che questo browser sa scrivere, con il contenitore adatto. */
async function uscita(w, h) {
  const mb = await lib();
  for (const codec of ['avc', 'vp9', 'vp8']) {
    let ok = false;
    try { ok = await mb.canEncodeVideo(codec, { width: w, height: h }); } catch { /* */ }
    if (!ok) continue;
    const mp4 = codec === 'avc';
    return { mb, codec, mp4, tipo: mp4 ? 'video/mp4' : 'video/webm', ext: mp4 ? 'mp4' : 'webm', format: () => (mp4 ? new mb.Mp4OutputFormat({ fastStart: 'in-memory' }) : new mb.WebMOutputFormat()) };
  }
  return null;
}

const pari = (x) => Math.max(2, Math.round(x / 2) * 2);

/** Ritaglia [from, to] in un video a sé, leggero, senza audio. Restituisce null se il browser non ce la fa. */
export async function ritaglia(film, from, to, onP) {
  if (!film.video || !film.videoOk) return null;
  const k = Math.min(1, 1280 / film.w), w = pari(film.w * k), hh = pari(film.h * k);
  const u = await uscita(w, hh);
  if (!u) return null;
  const { mb } = u, target = new mb.BufferTarget();
  const output = new mb.Output({ format: u.format(), target });
  const conv = await mb.Conversion.init({
    input: film.input, output, tracks: 'primary', trim: { start: from, end: to }, copy: false,
    video: { width: w, height: hh, fit: 'fill', codec: u.codec, quality: mb.QUALITY_HIGH, keyFrameInterval: 1 },
    audio: { discard: true },
  });
  if (!conv.isValid) return null;
  conv.onProgress = (p) => onP?.(p);
  await conv.execute();
  return new Blob([target.buffer], { type: u.tipo });
}

/** Fotogrammi a certi istanti, come canvas. Restituisce un iteratore: si disegnano man mano che arrivano. */
export async function* fotogrammi(film, tempi, w = 200) {
  if (!film.video || !film.videoOk) return;
  const mb = await lib(), sink = new mb.CanvasSink(film.video, { width: w, poolSize: 0 });
  for await (const c of sink.canvasesAtTimestamps(tempi)) yield c?.canvas || null;
}

export async function fotogramma(film, t, w = 720) {
  for await (const c of fotogrammi(film, [t], Math.min(w, film.w || w))) {
    if (!c) return null;
    return c.convertToBlob ? c.convertToBlob({ type: 'image/jpeg', quality: 0.82 }) : new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
  }
  return null;
}

/**
 * Compone un video nuovo ridisegnando i fotogrammi della scena e aggiungendo l'audio già mixato.
 * Va alla velocità del computer, non in tempo reale. `disegna(ctx, fonte, W, H)` disegna un fotogramma;
 * `coda` = funzione che disegna i titoli finali, `codaSec` la loro durata. Restituisce null se il browser non può.
 */
export async function componi({ url, da, durata, audio, disegna, coda, codaSec = 0, onProgress, cancelled = () => false }) {
  if (!('VideoEncoder' in window) || !('VideoDecoder' in window) || !('AudioEncoder' in window)) return null;
  const film = await apriFilm(url);
  try {
    if (!film.videoOk) return null;
    const k = Math.min(1, 1280 / film.w), W = pari(film.w * k), H = pari(film.h * k), u = await uscita(W, H);
    if (!u) return null;
    const { mb } = u;
    let ac = null;
    for (const c of u.mp4 ? ['aac', 'opus'] : ['opus']) { try { if (await mb.canEncodeAudio(c, { numberOfChannels: 2, sampleRate: 48000 })) { ac = c; break; } } catch { /* */ } }
    if (!ac) return null;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d', { alpha: false }), target = new mb.BufferTarget();
    const out = new mb.Output({ format: u.format(), target });
    const vs = new mb.CanvasSource(canvas, { codec: u.codec, quality: mb.QUALITY_HIGH }), as = new mb.AudioBufferSource({ codec: ac, bitrate: 192000 });
    out.addVideoTrack(vs); out.addAudioTrack(as);
    await out.start();
    const audioFatto = as.add(audio).then(() => as.close());
    const sink = new mb.VideoSampleSink(film.video);
    let ultimo = -1, primo = true;
    for await (const s of sink.samples(da, da + durata)) {
      if (cancelled()) { s.close(); await out.cancel(); throw new Error('annullato'); }
      const t = Math.max(primo ? 0 : ultimo + 0.001, s.timestamp - da);
      s.draw(g, 0, 0, W, H);
      disegna?.(g, t, W, H);
      const d = Math.min(s.duration || 1 / 25, Math.max(0.001, durata - t));
      s.close();
      await vs.add(primo ? 0 : t, d);
      ultimo = t; primo = false;
      onProgress?.(Math.min(0.97, t / durata), 'Preparo il video…');
    }
    if (coda && codaSec) {
      coda(g, W, H);
      for (let i = 0; i < codaSec * 10; i++) await vs.add(durata + i / 10, 0.1);
    }
    vs.close();
    await audioFatto;
    await out.finalize();
    onProgress?.(1, 'Fatto.');
    return { blob: new Blob([target.buffer], { type: u.tipo }), ext: u.ext };
  } finally { film.chiudi(); }
}
