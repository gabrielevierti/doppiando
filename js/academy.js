// Doppiando — l'academy: moduli, lezioni, quiz, glossario e il percorso a tappe.
// I testi stanno in academy/*.md: per correggerli o aggiungerne non serve toccare questo file.
import { $, h, toast } from './ui.js';
import { engine } from './audio.js';
import { prefs, listProjects } from './store.js';
import { activeTake } from './pack.js';
import { catalogo, apriScena } from './catalogo.js';
import { registratore } from './registratore.js';

const fatte = new Set(prefs.read('academy', []));
let nav = () => {}, moduli = null, giro = 0;

/* ---------------- testi ---------------- */
async function carica() {
  if (moduli) return moduli;
  const ind = await (await fetch('academy/indice.json', { cache: 'no-cache' })).json();
  const testi = await Promise.all(ind.map((m) => fetch('academy/' + m.file, { cache: 'no-cache' }).then((r) => r.text())));
  moduli = ind.map((m, i) => ({
    ...m, n: i + 1,
    lezioni: testi[i].replace(/\r/g, '').split(/^# /m).slice(1).map((t, k) => {
      const [titolo, ...resto] = t.split('\n');
      const min = resto.join('\n').match(/^\s*minuti:\s*(\d+)/)?.[1];
      return { id: `${m.id}/${k + 1}`, n: k + 1, titolo: titolo.trim(), minuti: +min || 4, corpo: resto.join('\n').replace(/^\s*minuti:.*\n/, '').trim() };
    }),
  }));
  return moduli;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[([^\]]+)\]\((#[^)\s]*|https:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u.replace(/"/g, '%22')}"${u.startsWith('#') ? '' : ' target="_blank" rel="noopener"'}>${t}</a>`)
  .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  .replace(/\*([^*\n]+)\*/g, '<i>$1</i>');

/** Un Markdown piccolo: paragrafi, elenchi, tabelle e i blocchi ::: degli esercizi. */
export function rendi(testo) {
  const out = h('div.testo'), righe = testo.split('\n');
  let i = 0;
  while (i < righe.length) {
    const r = righe[i];
    if (!r.trim()) { i++; continue; }
    if (r.startsWith(':::')) {
      const m = r.match(/^:::\s*(\S+)\s*(.*)$/), dentro = [];
      for (i++; i < righe.length && righe[i].trim() !== ':::'; i++) dentro.push(righe[i]);
      i++;
      if (m) out.append(blocco(m[1], m[2].trim(), dentro));
      continue;
    }
    const prendi = (re) => { const a = []; while (i < righe.length && re.test(righe[i])) a.push(righe[i++]); return a; };
    if (/^\|/.test(r)) {
      const t = prendi(/^\|/).filter((x) => !/^\|[\s|:-]+\|$/.test(x)).map((x) => x.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim()));
      out.append(h('div.tabella', {}, h('table', { html: t.map((c, k) => '<tr>' + c.map((x) => (k ? `<td>${inline(x)}</td>` : `<th>${inline(x)}</th>`)).join('') + '</tr>').join('') })));
    } else if (/^- /.test(r)) out.append(h('ul', { html: prendi(/^- /).map((x) => `<li>${inline(x.slice(2))}</li>`).join('') }));
    else if (/^\d+\. /.test(r)) out.append(h('ol', { html: prendi(/^\d+\. /).map((x) => `<li>${inline(x.replace(/^\d+\. /, ''))}</li>`).join('') }));
    else if (/^## /.test(r)) { out.append(h('h3', { html: inline(r.slice(3)) })); i++; }
    else out.append(h('p', { html: inline(prendi(/^(?!:::|\||- |\d+\. |## )\s*\S/).join(' ')) }));
  }
  return out;
}

function blocco(tipo, arg, righe) {
  const campi = () => Object.fromEntries(righe.map((r) => r.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2]]));
  if (tipo === 'copione') return h('pre.copione-es', {}, righe.join('\n'));
  if (tipo === 'modello') {
    const testo = righe.join('\n'), b = h('button.btn-piccolo', { type: 'button' }, 'Copia');
    b.onclick = async () => { try { await navigator.clipboard.writeText(testo); b.textContent = 'Copiato'; } catch { b.textContent = 'Selezionalo e copialo a mano'; } setTimeout(() => (b.textContent = 'Copia'), 2500); };
    return h('figure.modello', {}, h('figcaption', {}, h('b', {}, arg || 'Modello'), b), h('pre', {}, testo));
  }
  if (tipo === 'lista') {
    const chiave = 'lista-' + arg, fatti = new Set(prefs.read(chiave, []));
    return h('ul.lista-spunte', {}, ...righe.filter((r) => r.trim()).map((r, i) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: fatti.has(i), onchange: (e) => { e.target.checked ? fatti.add(i) : fatti.delete(i); prefs.write(chiave, [...fatti]); } }), h('span', { html: inline(r.trim()) })))));
  }
  if (tipo === 'nota') return h('aside.nota', {}, ...rendi(righe.join('\n')).childNodes);
  if (tipo === 'prova') {
    const c = campi();
    return h('section.prova', {}, h('h3', {}, 'Prova tu'), h('p.frase', {}, c.frase || ''), c.come ? h('p.come', {}, c.come) : null, registratore(c.secondi ? +c.secondi : null, () => prefs.write('prove', (prefs.read('prove', 0) || 0) + 1)));
  }
  if (tipo === 'compito') return h('section.compito', {}, h('h3', {}, 'Compito'), ...rendi(righe.join('\n')).childNodes);
  if (tipo === 'scena') {
    const b = h('button.btn-pieno', { type: 'button' }, 'Apri la scena'), t = h('b');
    catalogo().then((c) => { const s = c.scene.find((x) => x.id === arg); if (!s) { b.hidden = true; return; } t.textContent = s.title; b.onclick = async () => { b.disabled = true; try { const p = await apriScena(s); if (p) nav('#leggio/' + p.id); } catch (e) { toast('Non riesco ad aprire la scena: ' + e.message, 8000); } b.disabled = false; }; });
    return h('section.compito.al-leggio', {}, h('h3', {}, 'Al leggio: ', t), ...rendi(righe.join('\n')).childNodes, b);
  }
  if (tipo === 'quiz') {
    const D = righe.find((r) => r.startsWith('D:'))?.slice(2).trim() || '', sp = righe.find((r) => r.startsWith('>'))?.slice(1).trim() || '';
    const esito = h('p.quiz-esito', { hidden: true, 'aria-live': 'polite' });
    const op = righe.filter((r) => /^[-+] /.test(r)).map((r) => {
      const ok = r[0] === '+';
      const b = h('button', { type: 'button', onclick: () => {
        b.classList.add(ok ? 'giusta' : 'sbagliata');
        esito.hidden = false;
        esito.innerHTML = `<b>${ok ? 'Giusto.' : 'Non è questa.'}</b> ${ok ? inline(sp) : 'Riprova.'}`;
        if (ok) for (const x of b.parentElement.children) x.disabled = true;
      } });
      b.innerHTML = inline(r.slice(2));
      return b;
    });
    return h('section.quiz', {}, h('h3', {}, D), h('div.quiz-opzioni', {}, ...op), esito);
  }
  return h('p', {}, righe.join(' '));
}

/* ---------------- pagine ---------------- */
export async function openAcademy(arg, { navigate }) {
  nav = navigate;
  engine.stop();
  const mio = ++giro, v = $('#v-academy'), mod = await carica();
  if (mio !== giro) return;
  v.innerHTML = '';
  if (arg === 'glossario') return glossario(v);
  const tutte = mod.flatMap((m) => m.lezioni.map((l) => ({ m, l })));
  const k = tutte.findIndex(({ l }) => l.id === arg);
  if (k >= 0) return lezione(v, tutte, k);
  await copertina(v, mod, tutte);
}

async function copertina(v, mod, tutte) {
  const n = tutte.filter(({ l }) => fatte.has(l.id)).length, prossima = tutte.find(({ l }) => !fatte.has(l.id)), min = tutte.reduce((s, { l }) => s + l.minuti, 0);
  const tappe = h('div.tappe', { id: 'tappe' });
  v.append(
    h('h1.titolone', { id: 't-academy' }, 'L’academy del doppiaggio'),
    h('p.mut.sommario', {}, `${tutte.length} lezioni in ${mod.length} moduli, dal primo respiro alla prima mail a uno studio. Ogni lezione finisce con qualcosa da fare: registrarti, rispondere, aprire una scena al leggio.`),
    h('div.ac-avvio', {},
      prossima ? h('a.btn.btn-pieno.btn-grande', { href: '#academy/' + prossima.l.id }, n ? `Continua: ${prossima.l.titolo}` : 'Comincia dalla prima lezione') : h('p', {}, h('b', {}, 'Le hai fatte tutte.'), ' Torna su quelle che ti sono sembrate facili: di solito erano le più importanti.'),
      h('a.btn.btn-grande', { href: '#academy/glossario' }, 'Il glossario'),
      h('a.btn.btn-grande', { href: '#palestra' }, 'La palestra')),
    h('div.ac-avanzamento', {}, h('div.progresso', { role: 'img', 'aria-label': `${n} lezioni su ${tutte.length}` }, h('i', { style: { width: (n / tutte.length) * 100 + '%' } })), h('span', {}, `${n} su ${tutte.length} lezioni, circa ${Math.round(min / 60)} ore in tutto`)),
    h('div.moduli', {}, ...mod.map((m) => {
      const f = m.lezioni.filter((l) => fatte.has(l.id)).length;
      return h('section.modulo', { class: 'modulo' + (f === m.lezioni.length ? ' fatto' : '') },
        h('header', {}, h('span.mod-n', {}, String(m.n)), h('div', {}, h('h2', {}, m.titolo), h('p', {}, m.sotto)), h('span.mod-stato', {}, f === m.lezioni.length ? 'finito' : `${f} di ${m.lezioni.length}`)),
        h('ol', {}, ...m.lezioni.map((l) => h('li', { class: fatte.has(l.id) ? 'fatta' : '' }, h('a', { href: '#academy/' + l.id }, l.titolo), h('span', {}, `${l.minuti} min`)))));
    })),
    h('h2', { style: { marginTop: '2.4rem' } }, 'Il tuo percorso'),
    h('p.mut', {}, 'Quattro tappe, dalla prima battuta al portfolio. Le spunte si mettono da sole mentre lavori.'), tappe);
  await percorso(tappe, mod);
}

function lezione(v, tutte, k) {
  const { m, l } = tutte[k], dopo = tutte[k + 1], prima = tutte[k - 1];
  const fine = h('button.btn-pieno.btn-grande', { type: 'button', onclick: () => { fatte.add(l.id); prefs.write('academy', [...fatte]); nav(dopo ? '#academy/' + dopo.l.id : '#academy'); } }, dopo ? 'Fatta, vai avanti' : 'Fatta, torna all’academy');
  v.append(h('div.lezione', {},
    h('nav.lez-indice', { 'aria-label': 'Lezioni del modulo' },
      h('a', { href: '#academy' }, 'L’academy'), h('p', {}, `${m.n}. ${m.titolo}`),
      h('ol', {}, ...m.lezioni.map((x) => h('li', { class: (x === l ? 'qui' : '') + (fatte.has(x.id) ? ' fatta' : '') }, h('a', { href: '#academy/' + x.id, 'aria-current': x === l ? 'page' : null }, x.titolo))))),
    h('article', {},
      h('h1.titolone', { id: 't-academy' }, l.titolo),
      h('p.lez-info', {}, `Lezione ${l.n} di ${m.lezioni.length}, ${l.minuti} minuti`),
      rendi(l.corpo),
      h('div.lez-fondo', {}, prima ? h('a.btn', { href: '#academy/' + prima.l.id }, 'Precedente') : h('span'), fine),
      dopo ? h('p.mut', {}, `Poi: ${dopo.l.titolo}.`) : null)));
}

async function glossario(v) {
  const voci = await (await fetch('academy/glossario.json', { cache: 'no-cache' })).json();
  const dl = h('dl.glossario');
  const disegna = (q = '') => {
    const x = q.trim().toLowerCase(), l = voci.filter(([a, b]) => !x || a.toLowerCase().includes(x) || b.toLowerCase().includes(x));
    dl.replaceChildren(...(l.length ? l.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b))) : [h('p.vuoto', {}, 'Nessuna voce. Se manca una parola, proponila nella community.')]));
  };
  v.append(h('div.pagina', {}, h('a.btn.btn-piccolo', { href: '#academy' }, 'L’academy'), h('h1.titolone', { id: 't-academy', style: { marginTop: '1rem' } }, 'Il glossario'), h('p.mut.sommario', {}, `${voci.length} parole che sentirai in sala.`),
    h('input', { type: 'search', placeholder: 'Cerca una parola', 'aria-label': 'Cerca nel glossario', style: { width: '100%', maxWidth: '26rem' }, oninput: (e) => disegna(e.target.value) }), dl));
  disegna();
}

/* ---------------- percorso a tappe ---------------- */
const mie = (p) => p.lines.filter((l) => !p.role || l.char === p.role);
const completa = (p) => { const m = mie(p); return m.length > 0 && m.every((l) => activeTake(p, l.id)); };

async function percorso(box, mod) {
  const [cat, projs] = await Promise.all([catalogo(), listProjects()]);
  const livello = new Map(cat.scene.map((c) => [c.id, c.level])), idCat = (p) => p.catalogo || (p.builtin ? p.id.replace(/^pack-/, '') : null);
  const di = (lv) => projs.filter((p) => livello.get(idCat(p)) === lv), fin = (lv) => di(lv).filter(completa).length;
  const provino = (lv, min) => di(lv).some((p) => (p.provini || []).some((x) => x.media >= min));
  const takes = projs.flatMap((p) => Object.values(p.takes || {}).flatMap((s) => s.list || []));
  const lez = (...ids) => { const l = mod.filter((m) => ids.includes(m.n)).flatMap((m) => m.lezioni); return [l.filter((x) => fatte.has(x.id)).length, l.length]; };
  const buone = projs.flatMap((p) => p.lines.map((l) => activeTake(p, l.id)).filter((t) => (t?.score ?? 0) >= 70)).length;
  const scene = (lv, t) => h('button.link', { type: 'button', onclick: () => document.dispatchEvent(new CustomEvent('doppiando:livello', { detail: lv })) }, t);
  const mo = (nome, ...ids) => { const [a, b] = lez(...ids); return [a === b, `${nome} (${a} su ${b})`, null]; };
  const TAPPE = [
    ['Primi passi', 'Lo strumento, il copione e la prima scena intera.', [
      mo('Moduli da 1 a 4', 1, 2, 3, 4),
      [fin('base') >= 1, 'Doppia per intero una scena «Per cominciare»', scene('base', 'Vai alle scene')],
      [provino('base', 65), 'Supera un provino su una scena «Per cominciare» con almeno 65 di media', null]]],
    ['In sala', 'Il sinc, l’intenzione, e rifare quando il direttore chiede altro.', [
      mo('Moduli 5 e 6', 5, 6),
      [fin('intermedio') >= 2, `Doppia per intero due scene intermedie (${Math.min(2, fin('intermedio'))} su 2)`, scene('intermedio', 'Vai alle scene')],
      [takes.some((t) => t.intention), 'Rifai una battuta con un’indicazione del direttore', null],
      [provino('intermedio', 70), 'Supera un provino su una scena intermedia con almeno 70 di media', null]]],
    ['Il mestiere', 'Generi diversi, adattamento, lavoro in coppia.', [
      mo('Moduli 7, 8 e 9', 7, 8, 9),
      [fin('avanzato') >= 1, 'Doppia per intero una scena avanzata', scene('avanzato', 'Vai alle scene')],
      [projs.some((p) => !p.builtin && !p.catalogo && completa(p)), 'Doppia una scena scelta o importata da te', h('a', { href: '#cineteca' }, 'Apri la cineteca')],
      [takes.some((t) => t.from === 'coppia'), 'Doppia una scena in coppia (al leggio: «Altro», «Mix, effetti ed esportazione», «Invita a doppiare in coppia»)', null]]],
    ['Presentarsi', 'Il demo, la pagina, le prime mail.', [
      mo('Moduli 10, 11 e 12', 10, 11, 12),
      [buone >= 6, `Metti da parte sei battute con almeno 70 (${Math.min(6, buone)} su 6)`, null],
      [prefs.read('reel-esportato', false), 'Esporta il tuo reel', h('a', { href: '#reel' }, 'Apri il reel')]]],
  ];
  box.replaceChildren(...TAPPE.map(([t, sub, passi], i) => {
    const ok = passi.every((x) => x[0]);
    return h('section', { class: 'tappa' + (ok ? ' fatta' : ''), 'aria-label': `Tappa ${i + 1}: ${t}` },
      h('h3', {}, h('span.n', {}, `Tappa ${i + 1}`), t), h('p.mut', { style: { margin: 0 } }, ok ? 'Fatta.' : sub),
      h('ul', {}, ...passi.map(([f, testo, link]) => h('li', {}, h('span', { class: 'spunta' + (f ? '' : ' no'), 'aria-label': f ? 'fatto' : 'da fare' }, f ? '✓' : '○'), h('span', {}, testo, link && !f ? ' ' : null, link && !f ? link : null)))));
  }));
}
