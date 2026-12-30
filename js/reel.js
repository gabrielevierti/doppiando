// Doppiando — il reel: le tue battute migliori montate in un video (orizzontale o verticale) e in un demo solo audio.
import { engine } from './audio.js';
import { listProjects, prefs } from './store.js';
import { loadMedia, liveScene, activeTake } from './pack.js';
import { encodeWav } from './dsp.js';
import { videoType } from './export.js';
import { $, h, toast, download, slug } from './ui.js';

const LIBERA = /\b(CC[ -]?BY|CC0|pubblico dominio|public domain|creative commons)\b/i;
const PAD_IN = 0.8, PAD_OUT = 0.7, MAX = 90;
const R = { items: [], sel: [], name: '', contact: '', busy: false };

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const libera = (p) => LIBERA.test(p.license || '');

async function collect() {
  const out = [];
  for (const p of await listProjects()) {
    for (const l of p.lines || []) {
      const tk = activeTake(p, l.id);
      if (!tk) continue;
      const ch = p.characters.find((c) => c.id === l.char);
      out.push({ key: p.id + '/' + l.id, p, l, tk, score: tk.score ?? null, char: ch?.name || '', free: libera(p) });
    }
  }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

/** Raggruppa le battute scelte in spezzoni: battute vicine della stessa scena diventano un pezzo solo. */
function clips() {
  const chosen = R.sel.map((k) => R.items.find((x) => x.key === k)).filter(Boolean);
  const out = [];
  for (const it of chosen) {
    const last = out.at(-1);
    const from = Math.max(0, it.l.start - PAD_IN), to = Math.min(it.p.duration, it.l.end + PAD_OUT);
    if (last && last.p.id === it.p.id && from <= last.to + 0.6 && from >= last.from) { last.to = Math.max(last.to, to); last.items.push(it); }
    else out.push({ p: it.p, from, to, items: [it] });
  }
  return out;
}
const total = () => clips().reduce((s, c) => s + (c.to - c.from), 0);

export async function openReel() {
  const box = $('#v-reel');
  engine.stop();
  R.name = prefs.read('reel-nome', '');
  R.contact = prefs.read('reel-contatto', '');
  R.items = await collect();
  const saved = prefs.read('reel-scelte', []);
  R.sel = saved.filter((k) => R.items.some((x) => x.key === k));
  if (!R.sel.length) R.sel = R.items.filter((x) => (x.score ?? 0) >= 60).slice(0, 8).map((x) => x.key);
  box.innerHTML = '';
  box.append(h('div.pagina', {},
    h('h1', { id: 't-reel', style: { font: '700 clamp(2rem,4vw,3rem)/1.05 var(--f-script)', letterSpacing: '-0.03em' } }, 'Il tuo reel'),
    h('p.mut', { style: { fontSize: '1.08rem' } }, 'Scegli le battute che ti vengono meglio: Doppiando le monta in un video con il tuo nome in apertura e i crediti in coda. Da mandare a una scuola o a uno studio dura un minuto, un minuto e mezzo: ', h('a', { href: '#academy/portfolio/2' }, 'come scegliere i pezzi'), '.'),
    h('div.avviso', {}, h('b', {}, 'Prima di pubblicarlo. '), 'Le scene del catalogo hanno licenza libera: il reel si può mettere online lasciando i crediti in coda, che Doppiando aggiunge da solo. Le scene che hai creato tu da film o serie protetti restano per esercizio: il reel che le contiene tienilo per te, o mandalo in privato a chi te lo chiede.'),
    h('div.riga', { style: { gap: '1rem', flexWrap: 'wrap', margin: '1rem 0' } },
      h('div.campo', { style: { flex: '1 1 220px' } }, h('label', { for: 'reel-nome' }, 'Il tuo nome'), h('input', { id: 'reel-nome', value: R.name, placeholder: 'Nome e cognome', oninput: (e) => { R.name = e.target.value; prefs.write('reel-nome', R.name); } })),
      h('div.campo', { style: { flex: '1 1 220px' } }, h('label', { for: 'reel-contatto' }, 'Contatto (facoltativo)'), h('input', { id: 'reel-contatto', value: R.contact, placeholder: 'email o profilo', oninput: (e) => { R.contact = e.target.value; prefs.write('reel-contatto', R.contact); } }))),
    h('h2', {}, 'Le tue battute'),
    h('p.mut', { id: 'reel-conta' }),
    h('ul.reel-lista', { id: 'reel-lista' }),
    h('div.sezione', { style: { marginTop: '1.5rem' } },
      h('h2', {}, 'Esporta'),
      h('div.riga', { style: { gap: '.6rem', flexWrap: 'wrap' } },
        h('button.btn-pieno', { type: 'button', id: 'reel-169', onclick: () => run('orizzontale') }, 'Video orizzontale (16:9)'),
        h('button', { type: 'button', id: 'reel-916', onclick: () => run('verticale') }, 'Video verticale (9:16)'),
        h('button', { type: 'button', id: 'reel-audio', onclick: () => run('audio') }, 'Demo solo audio (.wav)')),
      h('div', { id: 'reel-prog', hidden: true, style: { marginTop: '.8rem' } }, h('div.progresso', {}, h('i', { id: 'reel-barra' })), h('p.mut', { id: 'reel-stato', style: { margin: '.4rem 0 0' } })))));
  renderList();
}

function renderList() {
  const ul = $('#reel-lista');
  ul.innerHTML = '';
  if (!R.items.length) {
    ul.append(h('li.vuoto', { style: { display: 'block' } }, 'Non hai ancora inciso nessuna battuta. Apri una scena dal catalogo, doppiala e torna qui.'));
    $('#reel-conta').textContent = '';
    for (const b of ['#reel-169', '#reel-916', '#reel-audio']) $(b).disabled = true;
    return;
  }
  const ordered = [...R.sel.map((k) => R.items.find((x) => x.key === k)).filter(Boolean), ...R.items.filter((x) => !R.sel.includes(x.key))];
  for (const it of ordered) {
    const on = R.sel.includes(it.key), pos = R.sel.indexOf(it.key);
    ul.append(h('li', { class: on ? 'scelto' : '' },
      h('input', { type: 'checkbox', checked: on, 'aria-label': 'Nel reel: ' + it.l.text, onchange: (e) => { if (e.target.checked) R.sel.push(it.key); else R.sel = R.sel.filter((k) => k !== it.key); save(); } }),
      it.p.media?.poster && it.p.builtin ? h('img', { src: it.p.builtin + it.p.media.poster, alt: '' }) : h('img', { alt: '' }),
      h('div', {},
        h('div.battuta', {}, it.l.text),
        h('div.mut', { style: { fontSize: '.88rem' } }, `${it.char ? it.char + ' in ' : ''}«${it.p.title}»${it.free ? '' : ', solo per esercizio'}`)),
      h('span.pt', {}, it.score != null ? String(it.score) : ''),
      on ? h('span.riga', { style: { gap: '.2rem' } },
        h('button.btn-piccolo', { type: 'button', disabled: pos === 0, 'aria-label': 'Sposta prima', onclick: () => move(it.key, -1) }, '↑'),
        h('button.btn-piccolo', { type: 'button', disabled: pos === R.sel.length - 1, 'aria-label': 'Sposta dopo', onclick: () => move(it.key, 1) }, '↓')) : h('span')));
  }
  const t = total(), n = R.sel.length;
  $('#reel-conta').textContent = n ? `${n} battute scelte, ${fmt(t + 6)} in tutto con apertura e crediti.${t > MAX ? ' È lungo: chi ascolta i provini di solito si ferma prima. Tieni le migliori.' : ''}` : 'Scegli almeno una battuta.';
  for (const b of ['#reel-169', '#reel-916', '#reel-audio']) $(b).disabled = !n || R.busy;
  $('#reel-169').disabled ||= !videoType();
  $('#reel-916').disabled ||= !videoType();
}
function move(key, d) {
  const i = R.sel.indexOf(key), j = i + d;
  [R.sel[i], R.sel[j]] = [R.sel[j], R.sel[i]];
  save();
}
function save() { prefs.write('reel-scelte', R.sel); renderList(); }

function prog(f, msg) {
  $('#reel-prog').hidden = false;
  $('#reel-barra').style.width = Math.round(f * 100) + '%';
  $('#reel-stato').textContent = msg;
}

async function run(kind) {
  if (R.busy) return;
  if (!R.name.trim()) { toast('Scrivi il tuo nome: va nell’apertura del reel.'); $('#reel-nome').focus(); return; }
  R.busy = true;
  renderList();
  try {
    const cl = clips();
    const audio = [];
    for (let i = 0; i < cl.length; i++) {
      const c = cl[i];
      prog(i / cl.length * (kind === 'audio' ? 1 : 0.2), `Preparo l’audio: ${c.p.title}…`);
      c.media = await loadMedia(c.p);
      const scene = await liveScene(c.p, c.media);
      audio.push(await engine.render({ scene, from: c.from, to: c.to, replaced: new Set(scene.takes.keys()) }));
    }
    const base = slug('reel ' + R.name);
    if (kind === 'audio') {
      const sr = audio[0].sampleRate, gap = Math.round(sr * 0.5);
      const len = audio.reduce((s, b) => s + b.length + gap, 0);
      const L = new Float32Array(len), Rt = new Float32Array(len);
      let at = 0;
      for (const b of audio) {
        const fade = Math.min(b.length >> 1, Math.round(sr * 0.08));
        const l = b.getChannelData(0), r = b.numberOfChannels > 1 ? b.getChannelData(1) : l;
        for (let k = 0; k < b.length; k++) {
          const g = Math.min(1, k / fade, (b.length - 1 - k) / fade);
          L[at + k] = l[k] * g; Rt[at + k] = r[k] * g;
        }
        at += b.length + gap;
      }
      download(new Blob([encodeWav([L, Rt], sr)], { type: 'audio/wav' }), base + '.wav');
      prog(1, 'Demo audio pronto.');
    } else {
      const { blob, ext } = await montage(cl, audio, kind === 'verticale');
      download(blob, `${base}-${kind}.${ext}`);
      prefs.write('reel-esportato', true);
      prog(1, 'Reel pronto.');
    }
  } catch (e) {
    console.error(e);
    prog(0, 'Non sono riuscito a finire il reel: ' + e.message);
  } finally {
    R.busy = false;
    renderList();
  }
}

function wrap(g, text, x, y, maxW, lh, align = 'left') {
  g.textAlign = align;
  const words = String(text).split(/\s+/);
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; } else line = t;
  }
  if (line) g.fillText(line, x, y);
  return y + lh;
}

const CARTA = '#f4f0e7', GIALLO = '#ebca62', GRAFITE = '#121311';

async function card(g, W, H, ms, paint) {
  const end = performance.now() + ms;
  while (performance.now() < end) { paint(); await new Promise((r) => setTimeout(r, 80)); }
}

/** Monta gli spezzoni in tempo reale: il registratore va in pausa mentre il video cerca il punto giusto. */
async function montage(cl, audio, vertical) {
  const type = videoType();
  const ctx = await engine.ready();
  const W = vertical ? 720 : 1280, H = vertical ? 1280 : 720;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  await document.fonts.ready;
  const dest = ctx.createMediaStreamDestination();
  // un filo di silenzio sempre collegato: senza campioni audio il registratore scarta i fotogrammi del titolo
  const keep = ctx.createConstantSource();
  keep.offset.value = 0; keep.connect(dest); keep.start();
  if (ctx.state !== 'running') await ctx.resume();
  const rec = new MediaRecorder(new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: type, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 192_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  const s = W / 1280 * (vertical ? 1.6 : 1);

  const titolo = () => {
    g.fillStyle = GIALLO; g.fillRect(0, 0, W, H);
    g.fillStyle = GRAFITE;
    g.font = `700 ${Math.round(64 * s)}px 'Courier Prime', 'Courier New', monospace`;
    let y = wrap(g, R.name, W / 2, H * 0.44, W * 0.84, 70 * s, 'center');
    g.font = `400 ${Math.round(28 * s)}px 'Titillium Web', sans-serif`;
    y = wrap(g, 'Reel di doppiaggio', W / 2, y + 4 * s, W * 0.84, 34 * s, 'center');
    if (R.contact) wrap(g, R.contact, W / 2, y + 10 * s, W * 0.84, 34 * s, 'center');
  };
  rec.start(1000);
  await card(g, W, H, 2500, titolo);

  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  const dur = cl.reduce((a, c) => a + c.to - c.from, 0);
  let fatto = 0;
  for (let i = 0; i < cl.length; i++) {
    const c = cl[i];
    rec.pause();
    const label = c.items.map((x) => x.char).filter((v, k, a) => v && a.indexOf(v) === k).join(', ');
    if (!c.media.video) {
      // scena senza video: un cartello con il titolo sotto l'audio
      rec.resume();
      const src = ctx.createBufferSource(); src.buffer = audio[i]; src.connect(dest); src.start();
      await card(g, W, H, (c.to - c.from) * 1000, () => { g.fillStyle = GRAFITE; g.fillRect(0, 0, W, H); g.fillStyle = CARTA; g.font = `700 ${Math.round(34 * s)}px 'Courier Prime', monospace`; wrap(g, c.p.title, W / 2, H / 2, W * 0.8, 40 * s, 'center'); });
      fatto += c.to - c.from;
      continue;
    }
    if (video.src !== c.media.video) {
      video.src = c.media.video;
      await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error('non riesco ad aprire il video di ' + c.p.title)); });
    }
    const off = c.p.videoOffset || 0;
    video.currentTime = off + c.from;
    await new Promise((r) => (video.onseeked = r));
    const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
    const frame = () => {
      if (vertical) {
        g.fillStyle = GRAFITE; g.fillRect(0, 0, W, H);
        const fh = Math.round(W * vh / vw), y0 = Math.round((H - fh) / 2);
        g.drawImage(video, 0, y0, W, fh);
        g.fillStyle = GIALLO; g.fillRect(0, 0, W, Math.round(150 * s / 1.6));
        g.fillStyle = GRAFITE; g.font = `700 ${Math.round(40 * s / 1.6)}px 'Courier Prime', monospace`;
        wrap(g, R.name, W / 2, Math.round(92 * s / 1.6), W * 0.9, 44, 'center');
        g.fillStyle = CARTA; g.font = `400 ${Math.round(30 * s / 1.6)}px 'Titillium Web', sans-serif`;
        wrap(g, (label ? label + ' in ' : '') + c.p.title, W / 2, y0 + fh + 70, W * 0.86, 38, 'center');
      } else {
        const fw = Math.min(W, Math.round(H * vw / vh)), x0 = Math.round((W - fw) / 2);
        g.fillStyle = GRAFITE; g.fillRect(0, 0, W, H);
        g.drawImage(video, x0, 0, fw, H);
        g.font = `600 ${Math.round(22 * s)}px 'Titillium Web', sans-serif`;
        const tag = R.name + (label ? ' — ' + label : '');
        const tw = g.measureText(tag).width;
        g.fillStyle = 'rgba(18,19,17,.72)'; g.fillRect(24, H - 66, tw + 28, 40);
        g.fillStyle = CARTA; g.textAlign = 'left'; g.fillText(tag, 38, H - 38);
      }
    };
    frame();
    rec.resume();
    let src = null, done = false;
    const stopAt = off + c.to - 0.04;
    const startAudio = () => { if (src) return; src = ctx.createBufferSource(); src.buffer = audio[i]; src.connect(dest); src.start(); };
    const draw = () => {
      if (done) return;
      frame();
      prog(0.2 + 0.75 * (fatto + Math.max(0, video.currentTime - off - c.from)) / dur, 'Registro il reel in tempo reale…');
      if (video.currentTime >= stopAt || video.ended) { done = true; video.pause(); return; }
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(draw); else requestAnimationFrame(draw);
    };
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => { startAudio(); draw(); });
    await video.play();
    if (!video.requestVideoFrameCallback) { startAudio(); draw(); }
    while (!done) {
      await new Promise((r) => setTimeout(r, 60));
      if (video.ended || video.currentTime >= stopAt) { done = true; video.pause(); }
    }
    // l'audio dello spezzone finisce di suonare prima di cambiare scena
    const left = audio[i].duration - (video.currentTime - off - c.from);
    if (left > 0 && left < 1.5) await new Promise((r) => setTimeout(r, left * 1000));
    try { src?.stop(); } catch { /* */ }
    fatto += c.to - c.from;
  }

  // crediti: obbligatori per le licenze CC BY
  const scene = [...new Map(cl.map((c) => [c.p.id, c.p])).values()];
  await card(g, W, H, 4000, () => {
    g.fillStyle = GRAFITE; g.fillRect(0, 0, W, H);
    g.fillStyle = GIALLO;
    g.font = `700 ${Math.round(40 * s)}px 'Courier Prime', monospace`;
    let y = wrap(g, R.name, W / 2, H * 0.2, W * 0.86, 46 * s, 'center');
    g.fillStyle = CARTA;
    if (R.contact) { g.font = `400 ${Math.round(24 * s)}px 'Titillium Web', sans-serif`; y = wrap(g, R.contact, W / 2, y, W * 0.86, 30 * s, 'center'); }
    g.font = `400 ${Math.round(16 * s)}px 'Titillium Web', sans-serif`;
    y += 24 * s;
    for (const p of scene) {
      const cr = [p.credits, p.license && `Licenza ${p.license}.`].filter(Boolean).join(' ') || p.title;
      y = wrap(g, cr, W / 2, y, W * 0.86, 22 * s, 'center') + 6 * s;
    }
    wrap(g, 'Doppiato su Doppiando', W / 2, Math.max(y + 10 * s, H * 0.9), W * 0.86, 22 * s, 'center');
  });
  rec.stop();
  await stopped;
  keep.stop(); keep.disconnect();
  return { blob: new Blob(chunks, { type: type.split(';')[0] }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
}
