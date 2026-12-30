// Doppiando — avvio, navigazione e pagina iniziale.
import { $, $$, h, toast, drawGrade, download, slug } from './ui.js';
import { engine, settings, saveSettings } from './audio.js';
import { importPack, exportPack } from './pack.js';
import { listProjects, deleteProject, loadProject } from './store.js';
import { PREP } from './preparatore.js';
import { initLeggio, openLeggio, stopAll } from './leggio.js';
import { catalogo, immagine, apriScena } from './catalogo.js';
import { tesseraScena, avanzamento } from './tessere.js';

const views = { scene: '#v-scene', cineteca: '#v-cineteca', leggio: '#v-leggio', regia: '#v-regia', reel: '#v-reel', crea: '#v-crea', academy: '#v-academy', palestra: '#v-palestra', community: '#v-community' };
const VECCHI = { corso: 'academy' };
const lazy = {};

export function navigate(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

async function route() {
  let [name, ...resto] = (location.hash.slice(1) || 'scene').split('/');
  name = VECCHI[name] || name;
  const key = views[name] ? name : 'scene', arg = resto.map(decodeURIComponent).join('/');
  if (key !== 'leggio') stopAll();
  if (key !== 'regia') lazy.regia?.stopRegia?.();
  $('#d-proiezione')?.open && $('#d-proiezione').close();
  for (const [k, sel] of Object.entries(views)) $(sel).classList.toggle('on', k === key);
  for (const a of $$('.nav a')) { if (a.getAttribute('href') === '#' + (key === 'leggio' || key === 'regia' || key === 'cineteca' ? 'scene' : key)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  window.scrollTo(0, 0);
  try {
    if (key === 'scene') await renderHome();
    else if (key === 'leggio') { if (await aggiorna(arg)) await openLeggio(arg); }
    else if (key === 'cineteca') { lazy.cineteca ||= await import('./cineteca.js'); await lazy.cineteca.openCineteca(arg, { navigate }); }
    else if (key === 'regia') { lazy.regia ||= await import('./regia.js'); await lazy.regia.openRegia(arg, { navigate }); }
    else if (key === 'reel') { lazy.reel ||= await import('./reel.js'); await lazy.reel.openReel({ navigate }); }
    else if (key === 'crea') { lazy.crea ||= await import('./crea.js'); await lazy.crea.openCrea(arg || null, { navigate }); }
    else if (key === 'academy') { lazy.academy ||= await import('./academy.js'); await lazy.academy.openAcademy(arg, { navigate }); }
    else if (key === 'palestra') { lazy.palestra ||= await import('./palestra.js'); await lazy.palestra.openPalestra(arg, { navigate }); }
    else if (key === 'community') { lazy.community ||= await import('./community.js'); lazy.community.openCommunity(); }
  } catch (e) {
    console.error(e);
    toast('Qualcosa è andato storto: ' + e.message, 7000);
  }
}

/* ---------------- la pagina iniziale ---------------- */
const ORDINE = { base: 0, intermedio: 1, avanzato: 2 };
const filtro = { q: '', livello: '', genere: '', voci: '', tutte: false };
const PRIME = 12;
let cat = { film: [], scene: [] }, perId = new Map();

const progettoDi = (s) => { const a = perId.get('cat-' + s.id), b = perId.get('pack-' + s.id); return a && Object.keys(a.takes || {}).length ? a : b || a || null; };
/** Una scena del catalogo preparata da una versione vecchia del sito si rifà adesso. Falso se la persona annulla. */
async function aggiorna(id) {
  const p = id.startsWith('cat-') ? await loadProject(id) : null;
  if (!p || (p.prep || 1) >= PREP) return true;
  const s = (await catalogo()).scene.find((x) => 'cat-' + x.id === id);
  if (!s) return true;
  try { if (await apriScena(s, true)) return true; } catch (e) { toast('Non riesco a rifare la scena: ' + e.message, 9000); }
  navigate('#scene');
  return false;
}
async function doppia(s) { const p = await apriScena(s); if (p) navigate('#leggio/' + p.id); }

/** Alterna i generi, così le prime scene che si vedono non sono tutte dello stesso film. */
function mescola(list) {
  const code = new Map();
  for (const s of list) { if (!code.has(s.filmId || s.film)) code.set(s.filmId || s.film, []); code.get(s.filmId || s.film).push(s); }
  const out = [];
  while (code.size) for (const [k, q] of [...code]) { out.push(q.shift()); if (!q.length) code.delete(k); }
  return out;
}

function renderCatalog() {
  const box = $('#elenco-pack'), q = filtro.q.trim().toLowerCase();
  let list = cat.scene.filter((s) => {
    if (filtro.livello && s.level !== filtro.livello) return false;
    if (filtro.genere && s.genere !== filtro.genere) return false;
    const nv = s.personaggi.length;
    if (filtro.voci === '1' && nv !== 1) return false;
    if (filtro.voci === '2' && nv !== 2) return false;
    if (filtro.voci === '3' && nv < 3) return false;
    return !q || [s.title, s.film, s.summary, ...s.personaggi].join(' ').toLowerCase().includes(q);
  });
  const attivo = filtro.livello || filtro.genere || filtro.voci || q;
  list = attivo ? [...list].sort((a, b) => (ORDINE[a.level] ?? 9) - (ORDINE[b.level] ?? 9)) : mescola(list);
  $('#f-conta').textContent = !cat.scene.length ? '' : attivo ? (list.length === 1 ? 'Una scena.' : `${list.length} scene.`) : `${cat.scene.length} scene pronte da doppiare.`;
  const vis = attivo || filtro.tutte ? list : list.slice(0, PRIME);
  box.replaceChildren(...vis.map((s) => tesseraScena(s, { apri: () => doppia(s), progetto: progettoDi(s) })));
  if (!cat.scene.length) box.append(h('p.vuoto', {}, 'Le scene non si caricano: apri il sito da un indirizzo web (GitHub Pages), non come file dal disco.'));
  else if (!list.length) box.append(h('p.vuoto', {}, 'Nessuna scena con questi filtri. Togline uno, oppure cerca nella cineteca.'));
  $('#f-altre').hidden = vis.length >= list.length;
  $('#f-altre').textContent = `Mostra tutte le ${list.length} scene`;
}

let filtriPronti = false;
function initFiltri() {
  if (filtriPronti) return;
  filtriPronti = true;
  $('#f-cerca').addEventListener('input', (e) => { filtro.q = e.target.value; renderCatalog(); });
  $('#f-livello').addEventListener('change', (e) => { filtro.livello = e.target.value; renderCatalog(); });
  $('#f-voci').addEventListener('change', (e) => { filtro.voci = e.target.value; renderCatalog(); });
  $('#f-altre').onclick = () => { filtro.tutte = true; renderCatalog(); };
  for (const b of $$('.chips button')) b.addEventListener('click', () => {
    filtro.genere = b.dataset.genere;
    for (const x of $$('.chips button')) x.setAttribute('aria-pressed', String(x === b));
    renderCatalog();
  });
}
/** Da altre pagine: apre la home già filtrata per livello. */
export function mostraLivello(lv) { filtro.livello = lv; $('#f-livello').value = lv; navigate('#scene'); setTimeout(() => $('#scene-catalogo').scrollIntoView({ block: 'start' }), 80); }

async function renderHome() {
  const [c, projects] = await Promise.all([catalogo(), listProjects()]);
  cat = c;
  perId = new Map(projects.map((p) => [p.id, p]));
  initFiltri();
  renderCatalog();
  vetrina();
  // riprendi da dove eri
  const ultimo = projects.find((p) => { const n = p.lines.filter((l) => p.takes?.[l.id]?.active).length; return n && n < p.lines.length; });
  const r = $('#riprendi');
  r.hidden = !ultimo;
  if (ultimo) r.replaceChildren(h('p', {}, 'Stavi doppiando ', h('b', {}, ultimo.title), '.'), h('a.btn', { href: '#leggio/' + ultimo.id }, 'Riprendi'));
  const pellicola = $('#elenco-film');
  if (!pellicola.childElementCount) pellicola.append(...['signora-del-venerdi', 'notte-morti-viventi', 'sciarada', 'cyrano', 'plan-9', 'gulliver', 'sherlock-arma-segreta', 'cosmos-laundromat'].map((id) => cat.filmPerId?.get(id)).filter(Boolean).map((f) => h('a.film', { href: '#cineteca/' + f.id }, h('div.film-foto', {}, h('img', { src: immagine(f), alt: '', loading: 'lazy', onerror: (e) => e.target.remove() })), h('h3', {}, f.title), h('p', {}, String(f.year)))));
  $('#film-tutti').textContent = cat.film.length ? `Vedi tutti i ${cat.film.length} film` : 'Apri la cineteca';
  const mine = projects.filter((p) => !p.builtin && !p.catalogo), m = $('#elenco-mie');
  m.innerHTML = '';
  $('#mie').hidden = !mine.length;
  for (const p of mine) {
    const poster = h('span.tes-foto', {}, avanzamento(p));
    m.append(h('article.tessera.mia', {}, h('a', { href: '#leggio/' + p.id, 'aria-label': 'Doppia ' + p.title }, poster),
      h('div.tes-testo', {},
        h('a.tes-titolo', { href: '#leggio/' + p.id }, p.title),
        h('span.tes-riga', {}, `${p.lines.length} battute, ${Math.round(p.duration)} s`),
        h('div.riga', {},
          h('a.btn.btn-piccolo', { href: '#leggio/' + p.id }, 'Doppia'),
          h('a.btn.btn-piccolo', { href: '#crea/' + p.id }, 'Copione'),
          h('button.btn-piccolo', { type: 'button', onclick: async (e) => { e.target.disabled = true; try { download(await exportPack(p), slug(p.title) + '.doppiando.zip'); } finally { e.target.disabled = false; } } }, 'Esporta'),
          confirmButton('Elimina', 'Conferma', async () => { await deleteProject(p); toast('Scena eliminata da questo browser.'); renderHome(); })))));
    posterFor(p).then((url) => { if (url) poster.prepend(h('img', { src: url, alt: '' })); });
  }
}

/** La scena in apertura cambia a ogni visita. */
let inVetrina = null;
function vetrina() {
  if (inVetrina) return;
  const scelte = ['notte-barbara', 'cyrano-naso', 'venerdi-anello', 'plan9-profezia', 'sherlock-ago', 'terrore-barone', 'cosmo-incontro'].map((id) => cat.scene.find((s) => s.id === id)).filter(Boolean);
  inVetrina = scelte[Math.floor(Date.now() / 86400000) % (scelte.length || 1)] || cat.scene[0];
  if (!inVetrina) return;
  const l = inVetrina.dati?.lines[0], nome = inVetrina.dati?.characters.find((c) => c.id === l?.char)?.name || inVetrina.personaggi[0] || '';
  const forte = inVetrina.dati?.lines.find((x) => x.text.length > 24 && x.text.length < 70) || l;
  const img = $('#vet-img');
  img.src = inVetrina.poster;
  img.onerror = () => { img.onerror = null; img.src = 'packs/sintel-guardiano/poster.jpg'; };
  if (forte) {
    $('#vet-chi').textContent = inVetrina.dati.characters.find((c) => c.id === forte.char)?.name || nome;
    $('#vet-battuta').textContent = forte.text.replace(/\s*\/+\s*/g, ' ');
  }
  $('#vet-film').textContent = `${inVetrina.film}${inVetrina.anno ? ', ' + inVetrina.anno : ''}`;
  drawGrade($('.vetrina .voto'), 82, 'sincronismo');
  $('#prova-subito').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { await doppia(inVetrina); } catch (x) { toast('Non riesco ad aprire la scena: ' + x.message, 8000); } b.disabled = false; };
}

async function posterFor(p) {
  const { db } = await import('./store.js');
  const key = p.mediaKeys?.poster;
  if (!key) return null;
  const b = await db.get('media', key);
  return b ? URL.createObjectURL(b) : null;
}

function confirmButton(label, confirmLabel, action) {
  let armed = false, timer;
  const b = h('button', { type: 'button' }, label);
  b.onclick = async () => {
    if (!armed) { armed = true; b.textContent = confirmLabel; b.classList.add('btn-rosso'); timer = setTimeout(() => { armed = false; b.textContent = label; b.classList.remove('btn-rosso'); }, 4000); return; }
    clearTimeout(timer);
    b.disabled = true;
    await action();
  };
  return b;
}

async function openPackFile(file) {
  if (!file) return;
  try {
    toast('Apro il pack…');
    const p = await importPack(file);
    toast(`Pack «${p.title}» aggiunto alle tue scene.`);
    if (p._duetto) { toast(`Scena in coppia: le battute dell’altra persona sono già incise. ${p.role ? 'Tocca a te con le altre.' : ''}`, 7000); navigate('#leggio/' + p.id); return; }
    if (!p.builtin && !p.remoto && !p.mediaKeys?.video && !p.mediaKeys?.mix && !p.mediaKeys?.bed) navigate('#crea/' + p.id);
    else navigate('#leggio/' + p.id);
  } catch (e) {
    toast(e.message, 7000);
  }
}

/* ---------------- impostazioni ---------------- */
function initSettings() {
  const d = $('#d-impostazioni');
  const bind = (id, key, fmt) => {
    const el = $(id), out = $('#o-' + id.slice(3));
    el.value = settings[key];
    const show = () => { if (out) out.textContent = fmt(+el.value); };
    show();
    el.oninput = () => { settings[key] = +el.value; show(); saveSettings(); };
  };
  bind('#s-pre', 'preroll', (v) => v.toFixed(1).replace('.', ',') + ' s');
  bind('#s-tail', 'tail', (v) => v.toFixed(1).replace('.', ',') + ' s');
  bind('#s-guida', 'guide', (v) => (v ? Math.round(v * 100) + '%' : 'spento'));
  bind('#s-lat', 'latencyMs', (v) => (v > 0 ? '+' : '') + v + ' ms');
  $('#s-bip').checked = settings.beeps;
  $('#s-bip').onchange = (e) => { settings.beeps = e.target.checked; saveSettings(); };
  $('#s-altri').checked = settings.altri;
  $('#s-altri').onchange = (e) => { settings.altri = e.target.checked; saveSettings(); };
  $('#s-riascolta').checked = settings.riascolta;
  $('#s-riascolta').onchange = (e) => { settings.riascolta = e.target.checked; saveSettings(); };
  $('#s-mic').onchange = (e) => { settings.micId = e.target.value; saveSettings(); engine.closeMic(); };
  $('#apri-impostazioni').onclick = async () => {
    const sel = $('#s-mic');
    try {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter((x) => x.kind === 'audioinput');
      sel.innerHTML = '';
      sel.append(h('option', { value: '' }, 'Quello predefinito'));
      devs.forEach((x, i) => { if (x.deviceId && x.deviceId !== 'default') sel.append(h('option', { value: x.deviceId }, x.label || `Microfono ${i + 1}`)); });
      sel.value = settings.micId;
    } catch { /* niente elenco */ }
    d.showModal();
  };
  $('#apri-crediti').onclick = () => $('#d-crediti').showModal();
}

/* ---------------- avvio ---------------- */
initLeggio({ navigate });
initSettings();
$('#file-pack').onchange = (e) => { openPackFile(e.target.files[0]); e.target.value = ''; };
const porta = $('#porta-pack');
porta.addEventListener('dragover', (e) => { e.preventDefault(); porta.classList.add('trascina'); });
porta.addEventListener('dragleave', () => porta.classList.remove('trascina'));
porta.addEventListener('drop', (e) => { e.preventDefault(); porta.classList.remove('trascina'); openPackFile(e.dataTransfer.files[0]); });
document.addEventListener('doppiando:livello', (e) => mostraLivello(e.detail));
window.addEventListener('hashchange', route);
route();
