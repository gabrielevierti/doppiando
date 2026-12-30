// Doppiando — la palestra: riscaldamento guidato, esercizi e copioni da incidere senza video.
import { $, h, toast } from './ui.js';
import { engine } from './audio.js';
import { prefs } from './store.js';
import { registratore } from './registratore.js';
import * as D from './palestra-dati.js';

const SEZIONI = [
  ['riscaldamento', 'Riscaldamento guidato', 'Otto minuti con i tempi che scorrono da soli.'],
  ['fiato', 'Fiato', 'Dosarlo, rubarlo, farlo bastare.'],
  ['articolazione', 'Articolazione', `${D.SCIOGLILINGUA.length} scioglilingua, ognuno per un suono.`],
  ['dizione', 'Dizione', 'Vocali aperte e chiuse, S e Z, raddoppiamenti.'],
  ['tempo', 'Battute a tempo', `${D.ATEMPO.length} battute con la durata obbligata.`],
  ['intenzioni', 'Intenzioni', 'Una frase qualunque, un motivo diverso ogni volta.'],
  ['versi', 'Versi e fiati', 'Tutto quello che non è parola.'],
  ['lettura', 'Prima vista', 'Un testo mai letto, senza fermarsi.'],
  ['copioni', 'Copioni', 'Spot, trailer, videogiochi, documentari, audiolibri.'],
];
const oggi = () => new Date().toISOString().slice(0, 10);
const caso = (a) => a[Math.floor(Math.random() * a.length)];
let fermaGuida = () => {};

/** Segna che oggi ti sei allenato: serve per la serie di giorni. */
function segna() {
  const g = new Set(prefs.read('giorni', []));
  if (!g.has(oggi())) { g.add(oggi()); prefs.write('giorni', [...g].slice(-400)); }
}
function serie() {
  const g = new Set(prefs.read('giorni', []));
  let n = 0;
  const d = new Date();
  if (!g.has(oggi())) d.setDate(d.getDate() - 1);
  while (g.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

const rec = (sec) => registratore(sec || null, segna);
const eserc = (testo, nota, { sec, sopra } = {}) => h('div.esercizio', {}, sopra ? h('p.sopra', {}, sopra) : null, testo ? h('p.frase', {}, testo) : null, nota ? h('p.mut', {}, nota) : null, rec(sec));

export async function openPalestra(arg) {
  engine.stop(); fermaGuida();
  const v = $('#v-palestra');
  v.innerHTML = '';
  const s = SEZIONI.find(([id]) => id === arg);
  if (!s) return copertina(v);
  const corpo = h('div.esercizi');
  v.append(h('div.pagina', {}, h('a.btn.btn-piccolo', { href: '#palestra' }, 'La palestra'), h('h1.titolone', { id: 't-palestra', style: { marginTop: '1rem' } }, s[1]), h('p.mut.sommario', {}, s[2]), corpo));
  PAGINE[s[0]](corpo);
}

function copertina(v) {
  const n = serie(), giorno = Math.floor(Date.now() / 86400000), di = (a, k) => a[(giorno * 7 + k) % a.length];
  const [f, ind, ff] = di(D.FIATO, 1), cop = Object.entries(D.COPIONI).flatMap(([g, l]) => l.map((x) => [g, ...x])), [cg, , cx, cs, cn] = di(cop, 6), sc = di(D.SCIOGLILINGUA, 2), at = di(D.ATEMPO, 3), fr = di(D.FRASI, 4), it = di(D.INTENZIONI, 5);
  v.append(h('div.pagina.larga', {},
    h('h1.titolone', { id: 't-palestra' }, 'La palestra'),
    h('p.mut.sommario', {}, 'Niente video: tu, il fiato e il microfono. Incidi, riascolta, rifai. Riascoltarsi è la parte che insegna.'),
    h('section.oggi', {},
      h('header', {}, h('h2', {}, 'L’allenamento di oggi'), h('p', {}, n > 1 ? `${n} giorni di fila.` : n === 1 ? 'Un giorno. Domani il secondo.' : 'Dieci minuti. Domani cambia.')),
      h('div.oggi-griglia', {},
        h('div.esercizio', {}, h('p.sopra', {}, 'Prima di tutto'), h('p.frase', {}, 'Riscaldamento'), h('p.mut', {}, 'Mai a freddo, nemmeno per un esercizio.'), h('a.btn.btn-pieno', { href: '#palestra/riscaldamento' }, 'Comincia')),
        eserc(ff, ind, { sopra: 'Fiato: ' + f }),
        eserc(sc[0], 'Tre volte: lenta, normale, veloce.', { sopra: 'Scioglilingua' }),
        eserc(at[0], at[2], { sopra: `A tempo: ${String(at[1]).replace('.', ',')} secondi`, sec: at[1] }),
        eserc(fr, 'Dilla ' + it + '.', { sopra: 'Intenzione' }),
        eserc(cx, cn, { sopra: `${cg}, ${String(cs).replace('.', ',')} secondi`, sec: cs }))),
    h('h2', { style: { marginTop: '2.4rem' } }, 'Tutti gli esercizi'),
    h('div.sezioni-pal', {}, ...SEZIONI.map(([id, t, sub]) => h('a', { href: '#palestra/' + id }, h('b', {}, t), h('span', {}, sub))))));
}

const PAGINE = {
  riscaldamento(box) {
    const tot = D.RISCALDAMENTO.reduce((s, x) => s + x[2], 0);
    const titolo = h('h2'), testo = h('p.guida-testo'), tempo = h('span.guida-tempo'), barra = h('i'), via = h('button.btn-pieno.btn-grande', { type: 'button' }, 'Comincia');
    const avanti = h('button', { type: 'button' }, 'Salta'), lista = h('ol.guida-lista', {}, ...D.RISCALDAMENTO.map(([t, , s]) => h('li', {}, t, h('span', {}, `${s} s`))));
    let k = 0, resta = 0, timer = null, corre = false;
    const mostra = () => {
      const [t, d, s] = D.RISCALDAMENTO[k];
      titolo.textContent = t; testo.textContent = d;
      tempo.textContent = corre || resta !== s ? resta + ' s' : `${s} s`;
      barra.style.width = ((s - resta) / s) * 100 + '%';
      [...lista.children].forEach((li, i) => (li.className = i < k ? 'fatta' : i === k ? 'qui' : ''));
    };
    const vai = (i) => {
      if (i >= D.RISCALDAMENTO.length) { ferma(); segna(); k = 0; resta = D.RISCALDAMENTO[0][2]; titolo.textContent = 'Sei caldo.'; testo.textContent = 'Un sorso d’acqua e vai al leggio.'; tempo.textContent = ''; barra.style.width = '100%'; for (const li of lista.children) li.className = 'fatta'; via.textContent = 'Rifallo'; return; }
      k = i; resta = D.RISCALDAMENTO[k][2]; mostra();
    };
    const ferma = () => { clearInterval(timer); corre = false; via.textContent = 'Riprendi'; };
    fermaGuida = ferma;
    via.onclick = () => { if (corre) return ferma(); corre = true; via.textContent = 'Pausa'; mostra(); timer = setInterval(() => { if (!box.isConnected) return ferma(); resta--; if (resta <= 0) vai(k + 1); else mostra(); }, 1000); };
    avanti.onclick = () => vai(k + 1);
    box.append(h('section.guida', {}, h('div.guida-testa', {}, titolo, tempo), testo, h('div.progresso', {}, barra), h('div.azioni', {}, via, avanti)), h('p.mut', {}, `In tutto circa ${Math.round(tot / 60)} minuti.`), lista);
    vai(0);
  },
  fiato(box) { for (const [t, d, f] of D.FIATO) box.append(eserc(f, d, { sopra: t })); },
  articolazione(box) { box.append(h('p.mut', {}, 'Prima lento e scolpito, poi a velocità normale. Se inciampi, hai trovato il punto su cui lavorare.')); for (const [t, s] of D.SCIOGLILINGUA) box.append(eserc(t, null, { sopra: 'Suoni: ' + s })); },
  dizione(box) {
    box.append(h('p.mut', {}, 'Le regole complete sono nel modulo ', h('a', { href: '#academy/dizione/2' }, 'La dizione'), ' dell’academy.'),
      h('h2', {}, 'Coppie: stessa grafia, due parole'),
      h('div.esercizio', {}, h('div.tabella', {}, h('table', {}, h('tr', {}, h('th', {}, 'Aperta'), h('th', {}, 'Chiusa')), ...D.COPPIE.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b))))), rec()),
      h('h2', {}, 'E e O dentro le frasi'), ...D.VOCALI.map(([t, n]) => eserc(t, n)),
      h('h2', {}, 'S e Z'), ...D.ESSEZETA.map(([t, n]) => eserc(t, n)),
      h('h2', {}, 'Raddoppiamenti'), ...D.RADDOPPI.map(([t, n]) => eserc(t, n)));
  },
  tempo(box) { box.append(h('p.mut', {}, 'Di’ la battuta in modo che finisca insieme alla barra. Le barre «/» nel testo sono pause.')); for (const [t, s, n] of D.ATEMPO) box.append(eserc(t, n, { sopra: `${String(s).replace('.', ',')} secondi`, sec: s })); },
  intenzioni(box) {
    const frase = h('p.frase.grande'), come = h('p.come.grande');
    const nuova = (f) => { if (f) frase.textContent = caso(D.FRASI); come.textContent = 'Dilla ' + caso(D.INTENZIONI) + '.'; };
    nuova(true);
    box.append(h('div.esercizio', {}, frase, come, h('div.riga', { style: { marginBottom: '.8rem' } }, h('button', { type: 'button', onclick: () => nuova(false) }, 'Altra intenzione'), h('button', { type: 'button', onclick: () => nuova(true) }, 'Altra frase')), rec()),
      h('p.mut', {}, 'Fai ascoltare tre versioni a qualcuno senza dirgli le intenzioni: se le indovina, ci sei.'));
  },
  versi(box) { box.append(h('p.mut', {}, 'Fallo col corpo, non con la gola. Se dopo un verso la voce graffia, fermati.')); for (const [t, n] of D.VERSI) box.append(eserc(null, n, { sopra: t })); },
  lettura(box) {
    const titolo = h('p.sopra'), testo = h('p.lettura', { hidden: true }), info = h('p.mut', { 'aria-live': 'polite' }, 'Il testo compare quando premi il pulsante. Leggi subito, ad alta voce, senza fermarti mai.');
    const zona = h('div');
    let ultimo = -1, t0 = 0;
    const via = h('button.btn-pieno.btn-grande', { type: 'button' }, 'Mostra un testo'), fine = h('button', { type: 'button', hidden: true }, 'Ho finito');
    via.onclick = () => { let i; do i = Math.floor(Math.random() * D.LETTURE.length); while (i === ultimo); ultimo = i; titolo.textContent = D.LETTURE[i][0]; testo.textContent = D.LETTURE[i][1]; testo.hidden = false; fine.hidden = false; t0 = performance.now(); info.textContent = 'Occhi avanti di quattro o cinque parole.'; via.textContent = 'Un altro testo'; zona.replaceChildren(); };
    fine.onclick = () => { const s = (performance.now() - t0) / 1000, p = testo.textContent.split(/\s+/).length, r = Math.round((p / s) * 60); fine.hidden = true; segna(); info.textContent = `${Math.round(s)} secondi, ${r} parole al minuto. ${r > 190 ? 'Veloce: rallenta, chi ascolta non ha il testo.' : r < 120 ? 'Lento: va bene per capire, ora prova a scorrere.' : 'Buon passo: è la velocità di un narratore.'} Ora rileggilo e registrati.`; zona.replaceChildren(rec()); };
    box.append(h('div.esercizio', {}, titolo, testo, info, h('div.riga', {}, via, fine), zona));
  },
  copioni(box) {
    box.append(h('p.mut', {}, 'Testi scritti apposta per allenarsi: puoi usarli anche nel tuo demo, sono liberi (CC BY-SA 4.0).'));
    for (const [g, l] of Object.entries(D.COPIONI)) box.append(h('h2', {}, g), ...l.map(([t, x, s, n]) => eserc(x, n, { sopra: `${t}, ${String(s).replace('.', ',')} secondi`, sec: s })));
  },
};
