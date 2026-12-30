// Doppiando — scegliere un pezzo dentro un film: dal copione dei sottotitoli o guardando il video.
import { h } from './ui.js';
import { fmtTime } from './dsp.js';

const MAX = 300, CONSIGLIATO = 120;

/**
 * Restituisce { el, valore() } — url del video, durata, cue = [{start,end,text}] (facoltativi),
 * striscia = funzione(secondo) → indirizzo di un'immagine, oppure elemento già pronto.
 */
export function selettore({ url, durata, cue = [], da = null, a = null, striscia = null, onCambia, riserva = null }) {
  let ini = da ?? 0, fin = a ?? Math.min(durata, da != null ? da + 40 : Math.min(durata, 60)), ancora = null;
  const breve = durata <= 240;
  if (breve && da == null) { ini = 0; fin = durata; }
  let video = h('video', { src: url, controls: true, playsinline: true, preload: 'metadata' });
  const schermo = h('div.schermo', {}, video);
  video.addEventListener('loadedmetadata', () => { try { video.currentTime = ini; } catch { /* */ } }, { once: true });
  // il browser non sa riprodurre questo contenitore (succede con gli mkv su Safari e Firefox): si guarda per fotogrammi
  if (riserva) video.addEventListener('error', () => { const v = riserva(durata); schermo.replaceChildren(v.el); video = v; v.onTempo = aggiorna; v.currentTime = ini; }, { once: true });
  const finestra = h('div.sc-finestra'), testina = h('div.sc-testina');
  const barra = h('div.sc-barra', { title: 'Clicca per andare in un punto del film' }, striscia instanceof Node ? striscia : h('div.sc-striscia', {}, ...(striscia ? Array.from({ length: 8 }, (_, i) => h('img', { src: striscia(((i + 0.5) / 8) * durata), alt: '', loading: 'lazy' })) : [])), finestra, testina);
  barra.addEventListener('pointerdown', (e) => { const r = barra.getBoundingClientRect(); video.currentTime = Math.max(0, Math.min(durata - 0.5, ((e.clientX - r.left) / r.width) * durata)); });
  let prova = false;
  const aggiorna = () => {
    testina.style.left = (video.currentTime / durata) * 100 + '%';
    if (prova && video.currentTime >= fin) { video.pause(); prova = false; }
  };
  video.addEventListener('timeupdate', aggiorna);
  const oraIni = h('b'), oraFin = h('b'), dett = h('p.sc-dettaglio', { 'aria-live': 'polite' });
  const passo = (quale, d) => h('button.btn-piccolo', { type: 'button', 'aria-label': `${quale === 'i' ? 'Inizio' : 'Fine'} ${d > 0 ? 'dopo' : 'prima'} di un secondo`, onclick: () => imposta(quale === 'i' ? ini + d : ini, quale === 'f' ? fin + d : fin, quale) }, d > 0 ? '+1 s' : '−1 s');
  const righe = [];

  function imposta(i, f, mossa) {
    ini = Math.max(0, Math.min(durata - 1, i));
    fin = Math.max(ini + 1, Math.min(durata, f));
    if (mossa) { try { video.currentTime = mossa === 'f' ? Math.max(ini, fin - 1.5) : ini; } catch { /* */ } }
    disegna();
  }
  function disegna() {
    finestra.style.left = (ini / durata) * 100 + '%';
    finestra.style.width = Math.max(0.4, ((fin - ini) / durata) * 100) + '%';
    oraIni.textContent = fmtTime(ini, 1); oraFin.textContent = fmtTime(fin, 1);
    const n = cue.filter((c) => c.end > ini + 0.2 && c.start < fin - 0.2).length, d = fin - ini;
    dett.textContent = `${d < 60 ? Math.round(d) + ' secondi' : fmtTime(d, 0) + ' minuti'}${cue.length ? `, ${n === 1 ? 'un sottotitolo' : n + ' sottotitoli'}` : ''}.${d > MAX ? ' Troppo lunga: il massimo è 5 minuti.' : d > CONSIGLIATO ? ' È lunga: la preparazione richiederà un po’, sotto i due minuti si lavora meglio.' : ''}`;
    dett.classList.toggle('errore', d > MAX);
    for (const [c, r] of righe) r.classList.toggle('dentro', c.end > ini + 0.2 && c.start < fin - 0.2);
    onCambia?.({ da: ini, a: fin, ok: d <= MAX && d >= 1 });
  }

  let copione = null;
  if (cue.length) {
    const box = h('div.sc-righe', { role: 'listbox', 'aria-label': 'Dialoghi del film' });
    for (const c of cue) {
      const r = h('button.sc-riga', { type: 'button', onclick: () => {
        // primo clic: comincia qui. Secondo clic più avanti: finisce lì
        if (ancora && c.start >= ancora.start) { imposta(Math.max(0, ancora.start - 1), c.end + 1); ancora = null; }
        else { ancora = c; imposta(Math.max(0, c.start - 1), c.end + 1, 'i'); }
        aiuto.textContent = ancora ? 'Bene. Ora clicca l’ultima battuta che vuoi.' : 'Scena scelta. Clicca un’altra battuta per ricominciare.';
      } }, h('span', {}, fmtTime(c.start, 0)), c.text.replace(/\n/g, ' '));
      righe.push([c, r]);
      box.append(r);
    }
    const aiuto = h('p.mut', { 'aria-live': 'polite' }, 'Clicca la prima battuta della scena, poi l’ultima.');
    const cerca = h('input', { type: 'search', placeholder: 'Cerca una frase', 'aria-label': 'Cerca nei dialoghi', oninput: (e) => { const q = e.target.value.trim().toLowerCase(); let primo = null; for (const [c, r] of righe) { const si = !q || c.text.toLowerCase().includes(q); r.classList.toggle('trovata', !!q && si); if (q && si && !primo) primo = r; } primo?.scrollIntoView({ block: 'center' }); } });
    copione = h('div.sc-copione', {}, h('h3', {}, 'Il copione del film'), aiuto, cerca, box);
    // porta la lista dove si guarda il video
    video.addEventListener('seeked', () => { if (document.activeElement === cerca || box.contains(document.activeElement)) return; const r = righe.find(([c]) => c.end > video.currentTime)?.[1]; if (r) box.scrollTop = r.offsetTop - box.offsetTop - 80; });
  }
  const el = h('div.sc', { class: 'sc' + (copione ? ' con-copione' : '') },
    h('div.sc-sinistra', {}, h('div.sala', { style: { padding: '.5rem' } }, schermo), barra,
      h('div.sc-punti', {},
        h('div', {}, h('span', {}, 'Inizio '), oraIni, passo('i', -1), passo('i', 1), h('button.btn-piccolo', { type: 'button', onclick: () => imposta(video.currentTime, Math.max(fin, video.currentTime + (fin > video.currentTime && fin - video.currentTime < MAX ? 0 : 40))) }, 'Comincia qui')),
        h('div', {}, h('span', {}, 'Fine '), oraFin, passo('f', -1), passo('f', 1), h('button.btn-piccolo', { type: 'button', onclick: () => imposta(video.currentTime <= ini ? Math.max(0, video.currentTime - 30) : ini, video.currentTime) }, 'Finisci qui')),
        h('button.btn-piccolo', { type: 'button', onclick: () => { video.currentTime = ini; prova = true; video.play()?.catch?.(() => {}); } }, 'Riguarda la scelta')),
      dett),
    copione);
  setTimeout(disegna, 0);
  return { el, imposta, valore: () => ({ da: +ini.toFixed(2), a: +fin.toFixed(2), ok: fin - ini <= MAX }) };
}
