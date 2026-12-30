// Doppiando — la proiezione: la scena sullo schermo grande con le tue voci sopra, in qualunque momento.
import { $, h, toast, download, slug } from './ui.js';
import { engine } from './audio.js';
import { activeTake } from './pack.js';
import { fmtTime } from './dsp.js';
import { prefs } from './store.js';

const P = { o: null, t: 0, player: null, busy: false, cancelled: false };
let pronta = false;
const opz = Object.assign({ sotto: true, mancanti: 'originale' }, prefs.read('proiezione', {}));

function monta() {
  if (pronta) return;
  pronta = true;
  const d = h('dialog.proiezione', { id: 'd-proiezione', 'aria-labelledby': 'pr-titolo' },
    h('div.pr-testa', {},
      h('h2', { id: 'pr-titolo' }),
      h('span.spazio'),
      h('button.btn-piccolo', { type: 'button', id: 'pr-chiudi' }, 'Torna al leggio')),
    h('div.pr-schermo', { id: 'pr-schermo' },
      h('video', { id: 'pr-video', playsinline: true, muted: true, preload: 'auto' }),
      h('p.pr-sotto', { id: 'pr-sotto', 'aria-live': 'off' }),
      h('div.pr-fine', { id: 'pr-fine' },
        h('button.pr-via', { type: 'button', id: 'pr-via', html: '<svg class="ico"><use href="#i-play"/></svg><span></span>' }),
        h('button.pr-resto', { type: 'button', id: 'pr-resto', hidden: true }, 'Vedi anche il resto'))),
    h('div.pr-barra', {},
      h('button.pr-play', { type: 'button', id: 'pr-play', 'aria-label': 'Riproduci', html: '<svg class="ico"><use href="#i-play"/></svg>' }),
      h('div.pr-linea', { id: 'pr-linea', role: 'slider', tabindex: 0, 'aria-label': 'Posizione nella scena', 'aria-valuemin': 0 }, h('div.pr-battute', { id: 'pr-battute' }), h('i', { id: 'pr-testina' })),
      h('span.pr-tempo', { id: 'pr-tempo' })),
    h('div.pr-comandi', {},
      h('label', {}, h('input', { type: 'checkbox', id: 'pr-c-sotto', checked: opz.sotto }), ' Battute a schermo'),
      h('label', { for: 'pr-mancanti' }, 'Battute che mancano'),
      h('select', { id: 'pr-mancanti' }, h('option', { value: 'originale' }, 'con la voce originale'), h('option', { value: 'mute' }, 'mute')),
      h('span.spazio'),
      h('button.btn-piccolo', { type: 'button', id: 'pr-regia' }, 'Mix ed effetti'),
      h('button.btn-giallo', { type: 'button', id: 'pr-esporta' }, 'Scarica il video')),
    h('div.pr-stato', { id: 'pr-stato', hidden: true }, h('div.progresso', {}, h('i', { id: 'pr-prog' })), h('p', { id: 'pr-msg' })));
  document.body.append(d);
  $('#pr-mancanti').value = opz.mancanti;
  $('#pr-c-sotto').onchange = (e) => { opz.sotto = e.target.checked; prefs.write('proiezione', opz); sottotitolo(P.t); };
  $('#pr-mancanti').onchange = (e) => { opz.mancanti = e.target.value; prefs.write('proiezione', opz); if (P.player) suona(); };
  $('#pr-play').onclick = $('#pr-via').onclick = $('#pr-video').onclick = () => (P.player ? pausa() : suona());
  $('#pr-resto').onclick = () => { P.o.to = P.o.project.duration; $('#pr-linea').classList.remove('parziale'); suona(); };
  $('#pr-chiudi').onclick = () => d.close();
  $('#pr-regia').onclick = () => { const go = P.o.onNavigate, id = P.o.project.id; d.close(); go('#regia/' + id); };
  $('#pr-esporta').onclick = esporta;
  const linea = $('#pr-linea');
  const vai = (e) => { const r = linea.getBoundingClientRect(); posiziona(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * P.o.project.duration); };
  linea.addEventListener('pointerdown', (e) => {
    const era = !!P.player;
    pausa(); linea.setPointerCapture(e.pointerId); vai(e);
    const mv = (x) => vai(x), up = () => { linea.removeEventListener('pointermove', mv); linea.removeEventListener('pointerup', up); if (era) suona(); };
    linea.addEventListener('pointermove', mv); linea.addEventListener('pointerup', up);
  });
  d.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === ' ') { e.preventDefault(); P.player ? pausa() : suona(); }
    else if (e.key === 'ArrowRight') posiziona(P.t + 2, true);
    else if (e.key === 'ArrowLeft') posiziona(P.t - 2, true);
  });
  d.addEventListener('close', () => { P.cancelled = true; pausa(); $('#pr-video').removeAttribute('src'); $('#pr-video').load(); });
}

/** Apre la proiezione. `parziale` = la scena non è finita: ci si ferma a `to`, dopo l'ultima battuta incisa. `fine` = l'hai appena completata. */
export async function apriProiezione({ project, media, scene, from = 0, to, fine = false, parziale = false, onNavigate, onBattuta }) {
  monta();
  P.o = { project, media, scene, onNavigate, onBattuta, to: to ?? project.duration };
  P.busy = false; P.cancelled = false;
  const incise = project.lines.filter((l) => activeTake(project, l.id)).length;
  $('#pr-titolo').textContent = fine ? 'Scena completa: ecco il tuo doppiaggio' : parziale ? `${project.title}, fin dove sei arrivato` : project.title;
  $('#pr-via span').textContent = fine ? 'Guarda la tua scena' : 'Guarda la scena';
  $('#pr-resto').hidden = true;
  $('#pr-stato').hidden = true;
  $('#pr-esporta').hidden = !media.video || !incise;
  $('#pr-esporta').disabled = false;
  const v = $('#pr-video');
  if (media.video) { v.src = media.video; v.hidden = false; } else v.hidden = true;
  const box = $('#pr-battute');
  box.innerHTML = '';
  for (const l of project.lines) {
    const c = project.characters.find((x) => x.id === l.char) || { name: '?', color: '#888' };
    const ok = !!activeTake(project, l.id);
    box.append(h('button', {
      type: 'button', class: ok ? 'ok' : '', title: `${c.name}: ${l.text}${ok ? '' : ' (non ancora incisa)'}. Doppio clic per tornarci al leggio.`, 'aria-label': `${c.name}, ${ok ? 'incisa' : 'da incidere'}`,
      style: { left: (l.start / project.duration) * 100 + '%', width: Math.max(0.6, ((l.end - l.start) / project.duration) * 100) + '%', '--c': c.color },
      ondblclick: () => { $('#d-proiezione').close(); onBattuta?.(l.id); },
    }));
  }
  $('#pr-linea').setAttribute('aria-valuemax', Math.round(project.duration));
  $('#pr-linea').style.setProperty('--fin', (P.o.to / project.duration) * 100 + '%');
  $('#pr-linea').classList.toggle('parziale', parziale);
  if (!$('#d-proiezione').open) $('#d-proiezione').showModal();
  posiziona(from);
  $('#pr-fine').hidden = false;
  if (!fine) suona();
  else $('#pr-via').focus();
}

function sottotitolo(t) {
  const el = $('#pr-sotto');
  if (!opz.sotto) { el.textContent = ''; return; }
  const l = P.o.project.lines.find((x) => t >= x.start - 0.15 && t <= x.end + 0.35);
  const testo = l ? l.text.replace(/\s*\/+\s*/g, ' ').replace(/\([A-ZÀ-Ù ]+\)\s*/g, '') : '';
  if (el.textContent !== testo) el.textContent = testo;
}

function mostraTempo(t) {
  const d = P.o.project.duration;
  P.t = Math.max(0, Math.min(d, t));
  $('#pr-testina').style.left = (P.t / d) * 100 + '%';
  $('#pr-tempo').textContent = `${fmtTime(P.t, 0)} / ${fmtTime(d, 0)}`;
  $('#pr-linea').setAttribute('aria-valuenow', Math.round(P.t));
  $('#pr-linea').setAttribute('aria-valuetext', fmtTime(P.t, 0));
  sottotitolo(P.t);
}

function posiziona(t, riprendi) {
  const era = !!P.player && riprendi;
  if (P.player) pausa();
  mostraTempo(t);
  if (P.o.media.video) { try { $('#pr-video').currentTime = P.t + (P.o.project.videoOffset || 0); } catch { /* */ } }
  if (era) suona();
}

async function suona() {
  if (P.busy) return;
  const o = P.o, { project, scene } = o;
  if (P.t >= o.to - 0.05) P.t = P.t >= project.duration - 0.1 || o.to < project.duration ? 0 : P.t;
  $('#pr-fine').hidden = true;
  $('#pr-play use').setAttribute('href', '#i-pause');
  $('#pr-play').setAttribute('aria-label', 'Pausa');
  const fatte = [...scene.takes.keys()];
  const muto = opz.mancanti === 'mute';
  const io = (P.player = {}); // segnaposto: mentre il video si mette in posizione si può già premere pausa
  const giu = () => { $('#pr-play use').setAttribute('href', '#i-play'); $('#pr-play').setAttribute('aria-label', 'Riproduci'); };
  try {
    await engine.play({
      scene, from: P.t, to: P.t < o.to ? o.to : project.duration, video: o.media.video ? $('#pr-video') : null, videoOffset: project.videoOffset || 0,
      replaced: new Set(muto ? project.lines.map((l) => l.id) : fatte),
      onTime: mostraTempo,
      onEnd: (finita) => {
        if (P.player === io) P.player = null;
        if (!P.player) giu();
        if (finita) { $('#pr-fine').hidden = false; $('#pr-via span').textContent = 'Riguarda'; $('#pr-resto').hidden = o.to >= project.duration - 0.05; }
      },
    });
  } catch (e) { if (P.player === io) P.player = null; giu(); $('#pr-fine').hidden = false; toast(e.message, 6000); }
}

function pausa() { if (!P.player) return; P.player = null; engine.stop(); }

async function esporta() {
  if (P.busy) { P.cancelled = true; return; }
  pausa();
  P.busy = true; P.cancelled = false;
  const b = $('#pr-esporta');
  b.textContent = 'Annulla';
  $('#pr-stato').hidden = false;
  try {
    const { exportVideo } = await import('./export.js');
    const { project, media, scene } = P.o;
    const { blob, ext } = await exportVideo({ project, media, scene, onProgress: (p, m) => { $('#pr-prog').style.width = Math.round(p * 100) + '%'; $('#pr-msg').textContent = m; }, cancelled: () => P.cancelled });
    download(blob, slug(project.title) + '-doppiato.' + ext);
    $('#pr-msg').textContent = 'Video scaricato.';
  } catch (e) {
    if (e.message !== 'annullato') { console.error(e); toast('Video non riuscito: ' + e.message, 8000); }
    $('#pr-stato').hidden = true;
  }
  P.busy = false;
  b.textContent = 'Scarica il video';
}
