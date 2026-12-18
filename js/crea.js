// Doppiando — il laboratorio: da un video qualsiasi a una scena pronta da doppiare.
import { $, h, toast, download, slug } from './ui.js';
import { engine } from './audio.js';
import { envelope, mono, voicePrint, clusterVoices, guessVoiceCount, encodeWav, fmtTime, fmtSec } from './dsp.js';
import { buildLines } from './analisi.js';
import { CHAR_COLORS, loadMedia, forgetMedia, exportPack } from './pack.js';
import { db, saveProject, loadProject, uid } from './store.js';

const SR = 44100;
const MODELLO = [
  'models/UVR-MDX-NET-Inst_HQ_3.onnx',
  'https://huggingface.co/Acapellas/uvr5-models/resolve/main/UVR-MDX-NET-Inst_HQ_3.onnx',
];
const NOTE = ['', 'IC', 'FC', 'DS', 'SOVR'];
let nav = () => {};
let C = null;

export async function openCrea(id, { navigate }) {
  nav = navigate;
  engine.stop();
  C = { step: 1, editId: id || null, opts: { sep: 'ia', lang: 'italian', model: 'Xenova/whisper-base', voices: 'auto' }, workers: [] };
  if (id) {
    const p = await loadProject(id);
    if (!p) { toast('Questa scena non c’è più in questo browser.'); return navigate('#crea'); }
    if (p.builtin) { toast('Le scene incluse non si modificano: creane una tua.'); return navigate('#crea'); }
    C.project = p;
    C.title = p.title; C.credits = p.credits || ''; C.license = p.license || ''; C.summary = p.summary || '';
    C.lines = JSON.parse(JSON.stringify(p.lines));
    C.characters = JSON.parse(JSON.stringify(p.characters));
    C.in = p.videoOffset || 0; C.out = C.in + p.duration;
    const has = p.mediaKeys?.video || p.mediaKeys?.bed || p.mediaKeys?.mix;
    if (has) {
      const m = await loadMedia(p);
      C.url = m.video;
      C.media = { bed: m.bed, voice: m.voice, mix: m.bed ? null : m.mix };
      return render(3);
    }
    C.reattach = true;
  }
  render(1);
}

/* ---------------- impaginazione ---------------- */
function render(step) {
  C.step = step;
  const v = $('#v-crea');
  v.innerHTML = '';
  v.append(
    h('h1', { id: 't-crea', style: { font: "700 clamp(2rem,4vw,3rem)/1.05 var(--f-script)", letterSpacing: '-0.03em' } }, C.reattach ? 'Ricollega il video' : C.editId ? 'Modifica la scena' : 'Crea una scena'),
    h('p.mut', { style: { maxWidth: '46rem', fontSize: '1.08rem' } }, C.reattach
      ? 'Questo pack contiene solo copione e tempi. Scegli il video da cui viene la scena: preparo la colonna e la voce originale, le battute restano quelle del pack.'
      : 'Dai un video, ottieni una scena pronta per il leggio: voci separate dalla colonna, battute trascritte e messe a tempo, personaggi riconosciuti. Tutto gira nel tuo browser, il video non lascia il tuo computer.'),
    h('ol.passi', {}, ...['Il video', 'L’analisi', 'Il copione'].map((t, i) => h('li', { class: i + 1 === step ? 'on' : i + 1 < step ? 'fatto' : '' }, t))),
  );
  if (step === 1) v.append(stepVideo());
  if (step === 2) v.append(stepAnalisi());
  if (step === 3) v.append(stepCopione());
}

/* ---------------- 1. il video ---------------- */
function stepVideo() {
  const box = h('div');
  const drop = h('div.porta', { style: { padding: '2.2rem 1.6rem', textAlign: 'center' } },
    h('h3', {}, 'Trascina qui il video della scena'),
    h('p.mut', {}, 'Mp4, mov o webm. Fino a 10 minuti: per un film intero taglia prima la scena che ti interessa.'),
    h('label.btn.btn-pieno', { for: 'cr-file' }, 'Scegli il video'),
    h('input', { type: 'file', id: 'cr-file', accept: 'video/*,audio/*', hidden: true, onchange: (e) => pick(e.target.files[0]) }));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('trascina'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('trascina'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('trascina'); pick(e.dataTransfer.files[0]); });
  if (!C.file) { box.append(drop, avvisoDiritti()); return box; }

  const video = h('video', { id: 'cr-video', src: C.url, controls: true, playsinline: true, muted: true, preload: 'metadata' });
  video.addEventListener('loadedmetadata', () => {
    C.duration = video.duration;
    if (!C.reattach && C.out == null) { C.in = 0; C.out = Math.min(video.duration, 600); }
    if (!C.reattach) { $('#cr-in').max = $('#cr-out').max = video.duration.toFixed(2); }
    $('#cr-in').value = (C.in ?? 0).toFixed(1);
    $('#cr-out').value = (C.out ?? 0).toFixed(1);
    showRange();
    try { video.currentTime = C.in || 0; } catch { /* */ }
  }, { once: true });
  const num = (id, key) => h('input', { type: 'number', id, step: '0.1', min: '0', value: (C[key] ?? 0).toFixed(1), disabled: !!C.reattach, style: { width: '7em' }, oninput: (e) => { C[key] = +e.target.value; showRange(); } });
  const sep = (val, label, hint) => h('label', { style: { display: 'flex', gap: '.6rem', alignItems: 'flex-start', fontWeight: 400, marginBottom: '.5rem' } },
    h('input', { type: 'radio', name: 'cr-sep', value: val, checked: C.opts.sep === val, onchange: () => (C.opts.sep = val) }),
    h('span', {}, h('b', {}, label), h('br'), h('span.mut', { style: { fontSize: '.92rem' } }, hint)));
  box.append(h('div.revisione', {},
    h('div', {},
      h('div.sala', { style: { padding: '.6rem' } }, h('div.schermo', {}, video)),
      h('p.mut', { style: { marginTop: '.5rem', fontSize: '.92rem' } }, C.file.name, ', ', C.file.size < 1048576 ? Math.ceil(C.file.size / 1024) + ' kB' : (C.file.size / 1048576).toFixed(0) + ' MB')),
    h('div.pannello', {},
      C.reattach ? null : h('div.campo', {}, h('label', { for: 'cr-titolo' }, 'Titolo della scena'), h('input', { type: 'text', id: 'cr-titolo', value: C.title || '', oninput: (e) => (C.title = e.target.value) })),
      h('div.campo', {},
        h('label', {}, C.reattach ? 'Il pezzo del video usato dal pack' : 'Il pezzo da usare'),
        h('div.riga', {}, 'Dal secondo', num('cr-in', 'in'), C.reattach ? null : h('button.btn-piccolo', { type: 'button', onclick: () => { C.in = video.currentTime; $('#cr-in').value = C.in.toFixed(1); showRange(); } }, 'Da qui')),
        h('div.riga', { style: { marginTop: '.4rem' } }, 'al secondo', num('cr-out', 'out'), C.reattach ? null : h('button.btn-piccolo', { type: 'button', onclick: () => { C.out = video.currentTime; $('#cr-out').value = C.out.toFixed(1); showRange(); } }, 'Fino a qui')),
        h('span', { id: 'cr-durata' })),
      h('fieldset', { style: { border: 0, padding: 0, margin: '0 0 .8rem' } },
        h('legend', { style: { fontWeight: 600, marginBottom: '.4rem' } }, 'Voci e colonna'),
        sep('ia', 'Separale con l’intelligenza artificiale', 'Consigliato. La prima volta scarica un modello di 67 MB, poi resta nel browser. Con una scheda video recente ci vuole poco, altrimenti alcuni minuti per ogni minuto di scena.'),
        sep('nessuna', 'Non separarle', 'Più veloce. Mentre doppi l’audio originale si abbassa sotto la tua voce, ma la musica si abbassa con lei.')),
      C.reattach ? null : h('div', {},
        h('div.campo', {}, h('label', { for: 'cr-lang' }, 'Trascrivi le battute'),
          select('cr-lang', [['italian', 'In italiano'], ['english', 'In inglese'], ['', 'Riconosci la lingua da solo'], ['no', 'Non trascrivere, solo i tempi']], C.opts.lang, (v) => (C.opts.lang = v))),
        h('div.campo', {}, h('label', { for: 'cr-model' }, 'Precisione della trascrizione'),
          select('cr-model', [['Xenova/whisper-base', 'Veloce, circa 80 MB da scaricare'], ['Xenova/whisper-small', 'Più precisa, circa 250 MB e più lenta']], C.opts.model, (v) => (C.opts.model = v))),
        h('div.campo', {}, h('label', { for: 'cr-voci' }, 'Quanti personaggi parlano'),
          select('cr-voci', [['auto', 'Contali tu'], ['1', 'Uno'], ['2', 'Due'], ['3', 'Tre'], ['4', 'Quattro']], C.opts.voices, (v) => (C.opts.voices = v)))),
      h('div.azioni', {},
        h('button.btn-pieno', { type: 'button', onclick: analizza }, C.reattach ? 'Prepara la scena' : 'Analizza la scena'),
        h('button', { type: 'button', onclick: () => { C.file = null; render(1); } }, 'Cambia video')))),
    avvisoDiritti());
  return box;
}

function select(id, opts, value, onchange) {
  const s = h('select', { id, onchange: (e) => onchange(e.target.value) }, ...opts.map(([v, t]) => h('option', { value: v }, t)));
  s.value = value;
  return s;
}

function showRange() {
  const el = $('#cr-durata');
  if (!el) return;
  const d = (C.out ?? 0) - (C.in ?? 0);
  el.textContent = d > 0 ? `Durata: ${fmtTime(d)}${d > 600 ? '. Oltre i 10 minuti l’analisi può esaurire la memoria del browser.' : ''}` : 'La fine deve venire dopo l’inizio.';
  el.className = d > 0 && d <= 600 ? '' : 'errore';
}

const avvisoDiritti = () => h('p.avviso', {}, 'Puoi usare qualunque video per esercitarti per conto tuo. Un pack che contiene video o audio protetti però resta tuo: nel repository pubblico entrano solo scene con licenza libera. Il copione da solo si condivide sempre.');

function pick(file) {
  if (!file) return;
  if (C.url && C.file) URL.revokeObjectURL(C.url);
  C.file = file;
  C.url = URL.createObjectURL(file);
  if (!C.reattach) { C.title ||= file.name.replace(/\.[^.]+$/, '').replace(/[_.]+/g, ' '); C.in = null; C.out = null; }
  render(1);
}

/* ---------------- 2. l'analisi ---------------- */
const JOBS = [
  ['audio', 'Estraggo l’audio del pezzo'],
  ['sep', 'Separo le voci dalla colonna'],
  ['asr', 'Trascrivo le battute'],
  ['righe', 'Divido in battute e riconosco chi parla'],
];

function stepAnalisi() {
  return h('div.pannello', { style: { maxWidth: '760px' } },
    h('h3', {}, 'Sto analizzando la scena'),
    h('p.mut', {}, 'Puoi cambiare scheda, ma non chiudere questa pagina.'),
    h('ul.lavori', { id: 'cr-lavori' }, ...JOBS.map(([k, t]) => h('li', { 'data-k': k }, h('span.stato-l', {}, '·'), h('span', {}, t), h('span.mut', { class: 'mut nota' }), h('div.progresso', {}, h('i'))))),
    h('div.azioni', {}, h('button', { type: 'button', onclick: annulla }, 'Annulla')));
}

function job(k, state, note, p) {
  const li = document.querySelector(`#cr-lavori li[data-k="${k}"]`);
  if (!li) return;
  if (state) { li.className = state; li.querySelector('.stato-l').textContent = { 'in-corso': '›', fatto: '✓', errore: '!', saltato: '–' }[state] || '·'; }
  if (note != null) li.querySelector('.nota').textContent = note;
  if (p != null) li.querySelector('.progresso i').style.width = Math.round(p * 100) + '%';
}

function annulla() {
  for (const w of C.workers) w.terminate();
  C.workers = [];
  C.cancelled = true;
  render(1);
}

function runWorker(file, msg, transfer, onProgress) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL(file, import.meta.url), { type: 'module' });
    C.workers.push(w);
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') onProgress?.(m);
      else { w.terminate(); C.workers = C.workers.filter((x) => x !== w); m.type === 'done' ? resolve(m) : reject(new Error(m.message)); }
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'il worker non parte (serve un browser recente)')); };
    w.postMessage(msg, transfer);
  });
}

async function to16k(x) {
  const n = Math.ceil((x.length * 16000) / SR), ctx = new OfflineAudioContext(1, n, 16000);
  const b = ctx.createBuffer(1, x.length, SR);
  b.copyToChannel(x, 0);
  const s = ctx.createBufferSource();
  s.buffer = b; s.connect(ctx.destination); s.start();
  return (await ctx.startRendering()).getChannelData(0);
}

async function analizza() {
  const d = (C.out ?? 0) - (C.in ?? 0);
  if (!(d > 0.5)) return toast('Scegli un pezzo di almeno mezzo secondo.');
  C.cancelled = false;
  render(2);
  const warn = [];
  try {
    // 1. audio
    job('audio', 'in-corso', 'Leggo il file…', 0.1);
    const ab = await C.file.arrayBuffer();
    if (C.cancelled) return;
    let full;
    try { full = await new OfflineAudioContext(2, 1, SR).decodeAudioData(ab); }
    catch { throw new Error('non riesco a leggere l’audio di questo file. Prova a convertirlo in mp4 (H.264 + AAC).'); }
    const a = Math.floor(C.in * SR), b = Math.min(full.length, Math.floor(C.out * SR));
    if (b - a < SR * 0.5) throw new Error('il pezzo scelto è fuori dalla durata dell’audio');
    const L = full.getChannelData(0).slice(a, b), R = (full.numberOfChannels > 1 ? full.getChannelData(1) : full.getChannelData(0)).slice(a, b);
    full = null;
    const dur = L.length / SR;
    C.out = C.in + dur;
    job('audio', 'fatto', `${fmtSec(dur)} di audio`, 1);
    // 2. separazione
    let bedL = null, bedR = null;
    if (C.opts.sep === 'ia') {
      job('sep', 'in-corso', 'Preparo il modello…', 0);
      try {
        const r = await runWorker('./separatore.worker.js', { left: L.slice(), right: R.slice(), urls: MODELLO.map((u) => new URL(u, location.href).href) }, [], (m) => job('sep', null, m.note, m.phase === 'run' ? m.p : m.p * 0.3));
        bedL = r.bedL; bedR = r.bedR;
        job('sep', 'fatto', r.ep === 'webgpu' ? 'Fatto con la scheda video.' : 'Fatto.', 1);
      } catch (e) {
        if (C.cancelled) return;
        job('sep', 'errore', 'Non riuscita: ' + e.message + '. Continuo senza separare.', 1);
        warn.push('La separazione non è riuscita: la scena usa l’audio originale abbassato.');
      }
    } else job('sep', 'saltato', 'Scelto di non separare.', 1);
    if (C.cancelled) return;
    let voice = null;
    if (bedL) { voice = new Float32Array(L.length); for (let i = 0; i < L.length; i++) voice[i] = (L[i] - bedL[i] + R[i] - bedR[i]) / 2; }
    const ref = voice || mono([L, R]);
    const v16 = await to16k(ref);
    // 3. trascrizione
    let chunks = [], mode = 'word';
    if (C.reattach) job('asr', 'saltato', 'Le battute vengono dal pack.', 1);
    else if (C.opts.lang === 'no') job('asr', 'saltato', 'Solo i tempi: il testo lo scrivi tu.', 1);
    else {
      job('asr', 'in-corso', 'Preparo il modello…', 0);
      try {
        const r = await runWorker('./trascrittore.worker.js', { audio: v16, language: C.opts.lang || null, model: C.opts.model }, [], (m) => job('asr', null, m.note, m.phase === 'run' ? 0.5 + m.p * 0.5 : m.p * 0.5));
        chunks = r.chunks; mode = r.mode;
        job('asr', 'fatto', `${chunks.length} ${mode === 'word' ? 'parole' : 'frasi'} trascritte.`, 1);
      } catch (e) {
        if (C.cancelled) return;
        job('asr', 'errore', 'Non riuscita: ' + e.message + '. Metto solo i tempi.', 1);
        warn.push('La trascrizione non è riuscita: le battute hanno i tempi ma il testo va scritto a mano.');
      }
    }
    if (C.cancelled) return;
    // 4. battute e voci
    job('righe', 'in-corso', '', 0.3);
    const env = envelope(ref, SR);
    if (!C.reattach) {
      const lines = buildLines({ chunks, mode, env: voice || !chunks.length ? env : null, duration: dur });
      const prints = lines.map((l) => voicePrint(v16, 16000, l.start, l.end));
      const k = C.opts.voices === 'auto' ? guessVoiceCount(prints) : +C.opts.voices;
      const lab = clusterVoices(prints, k);
      const used = Math.max(1, ...lab.map((x) => x + 1));
      C.characters = Array.from({ length: used }, (_, i) => ({ id: 'voce-' + String.fromCharCode(97 + i), name: 'Voce ' + String.fromCharCode(65 + i), color: CHAR_COLORS[i % CHAR_COLORS.length] }));
      C.lines = lines.map((l, i) => ({ id: 'l' + String(i + 1).padStart(2, '0'), start: l.start, end: l.end, text: l.text, char: C.characters[lab[i] || 0].id, note: '' }));
      job('righe', 'fatto', `${C.lines.length} battute, ${used === 1 ? 'una voce' : used + ' voci'}.`, 1);
    } else job('righe', 'fatto', `${C.lines.length} battute dal pack.`, 1);
    const buf = (chs) => { const x = new AudioBuffer({ length: chs[0].length, numberOfChannels: chs.length, sampleRate: SR }); chs.forEach((c, i) => x.copyToChannel(c, i)); return x; };
    C.media = bedL ? { bed: buf([bedL, bedR]), voice: buf([voice]), mix: null } : { bed: null, voice: null, mix: buf([L, R]) };
    C.fresh = true;
    C.warn = warn;
    render(3);
  } catch (e) {
    if (C.cancelled) return;
    console.error(e);
    const li = document.querySelector('#cr-lavori li.in-corso');
    if (li) job(li.dataset.k, 'errore', e.message);
    toast('Analisi interrotta: ' + e.message, 8000);
    $('#v-crea .pannello')?.append(h('div.azioni', {}, h('button', { type: 'button', onclick: () => render(1) }, 'Torna al video')));
  }
}

/* ---------------- 3. il copione ---------------- */
let selLine = -1;
function scene() {
  return { media: C.media, takes: null, lines: C.lines, zones: [], mix: { bed: 1, orig: 1, voice: 1 }, duration: C.out - C.in };
}

function stepCopione() {
  const wrap = h('div');
  if (C.warn?.length) for (const w of C.warn) wrap.append(h('p.avviso.rosso', {}, w));
  const video = h('video', { id: 'cr-video', src: C.url || '', playsinline: true, muted: true, preload: 'auto' });
  video.addEventListener('loadedmetadata', () => { try { video.currentTime = C.in || 0; } catch { /* */ } }, { once: true });
  const meta = h('div.pannello', { style: { marginBottom: '1rem' } },
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: '0 1rem' } },
      h('div.campo', {}, h('label', { for: 'cr-t' }, 'Titolo'), h('input', { type: 'text', id: 'cr-t', value: C.title || '', oninput: (e) => (C.title = e.target.value) })),
      h('div.campo', {}, h('label', { for: 'cr-l' }, 'Licenza del video'), h('input', { type: 'text', id: 'cr-l', value: C.license || '', placeholder: 'es. CC BY 4.0, oppure «uso personale»', oninput: (e) => (C.license = e.target.value) })),
      h('div.campo', {}, h('label', { for: 'cr-c' }, 'Crediti'), h('input', { type: 'text', id: 'cr-c', value: C.credits || '', placeholder: 'Titolo originale, autori, fonte', oninput: (e) => (C.credits = e.target.value) }))));
  const left = h('div', {},
    h('div.sala', { style: { padding: '.6rem' } }, h('div.schermo', {}, video, h('div.tc', { id: 'cr-tc' }, '00:00,0'))),
    h('div.riga', { style: { margin: '.6rem 0 1rem' } },
      h('button', { type: 'button', onclick: () => playFrom(0) }, 'Guarda tutta la scena'),
      h('button', { type: 'button', onclick: () => engine.stop() }, 'Ferma'),
      h('button', { type: 'button', onclick: addLine }, 'Aggiungi una battuta qui')),
    h('div.pannello', {}, h('h3', {}, 'Personaggi'), h('div.personaggi', { id: 'cr-pers' }), h('button.btn-piccolo', { type: 'button', style: { marginTop: '.6rem' }, onclick: addChar }, 'Aggiungi un personaggio')));
  const right = h('div', {}, h('div.sezione-testa', { style: { marginBottom: '.5rem' } }, h('h3', { style: { margin: 0 } }, 'Battute'), h('span.mut', { id: 'cr-n' })), h('div.righe-copione', { id: 'cr-righe' }));
  wrap.append(meta, h('div.revisione', {}, left, right),
    h('div.pannello', { style: { marginTop: '1rem' } },
      h('p.mut', { style: { fontSize: '.95rem' } }, 'Segni utili nel testo: «/» pausa breve, «//» pausa lunga, tra parentesi le indicazioni, per esempio (RIDE) o (FIATO). Le note IC, FC e DS dicono se la bocca si vede.'),
      h('div.azioni', {},
        h('button.btn-pieno', { type: 'button', onclick: () => salva(true) }, 'Salva e doppia'),
        h('button', { type: 'button', onclick: () => salva(false) }, 'Salva'),
        h('button', { type: 'button', onclick: () => salva(false, true) }, 'Salva ed esporta il pack'),
        h('span.mut', { id: 'cr-salva' }))));
  setTimeout(() => { renderChars(); renderRows(); }, 0);
  return wrap;
}

function playFrom(t, to) {
  const v = $('#cr-video');
  engine.play({ scene: scene(), from: Math.max(0, t), to: to ?? C.out - C.in, video: C.url ? v : null, videoOffset: C.in || 0, onTime: (x) => { const tc = $('#cr-tc'); if (tc) tc.textContent = fmtTime(x); } });
}

function renderChars() {
  const box = $('#cr-pers');
  if (!box) return;
  box.innerHTML = '';
  for (const c of C.characters) {
    const n = C.lines.filter((l) => l.char === c.id).length;
    box.append(h('div.riga', {},
      h('input', { type: 'color', value: c.color, 'aria-label': 'Colore di ' + c.name, oninput: (e) => { c.color = e.target.value; renderRows(); } }),
      h('input', { type: 'text', value: c.name, 'aria-label': 'Nome del personaggio', onchange: (e) => { c.name = e.target.value.trim() || c.name; renderRows(); } }),
      h('span.mut', { style: { minWidth: '5.5em' } }, n === 1 ? '1 battuta' : `${n} battute`),
      C.characters.length > 1 ? h('button.btn-piccolo', { type: 'button', onclick: () => {
        const other = C.characters.find((x) => x !== c);
        for (const l of C.lines) if (l.char === c.id) l.char = other.id;
        C.characters = C.characters.filter((x) => x !== c);
        renderChars(); renderRows();
      } }, n ? 'Unisci al primo' : 'Togli') : null));
  }
}

function addChar() {
  const i = C.characters.length;
  C.characters.push({ id: uid('p-'), name: 'Voce ' + String.fromCharCode(65 + i), color: CHAR_COLORS[i % CHAR_COLORS.length] });
  renderChars(); renderRows();
}

function renderRows() {
  const box = $('#cr-righe');
  if (!box) return;
  box.innerHTML = '';
  $('#cr-n').textContent = C.lines.length === 1 ? '1 battuta' : `${C.lines.length} battute`;
  C.lines.sort((a, b) => a.start - b.start);
  C.lines.forEach((l, i) => {
    const c = C.characters.find((x) => x.id === l.char) || C.characters[0];
    const num = (k) => h('input', { type: 'number', step: '0.05', min: '0', value: l[k].toFixed(2), 'aria-label': k === 'start' ? 'Inizio in secondi' : 'Fine in secondi', onchange: (e) => { l[k] = Math.max(0, +e.target.value); if (l.end <= l.start) l.end = l.start + 0.3; renderRows(); } });
    const row = h('div.rc', { class: 'rc' + (i === selLine ? ' sel' : ''), style: { '--c': c?.color || '#666' } },
      h('div.riga', {},
        h('button.btn-piccolo', { type: 'button', 'aria-label': `Ascolta la battuta ${i + 1}`, onclick: () => { selLine = i; playFrom(l.start - 0.3, l.end + 0.3); markSel(); } }, 'Ascolta'),
        num('start'), num('end'),
        h('span.mut', { style: { fontFamily: 'var(--f-script)', fontSize: '.85rem' } }, fmtSec(l.end - l.start)),
        selectOf(C.characters.map((x) => [x.id, x.name]), l.char, (v) => { l.char = v; renderRows(); renderChars(); }, 'Personaggio'),
        selectOf(NOTE.map((n) => [n, n || 'nota']), l.note || '', (v) => (l.note = v), 'Nota di campo'),
        h('span', { style: { flex: 1 } }),
        h('button.btn-piccolo', { type: 'button', onclick: () => { C.lines.splice(i, 1); renderRows(); renderChars(); } }, 'Elimina')),
      h('textarea', { rows: 2, 'aria-label': `Testo della battuta ${i + 1}`, placeholder: 'Scrivi la battuta…', oninput: (e) => (l.text = e.target.value) }, l.text));
    row.addEventListener('focusin', () => { if (selLine !== i) { selLine = i; markSel(); const v = $('#cr-video'); if (C.url) { try { v.currentTime = l.start + (C.in || 0); } catch { /* */ } } } });
    box.append(row);
  });
  if (!C.lines.length) box.append(h('p.vuoto', {}, 'Nessuna battuta trovata. Aggiungile dal video: porta il video al punto giusto e premi «Aggiungi una battuta qui».'));
}

function markSel() { document.querySelectorAll('#cr-righe .rc').forEach((r, i) => r.classList.toggle('sel', i === selLine)); }

function selectOf(opts, value, onchange, label) {
  const s = h('select', { 'aria-label': label, onchange: (e) => onchange(e.target.value) }, ...opts.map(([v, t]) => h('option', { value: v }, t)));
  s.value = value;
  return s;
}

function addLine() {
  const v = $('#cr-video');
  const t = Math.max(0, (C.url ? v.currentTime : 0) - (C.in || 0));
  C.lines.push({ id: uid('l'), start: +t.toFixed(2), end: +Math.min(C.out - C.in, t + 1.5).toFixed(2), char: C.characters[0]?.id || 'voce-a', text: '', note: '' });
  if (!C.characters.length) C.characters.push({ id: 'voce-a', name: 'Voce A', color: CHAR_COLORS[0] });
  renderRows();
  selLine = C.lines.findIndex((l) => l.start === +t.toFixed(2));
  markSel();
}

async function poster() {
  const v = $('#cr-video');
  if (!C.url || !v.videoWidth) return null;
  const at = (C.lines[0]?.start ?? 0) + (C.in || 0) + 0.2;
  try {
    v.currentTime = at;
    await new Promise((r) => { v.onseeked = r; setTimeout(r, 1500); });
    const w = Math.min(720, v.videoWidth), hh = Math.round((w * v.videoHeight) / v.videoWidth);
    const c = h('canvas', { width: w, height: hh });
    c.getContext('2d').drawImage(v, 0, 0, w, hh);
    return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
  } catch { return null; }
}

async function salva(apri, esporta) {
  const msg = $('#cr-salva');
  const bad = C.lines.find((l) => !(l.end > l.start));
  if (bad) return toast('Una battuta finisce prima di cominciare: controlla i tempi.');
  msg.textContent = 'Salvo…';
  engine.stop();
  const p = C.project || { id: uid('s-'), createdAt: Date.now(), takes: {}, zones: [], mix: { bed: 1, orig: 1, voice: 1 }, role: null, language: 'it' };
  Object.assign(p, {
    title: (C.title || 'Scena senza titolo').trim(), credits: C.credits || '', license: C.license || '', summary: C.summary || '',
    duration: +(C.out - C.in).toFixed(3), videoOffset: +(C.in || 0).toFixed(3),
    characters: C.characters, lines: C.lines.map(({ id, start, end, char, note, text, original }) => ({ id, start, end, char, note, text, original })),
  });
  if (C.project?.builtin) delete p.builtin;
  p.edited = true;
  if (C.fresh) {
    const keys = { ...(p.mediaKeys || {}) };
    const put = async (kind, blob) => { if (!blob) return; const k = p.id + ':' + kind; await db.put('media', k, blob); keys[kind] = k; };
    msg.textContent = 'Salvo il video e le tracce…';
    if (C.file) await put('video', C.file);
    const wav = (b) => new Blob([encodeWav(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), b.sampleRate)], { type: 'audio/wav' });
    for (const k of ['bed', 'voice', 'mix']) { if (C.media[k]) await put(k, wav(C.media[k])); else if (keys[k]) { await db.del('media', keys[k]); delete keys[k]; } }
    const pst = await poster();
    if (pst) await put('poster', pst);
    p.mediaKeys = keys;
    p.mediaStamp = Date.now();
    forgetMedia(p.id);
    C.fresh = false;
  }
  await saveProject(p);
  C.project = p; C.editId = p.id; C.reattach = false;
  msg.textContent = 'Salvata tra le tue scene.';
  if (esporta) download(await exportPack(p), slug(p.title) + '.doppiando.zip');
  if (apri) nav('#leggio/' + p.id);
}
