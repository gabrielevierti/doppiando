// Doppiando — la regia: la scena intera, il mix, gli effetti sulla linea del tempo, l'esportazione.
import { $, h, toast, download, slug, drawWave } from './ui.js';
import { engine } from './audio.js';
import { loadProject, loadMedia, liveScene, activeTake, exportPack, exportDuet, packJson } from './pack.js';
import { saveProject, uid } from './store.js';
import { PRESETS, presetName } from './fx.js';
import { encodeWav, fmtTime } from './dsp.js';
import { exportVideo, videoType } from './export.js';

const R = { project: null, media: null, scene: null, pps: 70, t: 0, sel: null, playing: null, busy: false };
let nav = () => {};
let wired = false;

export function stopRegia() { if (R.playing) { R.playing.stop(); R.playing = null; } }

export async function openRegia(id, { navigate }) {
  nav = navigate;
  stopRegia();
  const p = await loadProject(id);
  if (!p) { toast('Questa scena non c’è più in questo browser.'); navigate('#scene'); return; }
  R.project = p;
  R.sel = null;
  R.t = 0;
  $('#r-titolo').textContent = p.title;
  if (!wired) wire();
  R.media = await loadMedia(p);
  R.scene = await liveScene(p, R.media);
  const v = $('#r-video');
  if (R.media.video && v.dataset.src !== R.media.video) { v.src = R.media.video; v.dataset.src = R.media.video; v.load(); }
  v.closest('.sala').hidden = !R.media.video;
  $('#x-video').disabled = !R.media.video || !videoType();
  for (const k of ['bed', 'voice', 'orig']) { $('#m-' + k).value = p.mix[k]; showMix(k); }
  $('#m-orig').disabled = !R.media.voice;
  renderZoneBox();
  renderTimeline();
  seek(0);
  const n = Object.keys(p.takes || {}).length;
  if (!n) toast('Non hai ancora inciso niente: la scena suona con le voci originali.');
}

function wire() {
  wired = true;
  $('#r-leggio').onclick = () => { stopRegia(); nav('#leggio/' + R.project.id); };
  $('#r-play').onclick = () => (R.playing ? pause() : play());
  $('#r-stop').onclick = () => { stopRegia(); seek(0); };
  $('#r-zoom').oninput = (e) => { R.pps = +e.target.value; renderTimeline(); };
  for (const k of ['bed', 'voice', 'orig']) {
    $('#m-' + k).oninput = (e) => { R.project.mix[k] = +e.target.value; showMix(k); };
    $('#m-' + k).onchange = async () => { await saveProject(R.project); if (R.playing) { const t = R.t; pause(); seek(t); play(); } };
  }
  const tav = $('#r-tavolozza');
  for (const p of PRESETS) tav.append(h('button', { type: 'button', title: p.hint, onclick: () => addZone(p.id) }, p.name));
  for (const [id, key, fmt] of [['#z-mix', 'mix', (v) => Math.round(v * 100) + '%'], ['#z-in', 'fadeIn', (v) => v.toFixed(2).replace('.', ',') + ' s'], ['#z-out', 'fadeOut', (v) => v.toFixed(2).replace('.', ',') + ' s']]) {
    $(id).oninput = (e) => { const z = selZone(); if (!z) return; z[key] = +e.target.value; $('#o-' + id.slice(1).replace('-', '')).textContent = fmt(z[key]); };
    $(id).onchange = () => zonesChanged();
  }
  $('#r-zona-del').onclick = () => { const z = selZone(); if (!z) return; R.project.zones = R.project.zones.filter((x) => x !== z); R.sel = null; zonesChanged(); renderTimeline(); renderZoneBox(); };
  $('#x-wav').onclick = () => exportAudio(false);
  $('#x-voce').onclick = () => exportAudio(true);
  $('#x-video').onclick = exportVid;
  $('#x-pack').onclick = async () => busyRun('Preparo il pack…', async () => download(await exportPack(R.project), slug(R.project.title) + '.doppiando.zip'));
  $('#x-duetto').onclick = () => {
    const p = R.project, sel = $('#duet-ruolo');
    const conTake = p.characters.filter((c) => p.lines.some((l) => l.char === c.id && activeTake(p, l.id)));
    if (!conTake.length) { toast('Incidi prima qualche battuta: il file porta le tue voci all’altra persona.'); return; }
    sel.innerHTML = '';
    for (const c of conTake) sel.append(h('option', { value: c.id, selected: c.id === p.role }, c.name));
    if (conTake.length > 1) sel.append(h('option', { value: '' }, 'Tutte le battute che ho inciso'));
    const d = $('#d-duetto');
    d.returnValue = '';
    d.onclose = () => { if (d.returnValue === 'ok') busyRun('Preparo il file per la coppia…', async () => download(await exportDuet(p, sel.value || null), slug(p.title) + '.coppia.doppiando.zip')); };
    d.showModal();
  };
  $('#x-copione').onclick = () => download(new Blob([JSON.stringify(packJson(R.project), null, 2)], { type: 'application/json' }), slug(R.project.title) + '.copione.json');
  window.addEventListener('resize', () => { if ($('#v-regia').classList.contains('on')) drawLanes(); });
}

function showMix(k) { $('#o-' + k).textContent = Math.round(R.project.mix[k] * 100) + '%'; }

/* ---------------- trasporto ---------------- */
async function play() {
  if (R.t >= R.project.duration - 0.05) R.t = 0;
  $('#r-play span').textContent = 'Pausa';
  $('#r-play use').setAttribute('href', '#i-pause');
  R.playing = {};
  const p = await engine.play({
    scene: R.scene, from: R.t, to: R.project.duration, video: R.media.video ? $('#r-video') : null, videoOffset: R.project.videoOffset || 0,
    replaced: new Set(R.scene.takes.keys()),
    onTime: (t) => setHead(t, true),
    onEnd: (ended) => { R.playing = null; resetPlay(); if (ended) setHead(R.project.duration); },
  }).catch((e) => { resetPlay(); toast(e.message, 6000); return null; });
  R.playing = p && !p.stopped ? p : null;
}
function pause() { const t = R.playing?.now?.() ?? R.t; stopRegia(); resetPlay(); seek(Math.max(0, t)); }
function resetPlay() { $('#r-play span').textContent = 'Guarda la scena doppiata'; $('#r-play use').setAttribute('href', '#i-play'); }

function seek(t) {
  setHead(t);
  const v = $('#r-video');
  if (R.media?.video) { try { v.currentTime = t + (R.project.videoOffset || 0); } catch { /* */ } }
}
function setHead(t, follow) {
  R.t = Math.max(0, Math.min(R.project.duration, t));
  $('#r-tempo').textContent = fmtTime(R.t);
  $('#r-tc').textContent = fmtTime(R.t);
  const hd = $('#r-testina');
  if (hd) hd.style.left = R.t * R.pps + 'px';
  if (follow) {
    const box = $('#r-linea'), x = R.t * R.pps;
    if (x < box.scrollLeft + 40 || x > box.scrollLeft + box.clientWidth - 80) box.scrollLeft = Math.max(0, x - 80);
  }
}

/* ---------------- linea del tempo ---------------- */
const charOf = (id) => R.project.characters.find((c) => c.id === id) || { name: '?', color: '#666' };
const selZone = () => (R.sel?.type === 'zone' ? R.project.zones.find((z) => z.id === R.sel.id) : null);
const selLine = () => (R.sel?.type === 'line' ? R.project.lines.find((l) => l.id === R.sel.id) : null);

function renderTimeline() {
  const p = R.project, W = Math.ceil(p.duration * R.pps) + 40;
  const box = $('#r-linea-in');
  box.innerHTML = '';
  box.style.width = W + 'px';
  const rul = h('div.righello', { onclick: (e) => { stopRegia(); resetPlay(); seek((e.clientX - rul.getBoundingClientRect().left) / R.pps); } });
  const step = R.pps >= 120 ? 1 : R.pps >= 50 ? 2 : 5;
  for (let s = 0; s <= p.duration; s += step) rul.append(h('span', { style: { left: s * R.pps + 'px' } }, fmtTime(s, 0)));
  box.append(rul);
  const lane = (name, cls = '') => { const d = h('div.corsia' + cls, {}, h('span.corsia-nome', {}, name)); box.append(d); return d; };
  // battute
  const lb = lane('Battute');
  for (const l of p.lines) {
    const c = charOf(l.char);
    lb.append(h('button.blocco.battuta', {
      type: 'button', class: 'blocco battuta' + (R.sel?.type === 'line' && R.sel.id === l.id ? ' sel' : ''),
      style: { left: l.start * R.pps + 'px', width: Math.max(4, (l.end - l.start) * R.pps) + 'px', '--c': c.color },
      title: `${c.name}: ${l.text}`,
      onclick: () => { R.sel = { type: 'line', id: l.id }; renderTimeline(); renderZoneBox(); stopRegia(); resetPlay(); seek(Math.max(0, l.start - 0.5)); },
    }, l.text));
  }
  // take
  const lt = lane('La tua voce', '.alta');
  for (const l of p.lines) {
    const tk = activeTake(p, l.id), live = R.scene.takes.get(l.id);
    if (!tk || !live) continue;
    const b = h('div.blocco.take', { style: { left: live.offset * R.pps + 'px', width: live.buffer.duration * R.pps + 'px' }, title: 'Trascina per spostare il take' });
    const cv = h('canvas', { style: { position: 'absolute', inset: 0, width: '100%', height: '100%' } });
    b.append(cv);
    lt.append(b);
    dragTake(b, l, tk, live);
  }
  // effetti
  const lz = lane('Effetti', '.alta');
  for (const z of p.zones) {
    const b = h('div.blocco.zona', { class: 'blocco zona' + (R.sel?.type === 'zone' && R.sel.id === z.id ? ' sel' : ''), style: { left: z.start * R.pps + 'px', width: (z.end - z.start) * R.pps + 'px' }, title: presetName(z.preset) },
      h('span.maniglia.s'), presetName(z.preset), h('span.maniglia.d'));
    lz.append(b);
    dragZone(b, z);
  }
  if (R.media.voice) lane('Voce originale').append(h('canvas', { 'data-w': 'voice', style: { width: W + 'px' } }));
  if (R.media.bed || R.media.mix) lane(R.media.bed ? 'Colonna' : 'Audio originale').append(h('canvas', { 'data-w': 'bed', style: { width: W + 'px' } }));
  box.append(h('div.testina', { id: 'r-testina', style: { left: R.t * R.pps + 'px' } }));
  drawLanes();
}

function drawLanes() {
  const box = $('#r-linea-in'), d = R.project.duration;
  for (const c of box.querySelectorAll('canvas[data-w]')) {
    const buf = c.dataset.w === 'voice' ? R.media.voice : R.media.bed || R.media.mix;
    drawWave(c, buf.getChannelData(0), buf.sampleRate, { from: 0, to: d + 40 / R.pps, color: c.dataset.w === 'voice' ? '#2b7f7b' : '#8a897e' });
  }
  for (const c of box.querySelectorAll('.take canvas')) {
    const l = R.project.lines.find((x) => R.scene.takes.get(x.id) && c.parentElement.dataset.line === x.id);
    const live = l && R.scene.takes.get(l.id);
    if (live) drawWave(c, live.buffer.getChannelData(0), live.buffer.sampleRate, { color: 'rgba(255,255,255,0.85)' });
  }
}

function drag(el, { onMove, onEnd }) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    stopRegia(); resetPlay();
    const x0 = e.clientX, mode = e.target.classList.contains('s') ? 's' : e.target.classList.contains('d') ? 'd' : 'm';
    let moved = false;
    el.setPointerCapture(e.pointerId);
    const mv = (ev) => { const dt = (ev.clientX - x0) / R.pps; if (Math.abs(ev.clientX - x0) > 2) moved = true; onMove(dt, mode); };
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); onEnd(moved, mode); };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
}

function dragTake(b, l, tk, live) {
  b.dataset.line = l.id;
  const n0 = tk.nudge || 0, o0 = live.offset;
  drag(b, {
    onMove: (dt) => { const d = Math.max(-1, Math.min(1, Math.round(dt * 100) / 100)); tk.nudge = +(n0 + d).toFixed(2); live.offset = o0 + d; b.style.left = live.offset * R.pps + 'px'; b.title = `Spostato di ${tk.nudge.toFixed(2)} s`; },
    onEnd: async (moved) => { if (moved) { await saveProject(R.project); toast(`Take spostato: ${tk.nudge > 0 ? '+' : ''}${tk.nudge.toFixed(2).replace('.', ',')} s rispetto all’incisione.`); renderTimeline(); } },
  });
}

function dragZone(b, z) {
  const s0 = z.start, e0 = z.end;
  drag(b, {
    onMove: (dt, mode) => {
      const d = Math.round(dt * 50) / 50, max = R.project.duration;
      if (mode === 'm') { const len = e0 - s0; z.start = Math.max(0, Math.min(max - len, s0 + d)); z.end = z.start + len; }
      else if (mode === 's') z.start = Math.max(0, Math.min(z.end - 0.2, s0 + d));
      else z.end = Math.min(max, Math.max(z.start + 0.2, e0 + d));
      b.style.left = z.start * R.pps + 'px';
      b.style.width = (z.end - z.start) * R.pps + 'px';
    },
    onEnd: (moved) => { R.sel = { type: 'zone', id: z.id }; if (moved) { delete z.line; zonesChanged(); } renderTimeline(); renderZoneBox(); },
  });
}

/* ---------------- effetti ---------------- */
function addZone(preset) {
  const l = selLine(), d = R.project.duration;
  const z = l
    ? { id: uid('z-'), preset, start: +Math.max(0, l.start - 0.12).toFixed(2), end: +Math.min(d, l.end + 0.5).toFixed(2), mix: 0.85, fadeIn: 0.06, fadeOut: 0.35, line: l.id }
    : { id: uid('z-'), preset, start: +R.t.toFixed(2), end: +Math.min(d, R.t + 3).toFixed(2), mix: 0.85, fadeIn: 0.3, fadeOut: 0.5 };
  if (l) R.project.zones = R.project.zones.filter((x) => x.line !== l.id);
  R.project.zones.push(z);
  R.sel = { type: 'zone', id: z.id };
  zonesChanged();
  renderTimeline();
  renderZoneBox();
  toast(`${presetName(preset)}: ${l ? 'sulla battuta selezionata' : 'tre secondi dalla testina'}. Trascina i bordi per cambiarne la durata.`);
}

function renderZoneBox() {
  const z = selZone(), box = $('#r-zona');
  box.hidden = !z;
  const l = selLine();
  $('#r-tav-hint').textContent = l ? `Scegli un effetto: lo metto sulla battuta di ${charOf(l.char).name} selezionata.` : 'Seleziona una battuta per metterci un effetto, oppure scegline uno: lo metto per tre secondi dalla testina.';
  if (!z) return;
  $('#r-zona-t').textContent = presetName(z.preset);
  $('#z-mix').value = z.mix; $('#o-zmix').textContent = Math.round(z.mix * 100) + '%';
  $('#z-in').value = z.fadeIn; $('#o-zin').textContent = z.fadeIn.toFixed(2).replace('.', ',') + ' s';
  $('#z-out').value = z.fadeOut; $('#o-zout').textContent = z.fadeOut.toFixed(2).replace('.', ',') + ' s';
}

async function zonesChanged() {
  R.project.zonesEdited = true;
  R.scene.zones = R.project.zones;
  await saveProject(R.project);
}

/* ---------------- esportazione ---------------- */
async function busyRun(msg, fn) {
  if (R.busy) return;
  R.busy = true;
  const st = $('#x-stato');
  st.hidden = false;
  $('#x-msg').textContent = msg;
  $('#x-barra').style.width = '0%';
  for (const b of document.querySelectorAll('.esporta button')) b.disabled = true;
  try { await fn((p, m) => { $('#x-barra').style.width = Math.round(p * 100) + '%'; if (m) $('#x-msg').textContent = m; }); $('#x-msg').textContent = 'Fatto: il file è nei download.'; $('#x-barra').style.width = '100%'; }
  catch (e) { console.error(e); $('#x-msg').textContent = e.message === 'annullato' ? 'Annullato.' : 'Non è riuscito: ' + e.message; }
  finally {
    R.busy = false;
    for (const b of document.querySelectorAll('.esporta button')) b.disabled = false;
    $('#x-video').disabled = !R.media.video || !videoType();
  }
}

function exportAudio(onlyVoice) {
  return busyRun('Calcolo il mix…', async (prog) => {
    stopRegia(); resetPlay();
    if (onlyVoice && !R.scene.takes.size) throw new Error('non hai ancora inciso nessuna battuta');
    const mix = onlyVoice ? { bed: 0, orig: 0, voice: 1 } : R.project.mix;
    const buf = await engine.render({ scene: R.scene, mix, replaced: new Set(R.scene.takes.keys()), onlyVoice });
    prog(0.8, 'Scrivo il file…');
    const wav = encodeWav([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate);
    download(new Blob([wav], { type: 'audio/wav' }), slug(R.project.title) + (onlyVoice ? '-voce.wav' : '-mix.wav'));
  });
}

function exportVid() {
  return busyRun('Preparo il video…', async (prog) => {
    stopRegia(); resetPlay();
    const { blob, ext } = await exportVideo({ project: R.project, media: R.media, scene: R.scene, onProgress: prog });
    download(blob, slug(R.project.title) + '-doppiato.' + ext);
  });
}

