// Doppiando — il leggio: ascolta, incidi, confronta. Una battuta alla volta, di fila, o tutta la scena in un colpo solo.
import { $, h, toast, drawGrade, drawCompare, isTyping } from './ui.js';
import { engine, settings, saveSettings } from './audio.js';
import { apriProiezione } from './proiezione.js';
import { loadMedia, liveScene, lineWords, activeTake, cacheTake, takeBuffer, loadProject } from './pack.js';
import { saveProject, saveTake, db, uid } from './store.js';
import { envelope, pitchTrack, resample, compareTake, takeNotes, fmtTime, fmtSec, HOP } from './dsp.js';
import { PRESETS } from './fx.js';

const S = { project: null, media: null, scene: null, idx: 0, busy: null, analysis: new Map(), opened: null, intention: null, proposta: new Map(), provino: null, run: null, fila: false };

// indicazioni del direttore per rifare la battuta in un altro modo
const INTENZIONI = [
  ['più sottovoce', 'come se qualcuno dormisse nella stanza accanto.'],
  ['con rabbia trattenuta', 'non urlare: stringi, la rabbia resta dentro.'],
  ['con un sorriso', 'il sorriso si deve sentire, non vedere.'],
  ['con stanchezza', 'sono le tre di notte e non ne puoi più.'],
  ['con paura', 'qualcuno potrebbe sentirti.'],
  ['con ironia', 'non credi a una parola di quello che dici.'],
  ['più in fretta', 'stessa bocca, meno pause tra le parole.'],
  ['con più peso', 'ogni parola costa fatica.'],
  ['più vicino al microfono', 'intima, quasi all’orecchio di chi ascolta.'],
  ['proiettando la voce', 'come se l’altro fosse in fondo a una sala, senza urlare.'],
];
const MAX_TAKES = 3;

// i tre modi di incidere
const MODI = {
  una: ['Battuta per battuta', 'Una battuta, poi ti fermi: riascolti, rifai, vai avanti.'],
  fila: ['Di fila', 'Finita una battuta parte subito la successiva. Ti fermi quando vuoi.'],
  scena: ['Tutta la scena', 'La scena scorre senza interruzioni dalla battuta scelta e tu doppi dal vivo. Ogni battuta diventa un take a parte.'],
};
let onNavigate = () => {};
export const leggioState = S;

export function initLeggio({ navigate }) {
  onNavigate = navigate;
  $('#l-esci').onclick = () => { stopAll(); navigate('#scene'); };
  $('#l-regia').onclick = () => { stopAll(); navigate('#regia/' + S.project.id); };
  $('#l-copione-b').onclick = () => { stopAll(); navigate('#crea/' + S.project.id); };
  $('#l-guarda').onclick = () => guarda(false);
  $('#b-finqui').onclick = () => guarda(true);
  for (const [k, [nome]] of Object.entries(MODI)) {
    $('#l-modi').append(h('button', { type: 'button', 'data-modo': k, onclick: () => { settings.modo = k; saveSettings(); renderModo(); } }, nome));
  }
  renderModo();
  $('#b-ascolta').onclick = ascolta;
  $('#b-incidi').onclick = incidi;
  $('#b-take').onclick = () => playTake();
  $('#b-prec').onclick = () => step(-1);
  $('#b-succ').onclick = () => step(1);
  $('#c-orig').onclick = () => soloOrig();
  $('#c-tu').onclick = () => soloTu();
  $('#c-alterna').onclick = async () => { if (await soloOrig()) await soloTu(); };
  $('#c-scena').onclick = () => playTake();
  $('#c-proposta-b').onclick = () => { S.intention = S.proposta.get(line().id); incidi(); };
  $('#c-proposta-altra').onclick = () => { S.proposta.set(line().id, nextIntention(S.proposta.get(line().id))); renderProposta(); };
  $('#c-parole').onclick = checkWords;
  $('#l-provino').onclick = () => (S.provino ? endProvino(false) : startProvino());
  $('#c-prima').onclick = () => nudge(-0.05);
  $('#c-dopo').onclick = () => nudge(0.05);
  $('#l-ruolo').onchange = async (e) => { S.project.role = e.target.value || null; await persist(); renderHead(); select(firstOpen()); };
  const sel = $('#c-effetto');
  sel.append(h('option', { value: '' }, 'Nessun effetto'), ...PRESETS.map((p) => h('option', { value: p.id }, p.name)));
  sel.onchange = () => setLineEffect(sel.value);
  $('#l-anello').addEventListener('click', (e) => {
    const b = e.target.closest('.b');
    if (b && !S.busy) select(+b.dataset.i);
  });
  engine.onLevel = (p) => { const bar = $('#l-livello'); if (bar) { bar.style.width = Math.min(100, p * 110) + '%'; bar.style.background = p > 0.95 ? 'var(--rosso)' : '#5bbf7f'; } };
  document.addEventListener('keydown', (e) => {
    if (!$('#v-leggio').classList.contains('on') || document.querySelector('dialog[open]') || isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === ' ' ) { e.preventDefault(); incidi(); }
    else if (k === 'a') ascolta();
    else if (k === 't') playTake();
    else if (k === 'v') guarda(true);
    else if (k === 'arrowright') step(1);
    else if (k === 'arrowleft') step(-1);
    else if (k === 'escape') stopAll();
  });
  window.addEventListener('resize', () => { if (S.project && $('#v-leggio').classList.contains('on')) drawWave(); });
}

/* ---------------- apertura ---------------- */
export async function openLeggio(id, lineId) {
  stopAll();
  const project = await loadProject(id);
  if (!project) { toast('Questa scena non c’è più in questo browser.'); onNavigate('#scene'); return; }
  S.project = project;
  $('#l-titolo').textContent = project.title;
  status('Carico la scena…');
  const video = $('#l-video');
  try {
    S.media = await loadMedia(project, (k) => status(k === 'bed' ? 'Carico la colonna…' : k === 'voice' ? 'Carico la voce originale…' : 'Carico l’audio…'));
  } catch (e) {
    console.error(e);
    status('Non riesco a caricare questa scena: ' + e.message);
    return;
  }
  if (S.opened !== project.id + project.mediaStamp) {
    video.removeAttribute('src');
    if (S.media.video) { video.src = S.media.video; video.load(); }
    S.opened = project.id + project.mediaStamp;
  }
  video.hidden = !S.media.video;
  $('#l-novideo').hidden = !!S.media.video;
  $('#l-copione-b').hidden = !!project.builtin || !!project.catalogo;
  // se il microfono è già stato concesso lo apro adesso: al primo «Incidi» non si aspetta
  navigator.permissions?.query({ name: 'microphone' }).then((r) => { if (r.state === 'granted') engine.openMic().catch(() => {}); }).catch(() => {});
  S.scene = await liveScene(project, S.media);
  S.analysis.clear();
  renderRole();
  renderHead();
  renderAnello();
  const i = lineId ? project.lines.findIndex((l) => l.id === lineId) : firstOpen();
  select(Math.max(0, i));
}

const myLines = () => S.project.lines.map((l, i) => ({ l, i })).filter(({ l }) => !S.project.role || l.char === S.project.role);
function firstOpen() {
  const mine = myLines();
  return (mine.find(({ l }) => !activeTake(S.project, l.id)) || mine[0] || { i: 0 }).i;
}
const line = () => S.project.lines[S.idx];
const charOf = (l) => S.project.characters.find((c) => c.id === l.char) || { name: '?', color: '#555' };

function renderRole() {
  const sel = $('#l-ruolo');
  sel.innerHTML = '';
  sel.append(h('option', { value: '' }, 'Doppi tutti i personaggi'));
  for (const c of S.project.characters) sel.append(h('option', { value: c.id }, 'Doppi solo ' + c.name));
  sel.value = S.project.role || '';
}

function renderHead() {
  const mine = myLines(), pos = mine.findIndex(({ i }) => i === S.idx);
  $('#l-cont').textContent = pos >= 0 ? `Battuta ${pos + 1} di ${mine.length}` : `Battuta di ${charOf(line()).name}`;
  const t = $('#l-tacche');
  t.innerHTML = '';
  for (const { l, i } of mine) t.append(h('i', { class: (activeTake(S.project, l.id) ? 'fatta ' : '') + (i === S.idx ? 'qui' : '') }));
  const done = mine.filter(({ l }) => activeTake(S.project, l.id)).length;
  $('#l-salvato').textContent = done ? (done === 1 ? 'Una incisa, salvata qui' : `${done} incise, salvate qui`) : '';
  $('#l-salvato').className = 'salvato' + (done ? ' si' : '');
}

function renderAnello() {
  const a = $('#l-anello'), d = S.project.duration;
  a.innerHTML = '';
  S.project.lines.forEach((l, i) => {
    const c = charOf(l);
    a.append(h('button.b', {
      type: 'button', 'data-i': i, title: `${c.name}: ${l.text}`, 'aria-label': `Battuta ${i + 1}, ${c.name}`,
      class: 'b' + (activeTake(S.project, l.id) ? ' incisa' : '') + (i === S.idx ? ' sel' : ''),
      style: { left: (l.start / d) * 100 + '%', width: ((l.end - l.start) / d) * 100 + '%', '--c': c.color },
    }));
  });
  a.append(h('div.t', { id: 'l-anello-t' }), h('span.ora', {}, fmtTime(d, 0)));
  const leg = $('#l-anello-legenda');
  leg.innerHTML = '';
  for (const c of S.project.characters) leg.append(h('span', { style: { '--c': c.color } }, h('i'), c.name));
  leg.append(h('span', {}, 'I blocchi pieni hanno già un take.'));
}

/* ---------------- la battuta ---------------- */
function select(i) {
  stopAll();
  mostra(i);
  const l = line(), v = $('#l-video');
  if (S.media.video) { try { v.currentTime = Math.max(0, l.start - settings.preroll) + (S.project.videoOffset || 0); } catch { /* */ } }
  $('#l-tc').textContent = fmtTime(l.start);
  status(activeTake(S.project, l.id) ? 'Hai già un take: riascoltalo, confrontalo o rifallo.' : 'Ascolta l’originale, poi premi Incidi.');
}

/** Cambia la battuta sul leggio senza toccare quello che sta suonando. */
function mostra(i) {
  S.idx = Math.max(0, Math.min(S.project.lines.length - 1, i));
  const l = line(), c = charOf(l);
  $('#l-copione').style.setProperty('--c', c.color);
  $('#l-cp-chi').textContent = c.name;
  $('#l-cp-nota').textContent = l.note ? `(${l.note})` : '';
  $('#l-cp-durata').textContent = fmtSec(l.end - l.start);
  $('#l-chi').textContent = c.name;
  $('#l-chi').style.setProperty('--c', c.color);
  $('#l-orig').textContent = l.original ? 'Originale: ' + l.original : '';
  $('#l-dir').hidden = !l.dir;
  $('#l-dir').textContent = l.dir ? 'Il direttore: ' + l.dir : '';
  $('#c-parole-note').innerHTML = '';
  $('#c-parole-stato').textContent = '';
  renderWords();
  renderHead();
  renderAnello();
  renderTake();
  const z = S.project.zones.find((z) => z.line === l.id);
  $('#c-effetto').value = z?.preset || '';
  effectHint();
  $('#c-cuffie').hidden = !(settings.guide > 0);
}

function renderModo() {
  for (const b of $('#l-modi').children) b.setAttribute('aria-pressed', String(b.dataset.modo === settings.modo));
  $('#l-modo-hint').textContent = MODI[settings.modo][1];
  if (!S.busy) $('#b-incidi-t').textContent = settings.modo === 'una' ? 'Incidi' : settings.modo === 'fila' ? 'Incidi di fila' : 'Incidi la scena';
}

function renderWords() {
  const p = $('#l-battuta');
  p.innerHTML = '';
  const words = lineWords(line(), S.media);
  words.forEach((w, i) => {
    p.append(h('span', { class: w.stage ? 'p scena-ind' : 'p', 'data-k': i }, w.w));
    if (w.pause) p.append(' ', h('span.pausa', { 'aria-hidden': 'true' }, w.pause > 1 ? '//' : '/'));
    p.append(' ');
  });
  if (!words.length) p.append(h('span.mut', {}, 'Battuta senza testo: scrivila nel laboratorio.'));
}

function karaoke(t) {
  const words = lineWords(line(), S.media), spans = $('#l-battuta').querySelectorAll('.p');
  spans.forEach((s, i) => {
    const w = words[i];
    if (!w) return;
    s.classList.toggle('passata', t > w.t1);
    s.classList.toggle('ora', t >= w.t0 && t <= w.t1);
  });
}

/* ---------------- analisi del take ---------------- */
function analysisFor(l) {
  const tk = activeTake(S.project, l.id);
  const from = Math.max(0, l.start - 0.6), to = Math.min(S.project.duration, l.end + Math.max(0.6, settings.tail));
  const n = Math.max(1, Math.round((to - from) / HOP));
  const key = l.id + '|' + (tk ? tk.id + '|' + (tk.nudge || 0) : '-') + '|' + l.start + '|' + l.end;
  if (S.analysis.has(key)) return S.analysis.get(key);
  const o = S.media.voiceEnv, a0 = Math.round(from / HOP);
  const origEnv = o ? o.slice(a0, a0 + n) : null;
  let origPitch = null;
  if (S.media.voice16) origPitch = pitchTrack(S.media.voice16.subarray(Math.round(from * 16000), Math.round(to * 16000)), 16000);
  const res = { from, to, origEnv, origPitch, takeEnv: null, takePitch: null, m: null };
  const buf = tk && S.scene.takes.get(l.id);
  if (buf) {
    const data = buf.buffer.getChannelData(0), sr = buf.buffer.sampleRate;
    const env = envelope(data, sr), shift = Math.round((tk.offset + (tk.nudge || 0) - from) / HOP);
    res.takeEnv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const j = i - shift; if (j >= 0 && j < env.length) res.takeEnv[i] = env[j]; }
    const p = pitchTrack(resample(data, sr, 16000), 16000);
    res.takePitch = new Float32Array(n);
    for (let i = 0; i < n; i++) { const j = i - shift; if (j >= 0 && j < p.length) res.takePitch[i] = p[j]; }
    res.m = compareTake({ orig: res.origEnv, take: res.takeEnv, from, line: l, origPitch: res.origPitch, takePitch: res.takePitch });
  }
  S.analysis.set(key, res);
  return res;
}

function drawWave(playhead, live, liveEnv) {
  const l = line(), a = analysisFor(l);
  const hide = !!S.provino;
  drawCompare($('#l-onda'), { from: a.from, to: a.to, line: l, origEnv: a.origEnv, takeEnv: hide ? null : liveEnv || a.takeEnv, origPitch: a.origPitch, takePitch: hide || liveEnv ? null : a.takePitch, playhead, live });
}

function renderTake() {
  const l = line(), tk = activeTake(S.project, l.id), a = analysisFor(l);
  const notes = $('#l-note');
  notes.innerHTML = '';
  if (S.provino) notes.append(h('li.vuota', {}, tk ? 'Take registrato. Le note arrivano alla fine del provino.' : 'Provino: ascolta una volta, poi incidi. Hai due tentativi.'));
  else if (a.m) for (const n of takeNotes(a.m)) notes.append(h('li', { class: n.kind }, n.text));
  else notes.append(h('li.vuota', {}, 'Qui compaiono le correzioni a matita dopo il primo take.'));
  drawGrade($('#l-voto'), a.m && !S.provino ? a.m.score : null, 'sincronismo');
  renderProposta();
  $('#b-take').disabled = !tk;
  $('#b-take-s').textContent = tk ? 'Tasto T' : 'Ancora nessun take';
  for (const id of ['#c-tu', '#c-alterna', '#c-scena', '#c-prima', '#c-dopo']) $(id).disabled = !tk;
  $('#c-orig').disabled = !(S.media.voice || S.media.mix);
  $('#c-sposta').textContent = tk && tk.nudge ? `spostato di ${tk.nudge > 0 ? '+' : ''}${tk.nudge.toFixed(2).replace('.', ',')} s` : '';
  const list = $('#c-take');
  list.innerHTML = '';
  const all = S.project.takes[l.id]?.list || [];
  all.forEach((t, i) => {
    const on = t.id === S.project.takes[l.id].active;
    list.append(h('li', { class: on ? 'att' : '' },
      h('span.num', {}, `Take ${i + 1}`),
      t.intention ? h('span.mut', { style: { fontSize: '.85rem' } }, t.intention) : null,
      t.from === 'coppia' ? h('span.mut', { style: { fontSize: '.85rem' } }, 'dall’altra persona') : null,
      h('span.pt', {}, t.score != null && !S.provino ? String(t.score) : ''),
      on ? h('span.mut', {}, 'in uso') : h('button.btn-piccolo', { type: 'button', onclick: () => useTake(t.id) }, 'Usa questo'),
      h('span', { style: { flex: 1 } }),
      h('button.btn-piccolo', { type: 'button', onclick: () => deleteTake(t.id), 'aria-label': `Elimina il take ${i + 1}` }, 'Elimina')));
  });
  if (!all.length) list.append(h('li.mut', {}, 'Nessun take per questa battuta.'));
  drawWave();
}

/* ---------------- azioni ---------------- */
function status(s) { $('#l-stato').textContent = s; }
function setBusy(kind) {
  S.busy = kind;
  $('#sala').classList.toggle('incisione', kind === 'rec');
  $('#b-incidi').classList.toggle('attivo', kind === 'rec');
  $('#b-incidi-s').textContent = kind === 'rec' ? 'Barra spaziatrice per fermare' : 'Barra spaziatrice';
  for (const id of ['#b-ascolta', '#b-take', '#b-prec', '#b-succ', '#l-ruolo', '#b-finqui', '#l-guarda', '#l-provino']) $(id).disabled = kind === 'rec';
  for (const b of $('#l-modi').children) b.disabled = kind === 'rec';
  if (kind === 'rec') $('#b-incidi-t').textContent = 'Ferma';
  else { renderModo(); $('#l-rec').hidden = true; $('#l-lancio').hidden = true; }
  if (!kind) renderTake();
}

export function stopAll() { S.fila = false; engine.stop(); }

function tick(t, mode) {
  if (mode === 'rec' && S.run?.length > 1) {
    // scena intera: il copione passa da solo alla battuta che arriva
    const cur = S.run.find((l) => l.end + 0.25 > t) || S.run.at(-1);
    if (cur.id !== line().id) mostra(S.project.lines.indexOf(cur));
  }
  const l = line();
  $('#l-tc').textContent = fmtTime(Math.max(0, t));
  const at = $('#l-anello-t');
  if (at) at.style.left = (Math.max(0, t) / S.project.duration) * 100 + '%';
  if (settings.karaoke) karaoke(t);
  if (mode === 'rec') {
    // il lancio: una riga che attraversa lo schermo e arriva in fondo nell'istante dell'attacco
    const left = l.start - t, lead = Math.min(settings.preroll, 1.2), el = $('#l-lancio');
    const su = left > 0 && left <= lead;
    el.hidden = !(su || (left <= 0 && left > -0.12));
    el.classList.toggle('via', left <= 0);
    if (su) el.firstElementChild.style.left = (1 - left / lead) * 100 + '%';
    const dentro = t >= l.start && t <= l.end + settings.tail;
    $('#l-rec').hidden = false;
    $('#l-rec').classList.toggle('pronto', !dentro);
    $('#l-rec span').textContent = dentro ? fmtSec(t - l.start) : 'pronto';
  }
  drawWave(t, mode === 'rec');
}

async function listenRange(from, to, opts = {}) {
  if (S.busy === 'rec') return false;
  stopAll();
  setBusy('play');
  return new Promise((resolve) => {
    engine.play({
      scene: S.scene, from, to, video: S.media.video ? $('#l-video') : null, videoOffset: S.project.videoOffset || 0,
      onTime: (t) => tick(t, 'play'),
      onEnd: (ended) => { setBusy(null); karaoke(-1); resolve(ended); },
      ...opts,
    }).catch((e) => { setBusy(null); status(e.message); resolve(false); });
  });
}

function ascolta() {
  const l = line();
  if (S.busy === 'play') return stopAll();
  if (S.provino) {
    if (S.provino.ascolti.has(l.id)) { status('Nel provino l’originale si ascolta una volta sola.'); return; }
    S.provino.ascolti.add(l.id);
  }
  status('Ascolta come la dice l’originale.');
  return listenRange(Math.max(0, l.start - 1), Math.min(S.project.duration, l.end + 0.5), { withTakes: false, replaced: new Set() });
}

function playTake() {
  const l = line();
  if (!activeTake(S.project, l.id)) return;
  if (S.busy === 'play') return stopAll();
  status('Il tuo take sulla scena.');
  return listenRange(Math.max(0, l.start - 1), Math.min(S.project.duration, l.end + 0.8), { replaced: new Set(S.scene.takes.keys()) });
}

function soloOrig() {
  const l = line();
  status('Solo la voce originale.');
  return listenRange(Math.max(0, l.start - 0.3), l.end + 0.4, { withTakes: false, replaced: new Set(), mix: { bed: S.media.bed ? 0 : 1, orig: 1, voice: 0 } });
}

function soloTu() {
  const l = line();
  status('Solo la tua voce.');
  return listenRange(Math.max(0, l.start - 0.3), l.end + 0.5, { replaced: new Set(S.scene.takes.keys()), mix: { bed: 0, orig: 0, voice: 1 } });
}

/** Le battute i cui originali restano muti in cuffia, e le voci dell'altra persona nelle scene in coppia. */
function cuffia() {
  const mie = new Set(myLines().map(({ l }) => l.id));
  const mute = settings.altri ? mie : new Set(S.project.lines.map((l) => l.id));
  const takes = new Map();
  for (const l of S.project.lines) {
    if (mie.has(l.id) || activeTake(S.project, l.id)?.from !== 'coppia') continue;
    const tk = S.scene.takes.get(l.id);
    if (tk) { takes.set(l.id, tk); mute.add(l.id); }
  }
  return { mute, takes };
}

const completa = () => { const m = myLines(); return m.length > 0 && m.every(({ l }) => activeTake(S.project, l.id)); };

async function incidi() {
  if (S.busy === 'rec') { S.fila = false; engine.stop(); return; }
  if (S.fila) { S.fila = false; status('Fermo qui. Riparti quando vuoi.'); return; } // tra una battuta e l'altra
  if (S.busy) stopAll();
  const modo = S.provino ? 'una' : settings.modo;
  const l0 = line();
  if (S.provino && (S.provino.prove.get(l0.id) || 0) >= 2) { status('Due tentativi fatti su questa battuta: passa alla successiva.'); return; }
  const mie = myLines();
  if (S.project.role && l0.char !== S.project.role) { const n = mie.find(({ i }) => i > S.idx) || mie[0]; if (n) mostra(n.i); }
  const prima = completa();
  S.fila = modo === 'fila';
  let esito = 'ok';
  do {
    const l = line();
    S.run = modo === 'scena' ? mie.filter(({ i }) => i >= S.idx).map(({ l: x }) => x) : [l];
    esito = await incidiBattute(S.run);
    S.run = null;
    if (esito !== 'ok' || !S.fila) break;
    // di fila: la prossima ancora da incidere; se le hai già tutte, quella dopo
    const da = S.idx, dopo = mie.filter(({ i }) => i > da);
    const next = dopo.find(({ l: x }) => !activeTake(S.project, x.id)) || (prima ? dopo[0] : null);
    if (!next) break;
    mostra(next.i);
    status('Pronto per la prossima…');
    await new Promise((r) => setTimeout(r, 250));
  } while (S.fila);
  S.fila = false;
  if (S.busy) setBusy(null);
  if (esito === 'errore') return;
  if (S.provino) {
    if (myLines().every(({ l: x }) => S.provino.prove.get(x.id))) return endProvino(true);
    return;
  }
  if (!prima && completa()) return guarda(false, true);
  if (modo === 'scena' && esito === 'ok') return guarda(false);
  if (modo === 'una' && esito === 'ok' && settings.riascolta) playTake();
}

async function incidiBattute(lines) {
  setBusy('rec');
  status(lines.length > 1 ? 'La scena scorre: doppia ogni battuta quando arriva.' : 'Attento all’attacco: parti quando la riga arriva in fondo.');
  let res;
  try {
    const { mute, takes } = cuffia();
    for (const l of lines) mute.add(l.id);
    res = await engine.record({
      scene: S.scene, lines, mute, takes, video: S.media.video ? $('#l-video') : null, videoOffset: S.project.videoOffset || 0,
      onTime: (t) => tick(t, 'rec'),
    });
  } catch (e) {
    setBusy(null);
    status(e.message);
    toast(e.message, 7000);
    return 'errore';
  }
  // nella scena intera le battute rimaste mute non diventano take vuoti
  const buoni = lines.length > 1 ? res.takes.filter((t) => t.peak > 0.02) : res.takes;
  if (!buoni.length) { setBusy(null); status(res.complete ? 'Non ho sentito niente: controlla il microfono.' : 'Fermato prima della battuta: niente take.'); return res.complete ? 'ok' : 'fermo'; }
  for (const r of buoni) {
    const id = uid('t-');
    await saveTake(id, r.data, r.sr);
    cacheTake(id, r.data, r.sr);
    const slot = (S.project.takes[r.line] ||= { active: null, list: [] });
    slot.list.push({ id, at: Date.now(), offset: +r.offset.toFixed(4), sr: r.sr, len: r.data.length, nudge: 0, intention: S.intention || undefined, provino: S.provino ? S.provino.id : undefined });
    slot.active = id;
    while (slot.list.length > MAX_TAKES) { const old = slot.list.shift(); await db.del('takes', old.id); }
    if (S.provino) S.provino.prove.set(r.line, (S.provino.prove.get(r.line) || 0) + 1);
    if (S.intention) S.proposta.delete(r.line);
  }
  S.intention = null;
  await refreshTakes();
  for (const r of buoni) {
    const l = S.project.lines.find((x) => x.id === r.line);
    S.project.takes[r.line].list.at(-1).score = analysisFor(l).m?.score ?? null;
  }
  await persist();
  setBusy(null);
  renderHead(); renderAnello();
  const saltate = lines.length - buoni.length;
  status(S.provino ? 'Fatto. Passa alla successiva quando sei pronto.'
    : lines.length > 1 ? `${buoni.length === 1 ? 'Una battuta incisa' : buoni.length + ' battute incise'}${saltate && res.complete ? `, ${saltate} rimaste senza voce` : ''}.`
      : res.complete ? 'Take salvato. Riascoltalo o passa alla successiva.' : 'Take fermato a metà, salvato lo stesso.');
  return res.complete ? 'ok' : 'fermo';
}

/* ---------------- rivedere la scena ---------------- */
/** Apre la proiezione: tutta la scena, oppure dall'inizio fino alla battuta corrente. */
async function guarda(finQui, fine = false) {
  if (S.busy === 'rec') return;
  if (S.provino) { status('Durante il provino la scena non si riguarda: arriva tutto alla fine.'); return; }
  stopAll();
  const l = line();
  let to = S.project.duration;
  if (finQui) {
    // fino a qui = la battuta che hai davanti; se non l'hai ancora incisa, l'ultima incisa prima di lei
    const prima = S.project.lines.slice(0, S.idx + 1).filter((x) => activeTake(S.project, x.id));
    to = Math.min(S.project.duration, (prima.at(-1) || l).end + 0.7);
  }
  await apriProiezione({
    project: S.project, media: S.media, scene: S.scene, from: 0, to, fine, finQui,
    onNavigate, onBattuta: (id) => select(S.project.lines.findIndex((x) => x.id === id)),
  });
}

async function refreshTakes() {
  S.scene = await liveScene(S.project, S.media);
}

async function persist() {
  await saveProject(S.project);
}

async function useTake(id) {
  const l = line();
  S.project.takes[l.id].active = id;
  await persist();
  await refreshTakes();
  renderTake(); renderHead();
}

async function deleteTake(id) {
  const l = line(), slot = S.project.takes[l.id];
  slot.list = slot.list.filter((t) => t.id !== id);
  await db.del('takes', id);
  if (slot.active === id) slot.active = slot.list.at(-1)?.id || null;
  if (!slot.list.length) delete S.project.takes[l.id];
  await persist();
  await refreshTakes();
  renderTake(); renderHead(); renderAnello();
}

async function nudge(d) {
  const l = line(), tk = activeTake(S.project, l.id);
  if (!tk) return;
  tk.nudge = +((tk.nudge || 0) + d).toFixed(3);
  S.analysis.clear();
  await refreshTakes();
  tk.score = analysisFor(l).m?.score ?? tk.score;
  await persist();
  renderTake();
}

function step(d) {
  if (S.busy === 'rec') return;
  const mine = myLines();
  const pos = mine.findIndex(({ i }) => i === S.idx);
  const next = mine[pos + d] ?? (pos < 0 ? mine[0] : null);
  if (next) select(next.i);
}

function effectHint() {
  const p = PRESETS.find((x) => x.id === $('#c-effetto').value);
  $('#c-effetto-hint').textContent = p ? p.hint : '';
}

async function setLineEffect(preset) {
  const l = line(), zs = S.project.zones;
  const i = zs.findIndex((z) => z.line === l.id);
  if (!preset) { if (i >= 0) zs.splice(i, 1); }
  else if (i >= 0) zs[i].preset = preset;
  else zs.push({ id: uid('z-'), line: l.id, preset, start: +(l.start - 0.12).toFixed(2), end: +(l.end + 0.5).toFixed(2), mix: 0.85, fadeIn: 0.06, fadeOut: 0.35 });
  S.project.zonesEdited = true;
  effectHint();
  await persist();
  S.scene.zones = S.project.zones;
  if (preset && activeTake(S.project, l.id)) playTake();
}

/* ---------------- il direttore propone ---------------- */
function nextIntention(cur) {
  const i = INTENZIONI.findIndex((x) => x[0] === cur);
  return INTENZIONI[(i + 1 + Math.floor(Math.random() * (INTENZIONI.length - 1))) % INTENZIONI.length][0];
}
function renderProposta() {
  const l = line(), box = $('#c-proposta');
  const tk = activeTake(S.project, l.id);
  box.hidden = !tk || !!S.provino;
  if (box.hidden) return;
  if (!S.proposta.has(l.id)) S.proposta.set(l.id, nextIntention(null));
  const [what, how] = INTENZIONI.find((x) => x[0] === S.proposta.get(l.id));
  // con i tempi ancora da sistemare non chiedo un'altra intenzione come se il take fosse già buono
  const voto = analysisFor(l).m?.score ?? 100;
  $('#c-proposta-t').textContent = voto < 50 ? `i tempi sono ancora da sistemare. Riascolta l’originale e rifalla; se vuoi, provala ${what}: ${how}` : `buona. Ora rifalla ${what}: ${how}`;
}

/* ---------------- provino ---------------- */
function startProvino() {
  stopAll();
  S.provino = { id: Date.now().toString(36), ascolti: new Set(), prove: new Map(), start: Date.now() };
  $('#l-provino').setAttribute('aria-pressed', 'true');
  $('#l-provino').textContent = 'Interrompi il provino';
  $('#l-provino-banda').hidden = false;
  S.analysis.clear();
  const first = myLines()[0];
  select(first ? first.i : 0);
  status('Provino iniziato. Prima battuta: ascoltala una volta, poi incidi.');
}

async function endProvino(completo) {
  const pv = S.provino;
  S.provino = null;
  $('#l-provino').setAttribute('aria-pressed', 'false');
  $('#l-provino').textContent = 'Provino';
  $('#l-provino-banda').hidden = true;
  if (!completo || !pv) { select(S.idx); status('Provino interrotto.'); return; }
  const righe = myLines().map(({ l, i }) => {
    const t = (S.project.takes[l.id]?.list || []).filter((x) => x.provino === pv.id);
    const best = t.reduce((a, b) => ((b.score ?? -1) > (a?.score ?? -1) ? b : a), null);
    return { l, i, score: best?.score ?? 0 };
  });
  const media = Math.round(righe.reduce((s, r) => s + r.score, 0) / (righe.length || 1));
  (S.project.provini ||= []).push({ at: Date.now(), role: S.project.role, media, battute: righe.length });
  await persist();
  const ord = [...righe].sort((a, b) => b.score - a.score);
  const giudizio = media >= 80 ? 'Sinc da sala: attacchi e chiusure sono al loro posto.' : media >= 60 ? 'Buona base. Riguarda le battute più basse e lavora sugli attacchi.' : 'Ancora acerbo: rifai la scena con le note e ripeti il provino tra qualche giorno.';
  const corpo = $('#d-prov-corpo');
  corpo.innerHTML = '';
  const voto = h('div.voto', { style: { width: '7rem', height: '5.6rem', margin: '0 auto 1.8rem' } });
  corpo.append(voto,
    h('p', { style: { textAlign: 'center', fontFamily: 'var(--f-matita)', fontSize: '1.2rem', color: 'var(--rosso)' } }, giudizio),
    h('p', {}, h('b', {}, 'Le battute migliori: '), ord.slice(0, 2).map((r) => `n. ${myLines().findIndex((x) => x.i === r.i) + 1} (${r.score})`).join(', ')),
    h('p', {}, h('b', {}, 'Da rifare: '), ord.slice(-2).reverse().map((r) => `n. ${myLines().findIndex((x) => x.i === r.i) + 1} (${r.score})`).join(', ')),
    h('p.mut', { style: { fontSize: '.9rem' } }, `Provini fatti su questa scena: ${S.project.provini.length}.`));
  drawGrade(voto, media, 'media');
  const d = $('#d-provino');
  d.returnValue = '';
  d.showModal();
  d.onclose = () => { S.analysis.clear(); select(ord.at(-1).i); if (d.returnValue === 'regia') guarda(false); };
}

/* ---------------- controllo delle parole ---------------- */
let parolaio = null;
const norm = (t) => t.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[’']/g, ' ').normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

function confronta(atteso, sentito) {
  const a = norm(atteso), b = norm(sentito), n = a.length, m = b.length;
  const D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  const out = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) { if (a[i - 1] !== b[j - 1]) out.push(['cambiata', a[i - 1], b[j - 1]]); i--; j--; }
    else if (i > 0 && D[i][j] === D[i - 1][j] + 1) { out.push(['saltata', a[i - 1]]); i--; }
    else { out.push(['aggiunta', b[j - 1]]); j--; }
  }
  return out.reverse();
}

async function checkWords() {
  const l = line(), live = S.scene.takes.get(l.id);
  if (!live) return;
  const st = $('#c-parole-stato'), box = $('#c-parole-note');
  box.innerHTML = '';
  $('#c-parole').disabled = true;
  st.textContent = 'Preparo la trascrizione…';
  try {
    const b = live.buffer, ctx = new OfflineAudioContext(1, Math.ceil(b.duration * 16000), 16000), src = ctx.createBufferSource();
    src.buffer = b; src.connect(ctx.destination); src.start();
    const audio = (await ctx.startRendering()).getChannelData(0);
    parolaio ||= new Worker(new URL('./trascrittore.worker.js', import.meta.url), { type: 'module' });
    const res = await new Promise((resolve, reject) => {
      parolaio.onmessage = (e) => { const m = e.data; if (m.type === 'progress') st.textContent = m.note; else if (m.type === 'done') resolve(m); else reject(new Error(m.message)); };
      parolaio.onerror = (e) => reject(new Error(e.message || 'la trascrizione non parte'));
      parolaio.postMessage({ audio, language: 'it', model: 'base' });
    });
    const sentito = (res.text || '').trim();
    const diff = confronta(l.text, sentito);
    st.textContent = '';
    box.append(h('li.vuota', {}, `Ho sentito: «${sentito || '…'}»`));
    if (!diff.length) box.append(h('li.blue', {}, 'Tutte le parole al loro posto.'));
    for (const [k, x, y] of diff.slice(0, 5)) box.append(h('li.red', {}, k === 'saltata' ? `Hai saltato «${x}».` : k === 'aggiunta' ? `Hai aggiunto «${x}».` : `Hai detto «${y}» al posto di «${x}».`));
    if (diff.length) box.append(h('li.vuota', {}, 'La trascrizione automatica può sbagliare, soprattutto sui nomi: fidati anche del tuo orecchio.'));
  } catch (e) {
    st.textContent = 'Non riesco a trascrivere: ' + e.message;
  } finally { $('#c-parole').disabled = false; }
}
