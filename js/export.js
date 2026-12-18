// Doppiando — esportazione del video doppiato. Si registra in tempo reale: video ridisegnato + mix già calcolato.
import { engine } from './audio.js';

const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
export const videoType = () => (window.MediaRecorder ? TYPES.find((t) => MediaRecorder.isTypeSupported(t)) : null);

function wrap(g, text, x, y, maxW, lh) {
  const words = text.split(/\s+/);
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; }
    else line = test;
  }
  if (line) g.fillText(line, x, y);
  return y + lh;
}

/**
 * Registra la scena doppiata. Restituisce { blob, ext }.
 * In coda aggiunge tre secondi di titoli con i crediti della scena (servono per le licenze CC BY).
 */
export async function exportVideo({ project, media, scene, onProgress, credits = true, cancelled = () => false }) {
  const type = videoType();
  if (!type) throw new Error('Questo browser non sa registrare video. Prova con Chrome, Edge, Safari o Firefox recenti, oppure esporta solo l’audio.');
  if (!media.video) throw new Error('Questa scena non ha un video: esporta solo l’audio.');
  onProgress?.(0, 'Preparo il mix…');
  const mixBuf = await engine.render({ scene, replaced: new Set(scene.takes.keys()) });
  const ctx = await engine.ready();
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = media.video;
  await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error('Non riesco ad aprire il video della scena.')); });
  const off = project.videoOffset || 0, dur = project.duration;
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const W = Math.min(1280, vw) & ~1, H = Math.round((W * vh) / vw) & ~1;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const vstream = canvas.captureStream(30), dest = ctx.createMediaStreamDestination();
  const keep = ctx.createConstantSource();
  keep.offset.value = 0; keep.connect(dest); keep.start();
  const rec = new MediaRecorder(new MediaStream([...vstream.getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: type, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 192_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  video.currentTime = off;
  await new Promise((r) => (video.onseeked = r));
  g.drawImage(video, 0, 0, W, H);
  rec.start(1000);
  let src = null, done = false;
  const startAudio = (mediaTime) => {
    if (src) return;
    src = ctx.createBufferSource();
    src.buffer = mixBuf;
    src.connect(dest);
    src.start(ctx.currentTime, Math.max(0, mediaTime - off));
  };
  const draw = () => {
    if (done) return;
    g.drawImage(video, 0, 0, W, H);
    const t = video.currentTime - off;
    onProgress?.(Math.min(1, t / dur), 'Registro il video in tempo reale…');
    if (t >= dur - 0.06 || video.ended || cancelled()) { done = true; video.pause(); return; }
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(draw); else requestAnimationFrame(draw);
  };
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback((now, meta) => { startAudio(meta.mediaTime); draw(); });
  await video.play();
  if (!video.requestVideoFrameCallback) { startAudio(video.currentTime); draw(); }
  video.addEventListener('ended', () => (done = true), { once: true });
  // l'ultimo fotogramma a volte non richiama più il disegno: controllo anche da qui
  while (!done) {
    await new Promise((r) => setTimeout(r, 100));
    if (video.ended || video.currentTime - off >= dur - 0.06 || cancelled()) { done = true; video.pause(); }
  }
  try { src?.stop(); } catch { /* */ }
  if (cancelled()) { rec.stop(); await stopped; throw new Error('annullato'); }
  if (credits) {
    // titoli di coda: tre secondi
    const end = performance.now() + 3000;
    while (performance.now() < end) {
      g.fillStyle = '#111318'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffffff'; g.textAlign = 'left';
      const s = H / 306;
      g.font = `700 ${Math.round(22 * s)}px 'Courier Prime', 'Courier New', monospace`;
      let y = wrap(g, project.title, W * 0.08, H * 0.3, W * 0.84, 28 * s);
      g.font = `400 ${Math.round(12 * s)}px 'Titillium Web', sans-serif`;
      g.fillStyle = '#cfd3da';
      if (project.credits) y = wrap(g, project.credits + (project.license ? ` Licenza ${project.license}.` : ''), W * 0.08, y + 6 * s, W * 0.84, 17 * s);
      g.fillStyle = '#ffffff';
      wrap(g, 'Doppiato su Doppiando', W * 0.08, y + 14 * s, W * 0.84, 17 * s);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  rec.stop();
  await stopped;
  keep.stop(); keep.disconnect();
  onProgress?.(1, 'Fatto.');
  return { blob: new Blob(chunks, { type: type.split(';')[0] }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
}
