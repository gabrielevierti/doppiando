// Doppiando — il registratore degli esercizi: incidi, riascolta, confronta con il tentativo di prima.
import { h, toast } from './ui.js';
import { engine } from './audio.js';
import { activity, envelope, encodeWav, speechThreshold, fmtSec } from './dsp.js';

const PRONTI = 0.7; // secondi tra il clic e il via, nelle prove a tempo
let busy = null;

/** `target` = durata obbligata in secondi (facoltativa). `onFatto` viene chiamata dopo ogni registrazione. */
export function registratore(target, onFatto) {
  const out = h('div.registratore');
  const btn = h('button.btn-rosso', { type: 'button' }, 'Incidi');
  const bar = target ? h('div.tempo-barra', {}, h('i')) : null;
  const ora = h('audio', { controls: true }), prima = h('audio', { controls: true });
  const righe = h('div.reg-ascolti', { hidden: true }, h('label', {}, h('span', {}, 'Adesso'), ora)), riga2 = h('label', { hidden: true }, h('span', {}, 'Prima'), prima);
  righe.append(riga2);
  const note = h('ul.note');
  out.append(...[h('div.riga', {}, btn), bar, righe, note].filter(Boolean));
  let timer = null;
  const stop = async () => {
    clearTimeout(timer);
    const cap = await engine.stopCapture();
    busy = null;
    btn.textContent = 'Rifai';
    btn.classList.add('btn-rosso');
    if (bar) { bar.firstChild.style.transition = 'none'; bar.firstChild.style.width = '0'; }
    if (!cap) return;
    if (ora.src) { if (prima.src) URL.revokeObjectURL(prima.src); prima.src = ora.src; riga2.hidden = false; }
    ora.src = URL.createObjectURL(new Blob([encodeWav([cap.data], cap.sr)], { type: 'audio/wav' }));
    righe.hidden = false;
    note.innerHTML = '';
    const env = envelope(cap.data, cap.sr), act = activity(env, { threshold: Math.max(0.008, speechThreshold(env)), minGap: 0.6, minLen: 0.1 });
    if (!act.length) { note.append(h('li.red', {}, 'Non si sente niente: controlla il microfono.')); return; }
    if (target) {
      const len = act.at(-1).end - act[0].start, diff = len - target, start = act[0].start - PRONTI;
      if (Math.abs(start) >= 0.35) note.append(h('li.red', {}, start > 0 ? `Parti tardi di ${fmtSec(start)}.` : 'Parti prima del via.'));
      note.append(h('li', { class: Math.abs(diff) < 0.3 ? 'blue' : 'red' }, Math.abs(diff) < 0.3 ? `Durata giusta: ${fmtSec(len)}.` : diff > 0 ? `Lunga di ${fmtSec(diff)}: stringi.` : `Corta di ${fmtSec(-diff)}: allarga le pause.`));
    }
    onFatto?.();
  };
  btn.onclick = async () => {
    if (busy === btn) return stop();
    if (busy) return toast('Finisci prima l’altra registrazione.');
    try { await engine.openMic(); } catch (e) { toast(e.message, 7000); return; }
    busy = btn;
    btn.classList.remove('btn-rosso');
    engine.startCapture();
    if (!target) { btn.textContent = 'Ferma'; return; }
    btn.textContent = 'Pronti…';
    setTimeout(() => { if (busy !== btn) return; btn.textContent = 'Ferma'; bar.firstChild.style.transition = `width ${target}s linear`; bar.firstChild.style.width = '100%'; }, PRONTI * 1000);
    timer = setTimeout(() => busy === btn && stop(), (PRONTI + target + 0.9) * 1000);
  };
  return out;
}
