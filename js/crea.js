// Doppiando — importare una scena: da un film o una clip a una scena pronta da doppiare, in automatico. Poi, se serve, si ritocca il copione.
import { $, h, toast, download, slug } from './ui.js';
import { engine } from './audio.js';
import { fmtTime, fmtSec } from './dsp.js';
import { leggiSottotitoli, linguaTesto } from './analisi.js';
import { CHAR_COLORS, loadMedia, exportPack } from './pack.js';
import { saveProject, loadProject, uid } from './store.js';
import { apriFilm, tracciaMigliore, fotogrammi } from './media.js';
import { conPreparazione } from './preparazione-ui.js';
import { salvaScena } from './preparatore.js';
import { selettore } from './scegli.js';

const NOTE = ['', 'IC', 'FC', 'DS', 'SOVR'];
let nav = () => {};
let C = null;

export async function openCrea(id, { navigate }) {
  nav = navigate;
  engine.stop();
  C?.film?.chiudi();
  C = { step: 1, editId: id || null, opts: { separa: 'auto', lingua: '', modello: 'auto', voci: 'auto', traduci: true }, cue: [] };
  if (id) {
    const p = await loadProject(id);
    if (!p) { toast('Questa scena non c’è più in questo browser.'); return navigate('#crea'); }
    if (p.builtin) { toast('Le scene incluse non si modificano: importane una tua.'); return navigate('#crea'); }
    C.project = p;
    C.title = p.title; C.credits = p.credits || ''; C.license = p.license || ''; C.summary = p.summary || ''; C.avvisi = p.avvisi || [];
    C.lines = JSON.parse(JSON.stringify(p.lines));
    C.characters = JSON.parse(JSON.stringify(p.characters));
    C.in = p.videoOffset || 0; C.out = C.in + p.duration;
    if (p.remoto || p.mediaKeys?.video || p.mediaKeys?.bed || p.mediaKeys?.mix) {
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
    h('h1.titolone', { id: 't-crea' }, C.reattach ? 'Ricollega il video' : C.editId ? 'Il copione della scena' : 'Importa una scena'),
    h('p.mut.sommario', {}, C.reattach
      ? 'Questo pack contiene solo copione e tempi. Scegli il video da cui viene la scena: al resto penso io, le battute restano quelle del pack.'
      : step === 3 ? 'Tempi, personaggi e testo delle battute. Correggi quello che serve, poi torna a doppiare.'
        : 'Trascina un film intero o una clip e scegli il pezzo. Doppiando separa le voci da musica ed effetti, scrive le battute, prepara la bozza in italiano se si parla inglese e riconosce chi parla. A te resta solo da doppiare. Il video non lascia il tuo computer.'));
  v.append(step === 1 ? stepVideo() : stepCopione());
}

/* ---------------- 1. il video ---------------- */
function stepVideo() {
  const box = h('div');
  if (!C.film) {
    const drop = h('div.porta.grande', {},
      h('h2', {}, 'Trascina qui il film'),
      h('p.mut', {}, 'Mp4, mov, mkv o webm, di qualunque durata. Se hai i sottotitoli (.srt) trascinali insieme: le battute saranno perfette.'),
      h('label.btn.btn-pieno', { for: 'cr-file' }, 'Scegli il file'),
      h('input', { type: 'file', id: 'cr-file', multiple: true, accept: 'video/*,audio/*,.mkv,.srt,.vtt', hidden: true, onchange: (e) => scelti(e.target.files) }),
      h('p.stato-file', { id: 'cr-apro', 'aria-live': 'polite' }));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('trascina'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('trascina'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('trascina'); scelti(e.dataTransfer.files); });
    box.append(drop, C.reattach ? '' : h('p.mut', { style: { marginTop: '1rem' } }, 'Non hai un film sottomano? ', h('a', { href: '#cineteca' }, 'Scegline uno dalla cineteca'), ': sono tutti liberi, e la scena si prepara allo stesso modo.'), avvisoDiritti());
    return box;
  }
  const f = C.film, O = C.opts;
  const striscia = h('div.sc-striscia');
  (async () => { try { for await (const c of fotogrammi(f, Array.from({ length: 8 }, (_, i) => ((i + 0.5) / 8) * f.durata), 160)) { if (!striscia.isConnected && striscia.childElementCount) return; if (c) striscia.append(c); } } catch { /* anteprima facoltativa */ } })();
  const vai = h('button.btn-pieno.btn-grande', { type: 'button', onclick: prepara }, C.reattach ? 'Prepara la scena' : 'Prepara la scena e doppia');
  if (!C.reattach) {
    C.sel = selettore({ url: C.url, durata: f.durata, cue: C.cue, striscia, riserva: () => anteprima(f), onCambia: (v) => { vai.disabled = !v.ok; } });
    box.append(C.sel.el);
  } else box.append(h('p', {}, `Uso il pezzo da ${fmtTime(C.in)} a ${fmtTime(C.out)} del video, come indicato nel pack.`));
  const campo = (id, nome, opts, k, aiuto) => h('div.campo', {}, h('label', { for: id }, nome), select(id, opts, O[k], (v) => (O[k] = v)), aiuto ? h('span', {}, aiuto) : null);
  const buone = f.tracce.filter((t) => t.leggibile);
  O.traccia ??= Math.max(0, f.tracce.indexOf(tracciaMigliore(f.tracce)));
  if (!buone.length) box.append(h('p.avviso.rosso', {}, f.tracce.length ? `L’audio di questo file è in ${f.tracce[0].codec}, che il browser non sa leggere. Convertilo in mp4 con HandBrake (gratuito) e riprova.` : 'Questo file non ha una traccia audio.'));
  box.append(h('div.importa-fondo', {},
    h('div', {},
      C.reattach ? null : h('div.campo', {}, h('label', { for: 'cr-titolo' }, 'Titolo della scena'), h('input', { type: 'text', id: 'cr-titolo', value: C.title || '', oninput: (e) => (C.title = e.target.value) })),
      f.tracce.length > 1 ? h('div.campo', {}, h('label', { for: 'cr-traccia' }, 'Traccia audio del film'), select('cr-traccia', f.tracce.map((t, i) => [String(i), t.nome + (t.leggibile ? '' : ' (non leggibile)')]), String(O.traccia), (v) => (O.traccia = +v)), h('span', {}, 'Con quella italiana le battute escono già in italiano.')) : null,
      C.reattach ? null : h('div.campo', {}, h('label', {}, 'Sottotitoli'), h('div.riga', {}, h('label.btn.btn-piccolo', { for: 'cr-srt' }, C.cue.length ? 'Cambia file' : 'Aggiungi un file .srt'), h('span.mut', {}, C.cue.length ? `${C.cue.length} sottotitoli${C.cueNome ? ' da ' + C.cueNome : ''}.` : 'Facoltativi: senza, le battute le scrivo ascoltando.')), h('input', { type: 'file', id: 'cr-srt', accept: '.srt,.vtt', hidden: true, onchange: (e) => scelti(e.target.files) })),
      h('details.opzioni', {}, h('summary', {}, 'Altre opzioni'),
        C.reattach ? null : campo('cr-lang', 'Nel film si parla', [['', 'Riconoscilo da solo'], ['it', 'Italiano'], ['en', 'Inglese'], ['fr', 'Francese'], ['es', 'Spagnolo'], ['de', 'Tedesco'], ['ja', 'Giapponese'], ['no', 'Non scrivere le battute, solo i tempi']], 'lingua'),
        C.reattach ? null : campo('cr-voci', 'Personaggi che parlano', [['auto', 'Contali da solo'], ['1', 'Uno'], ['2', 'Due'], ['3', 'Tre'], ['4', 'Quattro'], ['5', 'Cinque']], 'voci'),
        campo('cr-sep', 'Voci e colonna', [['auto', 'Separale se il computer ce la fa'], ['si', 'Separale sempre'], ['no', 'Non separarle (più veloce)']], 'separa'),
        C.reattach ? null : campo('cr-model', 'Quanto ascoltare bene', [['auto', 'Automatico'], ['base', 'Veloce, 80 MB da scaricare'], ['small', 'Preciso, circa 300 MB'], ['turbo', 'Il massimo, circa 800 MB (serve una buona scheda video)']], 'modello'))),
    h('div.importa-via', {}, vai, h('button', { type: 'button', onclick: () => { C.film?.chiudi(); C.film = null; C.cue = []; URL.revokeObjectURL(C.url); render(1); } }, 'Cambia film'),
      h('p.mut', {}, 'La prima volta si scaricano i modelli di intelligenza artificiale, poi restano nel browser. Per un minuto di scena, con una scheda video recente, ci vuole circa un minuto.'))), avvisoDiritti());
  if (!buone.length) vai.disabled = true;
  return box;
}

function select(id, opts, value, onchange) {
  const s = h('select', { id, onchange: (e) => onchange(e.target.value) }, ...opts.map(([v, t]) => h('option', { value: v }, t)));
  s.value = value;
  return s;
}

/** Al posto del video quando il browser non sa riprodurre il file: un fotogramma alla volta con un cursore. */
function anteprima(film) {
  const tela = h('div.schermo-tela'), cur = h('input', { type: 'range', min: 0, max: Math.floor(film.durata), step: 0.5, value: 0, 'aria-label': 'Punto del film' });
  let t = 0, busy = false, next = null;
  const disegna = async () => {
    if (busy) { next = t; return; }
    busy = true;
    try { for await (const c of fotogrammi(film, [t], Math.min(960, film.w))) if (c) tela.replaceChildren(c); } catch { /* */ }
    busy = false;
    if (next != null && next !== t) { next = null; disegna(); }
  };
  const o = { el: h('div.anteprima', {}, tela, cur), get currentTime() { return t; }, set currentTime(x) { t = Math.max(0, Math.min(film.durata, x)); cur.value = t; o.onTempo?.(); disegna(); }, play() {}, pause() {} };
  cur.oninput = () => { o.currentTime = +cur.value; };
  return o;
}

const avvisoDiritti = () => h('p.avviso', {}, 'Per esercitarti puoi usare i video che hai, sul tuo computer. Un pack con dentro video o audio protetti però resta tuo: non si pubblica e non entra nel catalogo. Il copione da solo si può sempre condividere.');

async function scelti(files) {
  const f = [...files], srt = f.find((x) => /\.(srt|vtt)$/i.test(x.name)), film = f.find((x) => x !== srt);
  if (srt) {
    let testo = await srt.text();
    if (testo.includes('\uFFFD')) testo = new TextDecoder('windows-1252').decode(await srt.arrayBuffer()); // molti .srt italiani non sono in UTF-8
    C.cue = leggiSottotitoli(testo);
    C.cueNome = srt.name;
    toast(C.cue.length ? `${C.cue.length} sottotitoli letti.` : 'In questo file non trovo sottotitoli.');
  }
  if (film) {
    const st = $('#cr-apro');
    if (st) st.textContent = 'Apro il film…';
    try {
      C.film?.chiudi();
      C.film = await apriFilm(film);
      if (!(C.film.durata > 0.5)) throw new Error('il file è vuoto o danneggiato');
      if (C.url) URL.revokeObjectURL(C.url);
      C.url = URL.createObjectURL(film);
      C.title = film.name.replace(/\.[^.]+$/, '').replace(/[_.]+/g, ' ').trim();
      C.opts.traccia = undefined;
    } catch (e) { C.film = null; if (st) st.textContent = ''; return toast('Non riesco ad aprire il file: ' + e.message, 9000); }
  }
  if (film || srt) render(1);
}

async function prepara() {
  const f = C.film, O = C.opts, z = C.reattach ? { da: C.in, a: C.out } : C.sel.valore();
  const lc = C.cue.length ? linguaTesto(C.cue.slice(0, 200).map((c) => c.text).join(' ')) : '';
  engine.stop();
  const r = await conPreparazione({
    titolo: C.title || 'La tua scena', nota: 'Tieni aperta questa pagina finché non ha finito.',
    opzioni: {
      film: f, from: z.da, to: Math.min(z.a, f.durata), traccia: f.tracce[O.traccia], separa: O.separa, lingua: O.lingua, modello: O.modello, voci: O.voci,
      ...(C.reattach ? { battute: C.lines, personaggi: C.characters } : { cue: lc === 'it' ? C.cue : null, cueOrig: lc === 'it' ? null : C.cue }),
    },
  });
  if (!r) return;
  const p = C.reattach
    ? await salvaScena(r, { ...C.project, avvisi: r.avvisi })
    : await salvaScena(r, { title: (C.title || 'Scena senza titolo').trim() });
  f.chiudi();
  C.film = null;
  for (const a of r.avvisi.slice(0, 1)) toast(a, 9000);
  nav('#leggio/' + p.id);
}

/* ---------------- 2. il copione ---------------- */
let selLine = -1;
function scene() {
  return { media: C.media, takes: null, lines: C.lines, zones: [], mix: { bed: 1, orig: 1, voice: 1 }, duration: C.out - C.in };
}

function stepCopione() {
  const wrap = h('div');
  for (const w of C.avvisi || []) wrap.append(h('p.avviso', {}, w));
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
      h('textarea', { rows: 2, 'aria-label': `Testo della battuta ${i + 1}`, placeholder: 'Scrivi la battuta…', oninput: (e) => (l.text = e.target.value) }, l.text),
      l.original ? h('p.rc-orig', {}, l.original) : null);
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
    characters: C.characters, lines: C.lines.map(({ id, start, end, char, note, text, original, dir }) => ({ id, start, end, char, note, text, original, dir })),
  });
  if (C.project?.builtin) delete p.builtin;
  p.edited = true;
  p.avvisi = [];
  await saveProject(p);
  C.project = p; C.editId = p.id; C.reattach = false;
  msg.textContent = 'Salvata tra le tue scene.';
  if (esporta) download(await exportPack(p), slug(p.title) + '.doppiando.zip');
  if (apri) nav('#leggio/' + p.id);
}
