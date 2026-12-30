// Doppiando — la pagina della community.
import { $, h } from './ui.js';

export const REPO = 'https://github.com/gabrielevierti/doppiando';

export function openCommunity() {
  const v = $('#v-community');
  if (v.dataset.pronta) return;
  v.dataset.pronta = '1';
  const fuori = (href, t) => h('a.btn', { href, target: '_blank', rel: 'noopener' }, t);
  v.append(h('div.pagina', {},
    h('h1.titolone', { id: 't-community' }, 'Un progetto di tutti'),
    h('p.mut.sommario', {}, 'Doppiando è gratuito e aperto. Cresce con le scene, le lezioni e le correzioni di chi lo usa.'),
    h('div.porte', { style: { margin: '1.6rem 0' } },
      h('div.esercizio', {}, h('h3', {}, 'Fatti ascoltare'), h('p.mut', {}, 'Pubblica il tuo video doppiato dove preferisci e lascia il link nelle discussioni: ci si danno pareri a vicenda.'), fuori(REPO + '/discussions', 'Apri le discussioni')),
      h('div.esercizio', {}, h('h3', {}, 'Proponi una scena'), h('p.mut', {}, 'Hai adattato bene un pezzo di un film della cineteca? Dal leggio apri «Altro», poi «Mix, effetti ed esportazione», ed esporta «Solo il copione» e allegalo: può entrare nel catalogo, con il tuo nome.'), fuori(REPO + '/issues/new?title=' + encodeURIComponent('Nuova scena: ') + '&body=' + encodeURIComponent('Film della cineteca:\nMinuto di inizio e fine:\n\nAllega qui il file .copione.json esportato dalla Regia.'), 'Proponi una scena')),
      h('div.esercizio', {}, h('h3', {}, 'Correggi una lezione'), h('p.mut', {}, 'Le lezioni sono semplici file di testo: si modificano direttamente su GitHub, senza installare niente.'), fuori(REPO + '/tree/main/academy', 'I testi dell’academy')),
      h('div.esercizio', {}, h('h3', {}, 'Segnala un problema'), h('p.mut', {}, 'Qualcosa non funziona? Scrivi che browser usi e che cosa stavi facendo.'), fuori(REPO + '/issues/new', 'Apri una segnalazione'))),
    h('h2', { style: { marginTop: '2rem' } }, 'Sei del mestiere?'),
    h('p', {}, 'Doppiatori, direttori, adattatori, fonici, insegnanti di dizione: se volete correggere una lezione, registrare un consiglio o tenere un incontro aperto, questo spazio è fatto apposta. Le lezioni restano gratuite e con licenza libera, con il vostro nome in chiaro.'),
    h('h2', { style: { marginTop: '2rem' } }, 'Regole della casa'),
    h('ul', {}, h('li', {}, 'Si critica il take, mai la persona.'), h('li', {}, 'Niente materiale protetto: video e audio dei film che possiedi restano sul tuo computer. Il copione si può condividere.'), h('li', {}, 'Niente voci clonate o sintetiche spacciate per proprie.'))));
}
