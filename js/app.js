// Doppiando — avvio, navigazione e pagina delle scene.
import { $, $$, h, toast, drawGrade, download, slug } from './ui.js';
import { engine, settings, saveSettings } from './audio.js';
import { builtinPacks, openBuiltin, importPack, exportPack } from './pack.js';
import { listProjects, deleteProject } from './store.js';
import { initLeggio, openLeggio, stopAll } from './leggio.js';

const views = { scene: '#v-scene', leggio: '#v-leggio', regia: '#v-regia', reel: '#v-reel', crea: '#v-crea', corso: '#v-corso', palestra: '#v-palestra', community: '#v-community' };
const lazy = {};
let packs = [];

export function navigate(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

async function route() {
  const [name, arg] = (location.hash.slice(1) || 'scene').split('/');
  const key = views[name] ? name : 'scene';
  if (key !== 'leggio') stopAll();
  if (key !== 'regia') lazy.regia?.stopRegia?.();
  for (const [k, sel] of Object.entries(views)) $(sel).classList.toggle('on', k === key);
  for (const a of $$('.nav a')) a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + (key === 'leggio' || key === 'regia' ? 'scene' : key));
  if (a11yFocus) $(views[key]).querySelector('h1,h2')?.focus?.();
  window.scrollTo(0, 0);
  try {
    if (key === 'scene') await renderHome();
    else if (key === 'leggio') await openLeggio(decodeURIComponent(arg || ''));
    else if (key === 'regia') { lazy.regia ||= await import('./regia.js'); await lazy.regia.openRegia(decodeURIComponent(arg || ''), { navigate }); }
    else if (key === 'reel') { lazy.reel ||= await import('./reel.js'); await lazy.reel.openReel({ navigate }); }
    else if (key === 'crea') { lazy.crea ||= await import('./crea.js'); await lazy.crea.openCrea(arg ? decodeURIComponent(arg) : null, { navigate }); }
    else if (key === 'corso' || key === 'palestra' || key === 'community') { lazy.corso ||= await import('./corso.js'); lazy.corso.openPagina(key); }
  } catch (e) {
    console.error(e);
    toast('Qualcosa è andato storto: ' + e.message, 7000);
  }
}
let a11yFocus = false;

/* ---------------- scene ---------------- */
function facts(p, extra = []) {
  const voci = p.characters?.length || 0;
  return h('ul.fatti', {},
    h('li', {}, `${p.lines.length} battute`),
    h('li', {}, `${Math.round(p.duration)} s`),
    h('li', {}, voci === 1 ? '1 voce' : `${voci} voci`),
    p.license ? h('li', {}, p.license) : null,
    ...extra);
}
function progress(project) {
  if (!project) return null;
  const done = project.lines.filter((l) => project.takes?.[l.id]?.active).length;
  if (!done) return null;
  return [h('div.avanzamento', { role: 'img', 'aria-label': `${done} battute incise su ${project.lines.length}` }, h('i', { style: { width: (done / project.lines.length) * 100 + '%' } })),
    h('p', { style: { fontSize: '.88rem' } }, `${done} di ${project.lines.length} battute incise`)];
}

const LIVELLI = { base: 'Per cominciare', intermedio: 'Intermedio', avanzato: 'Avanzato' };
const ORDINE = { base: 0, intermedio: 1, avanzato: 2 };
const filtro = { q: '', livello: '', tipo: '', voci: '' };

function renderCatalog(byId) {
  const box = $('#elenco-pack');
  box.innerHTML = '';
  const q = filtro.q.trim().toLowerCase();
  const list = packs.filter((p) => {
    if (filtro.livello && p.level !== filtro.livello) return false;
    if (filtro.tipo && p.kind !== filtro.tipo) return false;
    const nv = p.characters?.length || 0;
    if (filtro.voci === '1' && nv !== 1) return false;
    if (filtro.voci === '2' && nv < 2) return false;
    if (q && ![p.title, p.film, p.summary, ...(p.characters || [])].join(' ').toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => (ORDINE[a.level] ?? 9) - (ORDINE[b.level] ?? 9));
  const n = (k) => (k === 1 ? 'una scena' : `${k} scene`);
  $('#f-conta').textContent = packs.length ? (list.length === packs.length ? `${n(packs.length).replace(/^u/, 'U')} nel catalogo.` : `${list.length === 1 ? 'Una' : list.length} su ${packs.length}.`) : '';
  for (const p of list) {
    const proj = byId.get('pack-' + p.id);
    const voci = p.characters?.length || 0;
    box.append(h('article.scena', {},
      h('div.locandina', {}, p.poster ? h('img', { src: p.poster, alt: '', loading: 'lazy' }) : 'senza immagine'),
      h('div.corpo', {},
        h('div.riga', { style: { gap: '.5rem' } }, h('span', { class: 'livello-tag ' + (p.level || '') }, LIVELLI[p.level] || p.level || ''), h('span.mut', { style: { fontSize: '.88rem' } }, p.film || '')),
        h('h3', {}, p.title),
        h('p', {}, p.summary || ''),
        h('ul.fatti', {},
          h('li', {}, `${p.lines} battute`),
          h('li', {}, `${Math.round(p.duration)} s`),
          h('li', {}, voci === 1 ? '1 voce' : `${voci} voci`),
          p.kind ? h('li', {}, p.kind === 'attori' ? 'attori dal vero' : 'animazione') : null,
          p.license ? h('li', {}, p.license) : null),
        progress(proj),
        h('div.azioni', {},
          h('button.btn-pieno', { type: 'button', onclick: async (e) => { e.target.disabled = true; try { const pr = await openBuiltin(p); navigate('#leggio/' + pr.id); } catch (err) { toast('Non riesco ad aprire la scena: ' + err.message); e.target.disabled = false; } } }, proj ? 'Continua a doppiare' : 'Doppia questa scena'),
          proj && Object.keys(proj.takes || {}).length ? h('a.btn', { href: '#regia/' + proj.id }, 'Regia') : null))));
  }
  if (!packs.length) box.append(h('p.vuoto', {}, 'Le scene incluse non si caricano: apri il sito da un indirizzo web (GitHub Pages), non come file dal disco.'));
  else if (!list.length) box.append(h('p.vuoto', {}, 'Nessuna scena con questi filtri. Togline uno.'));
}

let filtriPronti = false;
function initFiltri(byId) {
  if (filtriPronti) return;
  filtriPronti = true;
  $('#f-cerca').addEventListener('input', (e) => { filtro.q = e.target.value; renderCatalog(byIdCache); });
  $('#f-tipo').addEventListener('change', (e) => { filtro.tipo = e.target.value; renderCatalog(byIdCache); });
  $('#f-voci').addEventListener('change', (e) => { filtro.voci = e.target.value; renderCatalog(byIdCache); });
  for (const b of $$('.chips button')) b.addEventListener('click', () => {
    filtro.livello = b.dataset.livello;
    for (const x of $$('.chips button')) x.setAttribute('aria-pressed', String(x === b));
    renderCatalog(byIdCache);
  });
}
let byIdCache = new Map();

async function renderHome() {
  drawGrade($('.vetrina .voto'), 82, 'sincronismo');
  if (!packs.length) packs = await builtinPacks();
  const projects = await listProjects();
  const byId = new Map(projects.map((p) => [p.id, p]));
  byIdCache = byId;
  initFiltri();
  renderCatalog(byId);
  const mine = projects.filter((p) => !p.builtin);
  const m = $('#elenco-mie');
  m.innerHTML = '';
  if (!mine.length) m.append(h('p.vuoto', {}, 'Ancora niente. Crea una scena dal tuo video o apri un pack.'));
  for (const p of mine) {
    const poster = h('div.locandina', {}, 'scena tua');
    m.append(h('article.scena', {},
      poster,
      h('div.corpo', {},
        h('h3', {}, p.title),
        p.summary ? h('p', {}, p.summary) : null,
        facts(p),
        progress(p),
        h('div.azioni', {},
          h('a.btn.btn-pieno', { href: '#leggio/' + p.id }, 'Doppia'),
          h('a.btn', { href: '#regia/' + p.id }, 'Regia'),
          h('a.btn', { href: '#crea/' + p.id }, 'Modifica'),
          h('button', { type: 'button', onclick: async (e) => { e.target.disabled = true; try { download(await exportPack(p), slug(p.title) + '.doppiando.zip'); } finally { e.target.disabled = false; } } }, 'Esporta'),
          confirmButton('Elimina', 'Conferma: elimina', async () => { await deleteProject(p); toast('Scena eliminata da questo browser.'); renderHome(); })))));
    posterFor(p).then((url) => { if (url) { poster.textContent = ''; poster.append(h('img', { src: url, alt: '' })); } });
  }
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
    if (!p.builtin && !p.mediaKeys?.video && !p.mediaKeys?.mix && !p.mediaKeys?.bed) navigate('#crea/' + p.id);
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
  bind('#s-pre', 'preroll', (v) => v.toString().replace('.', ',') + ' s');
  bind('#s-tail', 'tail', (v) => v.toFixed(1).replace('.', ',') + ' s');
  bind('#s-guida', 'guide', (v) => (v ? Math.round(v * 100) + '%' : 'spento'));
  bind('#s-lat', 'latencyMs', (v) => (v > 0 ? '+' : '') + v + ' ms');
  $('#s-bip').checked = settings.beeps;
  $('#s-bip').onchange = (e) => { settings.beeps = e.target.checked; saveSettings(); };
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
$('#prova-subito').onclick = async () => {
  if (!packs.length) packs = await builtinPacks();
  if (!packs.length) return toast('Le scene incluse non si caricano: apri il sito da GitHub Pages.');
  const p = await openBuiltin(packs[0]);
  navigate('#leggio/' + p.id);
};
$('#file-pack').onchange = (e) => { openPackFile(e.target.files[0]); e.target.value = ''; };
const porta = $('#porta-pack');
porta.addEventListener('dragover', (e) => { e.preventDefault(); porta.classList.add('trascina'); });
porta.addEventListener('dragleave', () => porta.classList.remove('trascina'));
porta.addEventListener('drop', (e) => { e.preventDefault(); porta.classList.remove('trascina'); openPackFile(e.dataTransfer.files[0]); });
window.addEventListener('hashchange', () => { a11yFocus = true; route(); });
route();
