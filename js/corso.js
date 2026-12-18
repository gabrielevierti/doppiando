// Doppiando — corso, palestra e community: le pagine da leggere.
import { $, h, toast } from './ui.js';
import { engine } from './audio.js';
import { prefs, listProjects } from './store.js';
import { builtinPacks, activeTake } from './pack.js';
import { activity, envelope, encodeWav, speechThreshold, fmtSec } from './dsp.js';

export const REPO = 'https://github.com/gabrielevierti/doppiando';
const done = new Set(prefs.read('corso', []));

export function openPagina(kind) {
  engine.stop();
  const v = $('#v-' + kind);
  if (kind === 'corso' && v.dataset.pronta) percorso();
  if (v.dataset.pronta) return;
  v.dataset.pronta = '1';
  if (kind === 'corso') corso(v);
  if (kind === 'palestra') palestra(v);
  if (kind === 'community') community(v);
}

const titolo = (id, t) => h('h1', { id, style: { font: '700 clamp(2rem,4vw,3rem)/1.05 var(--f-script)', letterSpacing: '-0.03em' } }, t);

/* ---------------- corso ---------------- */
const LEZIONI = [
  ['Che cos’è il doppiaggio, e chi lo fa', `<p>Doppiare vuol dire sostituire le voci di un film con altre voci, in un’altra lingua, in modo che lo spettatore creda che quell’attore stia parlando così. È recitazione prima che tecnica: il doppiatore è un attore che lavora solo con la voce, con un vincolo in più, il tempo.</p>
<p>In sala non si è mai soli:</p><ul><li><b>Traduttore e adattatore dei dialoghi</b>: traduce e riscrive le battute perché abbiano il senso, la lunghezza e i movimenti di labbra giusti.</li><li><b>Direttore del doppiaggio</b>: sceglie le voci, guida l’interpretazione, decide quando il take è buono.</li><li><b>Assistente al doppiaggio</b>: prepara il piano di lavoro, divide il film in anelli, controlla il sinc durante l’incisione.</li><li><b>Fonico di sala</b>: registra. Poi vengono il <b>sincronizzatore</b> e il <b>fonico di mix</b>, che rifiniscono e mescolano voci, musica ed effetti.</li></ul>
<p>Due parole che sentirai sempre: l’<b>anello</b>, il pezzetto di scena su cui si lavora (una volta era davvero un anello di pellicola che girava in proiezione), e il <b>turno</b>, la seduta di lavoro in sala, tradizionalmente di tre ore.</p>`],
  ['La voce è uno strumento: fiato e riscaldamento', `<p>Una voce stanca o piatta, o che si mangia i finali, quasi sempre ha un problema di fiato. Si respira in basso: l’aria gonfia pancia e fianchi, le spalle restano ferme. Il fiato va dosato per arrivare in fondo alla battuta senza crollare sull’ultima parola.</p>
<ul><li>Scalda sempre prima di incidere: bastano cinque minuti, li trovi nella <a href="#palestra">palestra</a>.</li><li>Bevi acqua a temperatura ambiente. Evita di schiarirti la gola di continuo: irrita le corde vocali.</li><li>Si recita in piedi o seduti dritti, con il petto libero. La voce segue il corpo: se il personaggio corre, muoviti un po’ anche tu.</li><li>Se fa male, fermati. La voce non si forza mai.</li></ul>`],
  ['Dizione: l’italiano senza cadenza', `<p>Nel doppiaggio si usa un italiano neutro, senza inflessioni regionali. Non è questione di «parlare bene»: una cadenza mette il personaggio in una città precisa, e il pubblico la sente subito.</p>
<ul><li><b>E e O aperte o chiuse</b>: <i>pèsca</i> e <i>pésca</i> non sono la stessa parola. Non si improvvisa: si controlla sul dizionario di pronuncia e si allena l’orecchio.</li><li><b>S e Z sorde o sonore</b>: <i>casa</i>, <i>rosa</i>, <i>zio</i>, <i>zero</i> cambiano da regione a regione.</li><li><b>Raddoppiamenti</b>: «a casa» si dice <i>a ccasa</i>. Al Nord tende a sparire, altrove si esagera.</li><li><b>Finali</b>: l’ultima sillaba deve arrivare intera, non spegnersi.</li></ul>
<p>Metodo: registra dieci righe di un libro, riascoltale il giorno dopo, segna cosa ti suona «di casa tua», correggi una cosa alla volta.</p>`],
  ['Leggere il copione', `<p>Il copione di doppiaggio è diviso in anelli numerati ed è scritto per essere letto al volo, con lo sguardo che va su e giù tra leggio e schermo. Accanto alle battute ci sono indicazioni tecniche; le più comuni:</p>
<table><tr><th>Segno</th><th>Significato</th></tr><tr><td><code>(IC)</code></td><td>In campo: il personaggio si vede, il labiale conta.</td></tr><tr><td><code>(FC)</code></td><td>Fuori campo: si sente ma non si vede. Più libertà sul sinc.</td></tr><tr><td><code>(DS)</code></td><td>Di spalle: è in scena ma la bocca non si vede.</td></tr><tr><td><code>(SOVR)</code></td><td>Sovrapposto alla battuta di un altro.</td></tr><tr><td><code>(FIATO)</code> <code>(RIDE)</code></td><td>Respiri, versi e reazioni: si recitano come le parole.</td></tr><tr><td><code>/</code> e <code>//</code></td><td>Pausa breve e pausa lunga dentro la battuta.</td></tr><tr><td><code>…</code></td><td>Sospensione o battuta interrotta.</td></tr></table>
<div class="copione-es">ANELLO 12          00:04:10

SCIAMANO   (FC) Questa lama / ha un passato oscuro.
SINTEL     (IC) Grazie.
SCIAMANO   (IC) Qualcuno di molto caro? / Un’anima gemella?</div>
<p>Abituati a segnare a matita dove respiri e quali parole porti: in sala non c’è tempo di pensarci.</p>`],
  ['Il sinc: attacco, lunghezza, labiale', `<p>Sinc vuol dire che la tua voce sta sulla bocca dell’attore. Si controllano tre cose, in quest’ordine:</p>
<ol><li><b>Attacco</b>: parti quando lui apre la bocca. È l’errore che si nota di più.</li><li><b>Lunghezza</b>: finisci quando la chiude. Né bocca che si muove a vuoto, né voce su bocca chiusa.</li><li><b>Labiali</b>: su P, B e M le labbra si chiudono, e in primo piano si vede. L’adattatore cerca di far cadere una labiale italiana dove c’è nell’originale; tu devi appoggiarti lì.</li></ol>
<p>Poi c’è il <b>ritmo interno</b>: pause, accelerazioni, esitazioni. Se l’attore si ferma a metà frase ti fermi anche tu, altrimenti bocca e voce raccontano due cose diverse.</p>
<p>Al leggio di Doppiando la parola da dire si accende mentre passa, e dopo ogni take le note a matita ti dicono se sei partito tardi o hai sforato. La forma d’onda mette la tua voce (corallo) sopra l’originale (verde acqua): dove non combaciano, lì c’è da lavorare. Sono un aiuto per l’orecchio, non un giudice.</p>`],
  ['Recitare al leggio', `<p>In sala il metodo è sempre lo stesso: <b>si guarda</b> l’anello in originale, <b>si prova</b> una o due volte a muto, <b>si incide</b>.</p>
<ul><li>Guardando l’originale non ascoltare le parole, ascolta l’<b>intenzione</b>: cosa vuole il personaggio da chi ha davanti? È quella che devi rifare, non il timbro dell’attore.</li><li>Guarda gli <b>occhi</b> e il corpo, non solo la bocca: un respiro prima di parlare o uno sguardo che scappa sono già la battuta.</li><li>Non leggere: una voce che legge si riconosce subito. Impara la battuta nei secondi di prova e dilla guardando lo schermo.</li><li><b>Distanza</b>: una spanna dal microfono per il parlato normale. Ti allontani e giri un po’ la testa quando alzi la voce, ti avvicini per un sussurro.</li><li>Niente rumori: vestiti che frusciano, fogli, piedi. Il copione non si gira durante la battuta.</li></ul>
<p>E si accetta la correzione. «Rifacciamola più piccola», «meno cantata», «più dentro»: il direttore sente quello che tu da dentro non puoi sentire.</p>`],
  ['Gli effetti: quando la voce non arriva «pulita»', `<p>Non tutte le battute si dicono davanti a un microfono in una stanza zitta. Un personaggio parla al telefono, un altro predica in una chiesa, un terzo pensa ad alta voce. In un doppiaggio vero la tua voce viene incisa pulita e l’effetto lo aggiunge il fonico di mix. Funziona così anche qui.</p>
<ul><li><b>Recita comunque per l’ambiente</b>: al telefono si parla più vicini e più asciutti, in una navata si scandisce, a distanza si proietta senza urlare. L’effetto aiuta, ma l’intenzione è tua.</li><li><b>Un effetto per battuta</b>: al leggio scegli l’effetto nel riquadro sotto la battuta.</li><li><b>Un effetto che cambia</b>: in regia l’effetto è una zona sulla linea del tempo. Sposti i bordi, scegli quanto entra e in quanto tempo sfuma. Esempio: un personaggio entra in chiesa a metà battuta, la zona «Chiesa» comincia lì e sale in un secondo.</li></ul>`],
  ['Farsi un angolo per incidere a casa', `<p>Per esercitarsi non serve uno studio. Servono tre cose, in ordine di importanza:</p>
<ol><li><b>Una stanza che non rimbomba</b>: piccola, con tende, tappeto, un armadio aperto pieno di vestiti davanti a te. Conta più del microfono.</li><li><b>Cuffie chiuse</b>: per sentire la scena senza che rientri nel microfono.</li><li><b>Un microfono decente</b>: per cominciare va bene anche quello degli auricolari. Un microfono USB a condensatore con filtro antipop è il passo successivo.</li></ol>
<p>Tieni il microfono un po’ di lato rispetto alla bocca, così le P e le B non «sparano». Controlla il livello: i picchi non devono mai toccare il rosso. Spegni ventole, frigo e notifiche.</p>
<p>Nel doppiaggio vero la voce va sopra la <b>colonna internazionale</b>, cioè musica ed effetti senza dialoghi. Doppiando la ricava separando le voci con l’intelligenza artificiale: non è perfetta come quella di uno studio, ma per allenarsi basta.</p>`],
  ['E adesso? Allenarsi con criterio', `<p>Un piano semplice per il primo mese:</p><ul><li><b>Ogni giorno, 10 minuti</b>: fiato, uno scioglilingua, dieci coppie di vocali.</li><li><b>Tre volte a settimana</b>: una scena al leggio. Sempre la stessa per una settimana: il progresso si sente rifacendo, non cambiando scena.</li><li><b>Una volta a settimana</b>: riascolta un take di sette giorni prima e scrivi cosa cambieresti.</li></ul>
<p>Leggi ad alta voce, tanto: romanzi, teatro, anche il giornale. Guarda i film doppiati chiudendo gli occhi sulle scene che ti colpiscono e chiediti perché funzionano.</p>
<p>Se vuoi farne un mestiere, la strada passa dalla recitazione: una scuola di teatro o di doppiaggio seria, dove qualcuno ti corregge dal vivo, e poi tante ore in sala ad ascoltare. Diffida di chi promette lavoro in cambio di un corso. Doppiando serve ad arrivarci allenato, e a divertirti nel frattempo.</p>`],
];

function corso(v) {
  const bar = h('i');
  const upd = () => { bar.style.width = (done.size / LEZIONI.length) * 100 + '%'; prefs.write('corso', [...done]); };
  v.append(h('div.pagina', {},
    titolo('t-corso', 'Il percorso'),
    h('p.mut', { style: { fontSize: '1.08rem' } }, 'Quattro tappe, dalla prima battuta al reel da mandare in giro. Ogni tappa chiede qualche lezione, qualche scena del catalogo e un provino: le spunte si mettono da sole mentre lavori.'),
    h('div.tappe', { id: 'tappe' }),
    h('h2', { style: { marginTop: '2rem' } }, 'Le lezioni'),
    h('p.mut', { style: { fontSize: '1.08rem' } }, 'Nove lezioni brevi, in ordine. Sono una base onesta per cominciare a esercitarsi con criterio, non un sostituto della sala e di un insegnante: il mestiere si impara recitando davanti a qualcuno che ti corregge.'),
    h('div.progresso', { style: { margin: '1rem 0 1.4rem' } }, bar),
    h('div.lezioni', {}, ...LEZIONI.map(([t, html], i) => {
      const mark = h('span.fatto', {}, done.has(i) ? 'fatta' : '');
      const btn = h('button.btn-piccolo', { type: 'button' }, done.has(i) ? 'Segna come da rifare' : 'Segna come fatta');
      btn.onclick = () => { done.has(i) ? done.delete(i) : done.add(i); mark.textContent = done.has(i) ? 'fatta' : ''; btn.textContent = done.has(i) ? 'Segna come da rifare' : 'Segna come fatta'; upd(); };
      return h('details', {}, h('summary', {}, h('span.n', {}, String(i + 1)), t, mark), h('div.testo', {}, h('div', { html }), btn));
    }))));
  upd();
  percorso();
}

/* ---------------- percorso a tappe ---------------- */
function lineeMie(p) { return p.lines.filter((l) => !p.role || l.char === p.role); }
function completa(p) { const m = lineeMie(p); return m.length > 0 && m.every((l) => activeTake(p, l.id)); }

async function percorso() {
  const box = $('#tappe');
  if (!box) return;
  const [cat, projs] = await Promise.all([builtinPacks(), listProjects()]);
  const livello = new Map(cat.map((c) => [c.id, c.level]));
  const di = (lv) => projs.filter((p) => p.builtin && livello.get(p.id.replace(/^pack-/, '')) === lv);
  const fatte = (lv) => di(lv).filter(completa).length;
  const provino = (lv, min) => di(lv).some((p) => (p.provini || []).some((x) => x.media >= min));
  const takes = projs.flatMap((p) => Object.values(p.takes || {}).flatMap((s) => s.list || []));
  const lez = (a, b) => { let n = 0; for (let i = a; i <= b; i++) n += done.has(i) ? 1 : 0; return n; };
  const buone = projs.flatMap((p) => p.lines.map((l) => activeTake(p, l.id)).filter((t) => (t?.score ?? 0) >= 70)).length;
  const scena = (lv) => cat.find((c) => c.level === lv);
  const TAPPE = [
    ['Primi passi', 'Il sinc, il fiato e la prima scena intera.', [
      [lez(0, 4) === 5, `Leggi le lezioni da 1 a 5 (${lez(0, 4)} su 5)`, null],
      [fatte('base') >= 1, 'Doppia per intero una scena «Per cominciare»', scena('base')],
      [provino('base', 65), 'Supera un provino su una scena «Per cominciare» con almeno 65 di media', null]]],
    ['In sala', 'Rifare quando il direttore chiede altro.', [
      [lez(5, 6) === 2, `Leggi le lezioni 6 e 7 (${lez(5, 6)} su 2)`, null],
      [fatte('intermedio') >= 2, `Doppia per intero due scene intermedie (${Math.min(2, fatte('intermedio'))} su 2)`, scena('intermedio')],
      [takes.some((t) => t.intention), 'Rifai una battuta con un’indicazione del direttore', null],
      [provino('intermedio', 70), 'Supera un provino su una scena intermedia con almeno 70 di media', null]]],
    ['Il mestiere', 'Scene lunghe, personaggi che si sovrappongono, lavoro in coppia.', [
      [lez(7, 8) === 2, `Leggi le lezioni 8 e 9 (${lez(7, 8)} su 2)`, null],
      [fatte('avanzato') >= 1, 'Doppia per intero una scena avanzata', scena('avanzato')],
      [takes.some((t) => t.from === 'coppia'), 'Doppia una scena in coppia con un’altra persona (da Regia, «Invita a doppiare in coppia»)', null],
      [provino('avanzato', 75), 'Supera un provino su una scena avanzata con almeno 75 di media', null]]],
    ['Il tuo reel', 'Le battute migliori, montate, con il tuo nome sopra.', [
      [buone >= 6, `Metti da parte sei battute con almeno 70 (${Math.min(6, buone)} su 6)`, null],
      [prefs.read('reel-esportato', false), 'Esporta il tuo reel', { href: '#reel', title: 'Apri il reel' }]]],
  ];
  box.innerHTML = '';
  TAPPE.forEach(([t, sub, passi], i) => {
    const ok = passi.every((x) => x[0]);
    box.append(h('section', { class: 'tappa' + (ok ? ' fatta' : ''), 'aria-label': `Tappa ${i + 1}: ${t}` },
      h('h3', {}, h('span.n', {}, `Tappa ${i + 1}`), t),
      h('p.mut', { style: { margin: 0 } }, ok ? 'Fatta.' : sub),
      h('ul', {}, ...passi.map(([fatto, testo, link]) => h('li', {},
        h('span', { class: 'spunta' + (fatto ? '' : ' no'), 'aria-label': fatto ? 'fatto' : 'da fare' }, fatto ? '✓' : '○'),
        h('span', {}, testo, link ? ' ' : null, link ? h('a', { href: link.href || '#scene', onclick: link.href ? null : (e) => { e.preventDefault(); location.hash = '#scene'; setTimeout(() => { const f = document.querySelector(`.chips button[data-livello="${link.level}"]`); f?.click(); }, 60); } }, link.href ? link.title : `Vai alle scene: ${link.level === 'base' ? 'per cominciare' : link.level}`) : null))))));
  });
}

/* ---------------- palestra ---------------- */
const RISCALDAMENTO = [
  ['Fiato basso', 'Mano sulla pancia. Inspira dal naso in quattro tempi gonfiando la pancia, non le spalle. Espira su una «sss» lunga e regolare: punta a venti secondi. Cinque volte.'],
  ['Viso e mandibola', 'Sbadiglia largo, massaggia le guance, mastica un boccone immaginario esagerando. Poi labbra che vibrano («brrr») salendo e scendendo di tono.'],
  ['Lingua e risonanza', 'Fai girare la lingua davanti ai denti a bocca chiusa, dieci giri per parte. Poi una «mmm» a labbra chiuse finché senti vibrare naso e labbra, e aprila in «mmma, mmme, mmmi».'],
];
const SCIOGLILINGUA = ['Trentatré trentini entrarono a Trento, tutti e trentatré trotterellando.', 'Sopra la panca la capra campa, sotto la panca la capra crepa.', 'Apelle figlio di Apollo fece una palla di pelle di pollo.', 'Tigre contro tigre.', 'Sul tagliere l’aglio taglia, non tagliare la tovaglia.', 'Se l’arcivescovo di Costantinopoli si disarcivescoviscostantinopolizzasse, vi disarcivescoviscostantinopolizzereste voi?'];
const COPPIE = [['pèsca (il frutto)', 'pésca (pescare)'], ['vènti (i venti)', 'vénti (il numero)'], ['lègge (lui legge)', 'légge (la norma)'], ['accètta (lui accetta)', 'accétta (la scure)'], ['bòtte (le percosse)', 'bótte (del vino)'], ['còlto (raccolto)', 'cólto (istruito)'], ['fòro (la piazza romana)', 'fóro (il buco)'], ['ròsa (il fiore)', 'rósa (da rodere)']];
const A_TEMPO = [['Non ti ho chiesto di capirmi. / Ti ho chiesto di restare.', 3.5, 'Trattenuta, quasi sottovoce.'], ['Aspetta… / hai sentito anche tu?', 3, 'Allarme: la pausa è ascolto, non vuoto.'], ['Signore e signori, tra pochi minuti atterreremo a Milano Linate.', 4.5, 'Annuncio: chiaro, sorridente, senza fretta.'], ['No, no, no! Così non va, ricominciamo da capo!', 3, 'Esasperazione, ritmo serrato.'], ['(FIATO) Ce l’abbiamo fatta. // Non ci posso credere.', 4.5, 'Parti dal respiro. Pausa lunga prima della seconda frase.']];

let busy = null;
function registratore(target) {
  const out = h('div');
  const btn = h('button.btn-rosso', { type: 'button' }, 'Incidi');
  const audio = h('audio', { controls: true, hidden: true });
  const bar = target ? h('div.tempo-barra', {}, h('i')) : null;
  const note = h('ul.note', { style: { marginTop: '.4rem' } });
  out.append(...[h('div.riga', {}, btn, audio), bar, note].filter(Boolean));
  let stopTimer = null;
  const stop = async () => {
    clearTimeout(stopTimer);
    const cap = await engine.stopCapture();
    busy = null;
    btn.textContent = 'Incidi di nuovo';
    btn.classList.add('btn-rosso');
    if (bar) { bar.firstChild.style.transition = 'none'; bar.firstChild.style.width = '0'; }
    if (!cap) return;
    if (audio.src) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(new Blob([encodeWav([cap.data], cap.sr)], { type: 'audio/wav' }));
    audio.hidden = false;
    note.innerHTML = '';
    if (target) {
      const env = envelope(cap.data, cap.sr), act = activity(env, { threshold: Math.max(0.008, speechThreshold(env)), minGap: 0.4, minLen: 0.1 });
      if (!act.length) { note.append(h('li.red', {}, 'Non si sente niente: controlla il microfono.')); return; }
      const start = act[0].start - out.startAt, len = act.at(-1).end - act[0].start;
      note.append(h('li', { class: Math.abs(start) < 0.25 ? 'blue' : 'red' }, start > 0.25 ? `Parti tardi di ${fmtSec(start)}.` : start < -0.25 ? 'Parti prima del via.' : 'Attacco a tempo.'));
      const diff = len - target;
      note.append(h('li', { class: Math.abs(diff) < 0.3 ? 'blue' : 'red' }, Math.abs(diff) < 0.3 ? `Durata giusta: ${fmtSec(len)}.` : diff > 0 ? `Lunga di ${fmtSec(diff)}: stringi.` : `Corta di ${fmtSec(-diff)}: allarga le pause.`));
    }
  };
  btn.onclick = async () => {
    if (busy === btn) return stop();
    if (busy) return toast('Finisci prima l’altra incisione.');
    try { await engine.openMic(); } catch (e) { toast(e.message, 7000); return; }
    busy = btn;
    btn.classList.remove('btn-rosso');
    if (target) {
      const ctx = engine.ctx, t0 = ctx.currentTime + 0.1;
      for (let k = 0; k < 3; k++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 1000; g.gain.value = 0.2; o.connect(g); g.connect(ctx.destination); o.start(t0 + k); o.stop(t0 + k + 0.1); }
      engine.startCapture();
      out.startAt = 3.1;
      btn.textContent = 'Tre, due, uno…';
      setTimeout(() => { if (busy !== btn) return; btn.textContent = 'Ferma'; bar.firstChild.style.transition = `width ${target}s linear`; bar.firstChild.style.width = '100%'; }, 3100);
      stopTimer = setTimeout(() => busy === btn && stop(), (3.1 + target + 1) * 1000);
    } else {
      engine.startCapture();
      btn.textContent = 'Ferma';
    }
  };
  return out;
}

function palestra(v) {
  v.append(h('div.pagina', {},
    titolo('t-palestra', 'Dieci minuti prima di entrare in sala'),
    h('p.mut', { style: { fontSize: '1.08rem' } }, 'Niente video qui: solo tu, il fiato e il microfono. Incidi, riascoltati, rifai. Riascoltarsi è la parte che insegna.'),
    h('h2', { style: { marginTop: '1.6rem' } }, 'Riscaldamento'),
    h('div.riscaldamento', {}, ...RISCALDAMENTO.map(([t, d]) => h('div.esercizio', {}, h('h3', {}, t), h('p.mut', { style: { margin: 0 } }, d)))),
    h('h2', { style: { marginTop: '1.8rem' } }, 'Scioglilingua'),
    h('p.mut', {}, 'Prima lenti e scolpiti, poi più veloci. Se inciampi hai trovato il punto su cui lavorare.'),
    h('div.esercizi', {}, ...SCIOGLILINGUA.map((t) => h('div.esercizio', {}, h('p.frase', {}, t), registratore()))),
    h('h2', { style: { marginTop: '1.8rem' } }, 'Vocali aperte e chiuse'),
    h('p.mut', {}, 'Stessa grafia, suono e significato diversi. Di’ ogni coppia in una frase e riascolta se la differenza si sente.'),
    h('div.esercizio', {}, h('table', {}, h('tr', {}, h('th', {}, 'Aperta (è, ò)'), h('th', {}, 'Chiusa (é, ó)')), ...COPPIE.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))), registratore()),
    h('h2', { style: { marginTop: '1.8rem' } }, 'Battuta a tempo'),
    h('p.mut', {}, 'In sala la battuta ha una lunghezza obbligata. Dopo i tre bip di’ la frase in modo che finisca insieme alla barra. Le barre «/» sono pause.'),
    h('div.esercizi', {}, ...A_TEMPO.map(([t, sec, how]) => h('div.esercizio', {}, h('p.mut', { style: { margin: 0, fontSize: '.92rem' } }, `${fmtSec(sec)}. ${how}`), h('p.frase', {}, t), registratore(sec))))));
}

/* ---------------- community ---------------- */
function community(v) {
  v.append(h('div.pagina', {},
    titolo('t-community', 'Un progetto di tutti'),
    h('p.mut', { style: { fontSize: '1.08rem' } }, 'Doppiando è gratuito e open source. Cresce con le scene, le lezioni e le correzioni di chi lo usa.'),
    h('div.porte', { style: { margin: '1.4rem 0' } },
      h('div.esercizio', {}, h('h3', {}, 'Proponi una scena'), h('p.mut', {}, 'Hai preparato una scena con licenza libera? Esporta il pack dalla regia e aprilo come proposta sul repository. Nel sito entrano solo video con licenza aperta o in pubblico dominio.'), h('a.btn', { href: REPO + '/issues/new?title=Nuova%20scena', target: '_blank', rel: 'noopener' }, 'Proponi una scena')),
      h('div.esercizio', {}, h('h3', {}, 'Fatti ascoltare'), h('p.mut', {}, 'Pubblica il tuo video doppiato dove preferisci e lascia il link nelle discussioni: ci si danno pareri a vicenda, con rispetto.'), h('a.btn', { href: REPO + '/discussions', target: '_blank', rel: 'noopener' }, 'Apri le discussioni')),
      h('div.esercizio', {}, h('h3', {}, 'Migliora il sito'), h('p.mut', {}, 'Correggi una lezione, aggiungi un esercizio, sistema un errore. Il sito è fatto di file semplici, senza passaggi di compilazione.'), h('a.btn', { href: REPO, target: '_blank', rel: 'noopener' }, 'Codice su GitHub'))),
    h('h2', {}, 'Dove trovare scene libere'),
    h('table', {},
      h('tr', {}, h('th', {}, 'Fonte'), h('th', {}, 'Cosa c’è'), h('th', {}, 'Licenza')),
      h('tr', {}, h('td', {}, h('a', { href: 'https://studio.blender.org/films/', target: '_blank', rel: 'noopener' }, 'Blender Studio')), h('td', {}, 'Corti animati con dialoghi veri: Sintel, Tears of Steel, Elephants Dream, Cosmos Laundromat, Sprite Fright.'), h('td', {}, 'Creative Commons Attribuzione, film per film')),
      h('tr', {}, h('td', {}, h('a', { href: 'https://commons.wikimedia.org/wiki/Category:Videos', target: '_blank', rel: 'noopener' }, 'Wikimedia Commons')), h('td', {}, 'Video liberi di ogni tipo, compresi vecchi film e cinegiornali.'), h('td', {}, 'Indicata file per file')),
      h('tr', {}, h('td', {}, h('a', { href: 'https://archive.org/details/feature_films', target: '_blank', rel: 'noopener' }, 'Internet Archive')), h('td', {}, 'Film e cartoni d’epoca caduti in pubblico dominio: ottimi per esercitarsi su attori in carne e ossa.'), h('td', {}, 'Da verificare titolo per titolo'))),
    h('h2', { style: { marginTop: '1.6rem' } }, 'Sei del mestiere?'),
    h('p', {}, 'Doppiatori, direttori, adattatori, fonici, insegnanti di dizione: se volete correggere una lezione, registrare un consiglio o tenere un incontro aperto, questo spazio è fatto apposta. Le lezioni restano gratuite e con licenza libera, con il vostro nome in chiaro.'),
    h('h2', { style: { marginTop: '1.6rem' } }, 'Regole della casa'),
    h('ul', {}, h('li', {}, 'Si critica il take, mai la persona.'), h('li', {}, 'Niente materiale protetto nel repository: video e audio dei film restano sui computer di chi li possiede.'), h('li', {}, 'Niente voci clonate o sintetiche spacciate per proprie.'))));
}
