// Doppiando — la cineteca: film interi liberi, da cui scegliere qualunque scena.
import { $, h, toast } from './ui.js';
import { catalogo, immagine, sottotitoli, indirizzo, apriScena } from './catalogo.js';
import { conPreparazione } from './preparazione-ui.js';
import { salvaScena } from './preparatore.js';
import { selettore } from './scegli.js';
import { tesseraScena } from './tessere.js';

const GENERI = { commedia: 'Commedia', horror: 'Horror', thriller: 'Thriller', dramma: 'Dramma', fantascienza: 'Fantascienza', animazione: 'Animazione', documentario: 'Documentario' };
let nav = () => {}, giro = 0;

export async function openCineteca(id, { navigate }) {
  nav = navigate;
  const mio = ++giro, v = $('#v-cineteca'), c = await catalogo();
  if (mio !== giro) return;
  v.innerHTML = '';
  if (!id) return elenco(v, c);
  const f = c.filmPerId.get(id);
  if (!f) { toast('Questo film non è in cineteca.'); return navigate('#cineteca'); }
  await scheda(v, c, f, mio);
}

const durata = (s) => (s < 90 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`);

function elenco(v, c) {
  v.append(
    h('h1.titolone', { id: 't-cineteca' }, 'La cineteca'),
    h('p.mut.sommario', {}, `${c.film.length} film interi, tutti liberi: classici di Hollywood in pubblico dominio e corti della Blender Foundation. Apri un film, scegli una scena qualsiasi e Doppiando te la prepara.`));
  for (const [k, nome] of Object.entries(GENERI)) {
    const l = c.film.filter((x) => x.genere === k);
    if (!l.length) continue;
    v.append(h('section.scaffale', { 'aria-label': nome }, h('h2', {}, nome),
      h('div.film-griglia', {}, ...l.map((f) => {
        const n = c.scene.filter((s) => s.filmId === f.id).length;
        return h('a.film', { href: '#cineteca/' + f.id },
          h('div.film-foto', {}, h('img', { src: immagine(f), alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }), h('span', {}, durata(f.durata))),
          h('h3', {}, f.title), h('p', {}, `${f.originalTitle ? f.originalTitle + ', ' : ''}${f.year}`), h('p.film-trama', {}, f.summary),
          n ? h('p.film-scene', {}, n === 1 ? 'Una scena già scelta' : `${n} scene già scelte`) : null);
      }))));
  }
}

async function scheda(v, c, f, mio) {
  const scene = c.scene.filter((s) => s.filmId === f.id);
  const zona = h('div', {}, h('p.mut', { 'aria-live': 'polite' }, 'Carico il film e i dialoghi…'));
  v.append(
    h('a.btn.btn-piccolo', { href: '#cineteca' }, h('svg'), 'Tutta la cineteca'),
    h('h1.titolone', { id: 't-cineteca', style: { marginTop: '1rem' } }, f.title),
    h('p.mut.sommario', {}, f.summary),
    h('p.crediti-film', {}, `${f.credits.replace(/\.$/, '')}. ${f.license}. `, h('a', { href: f.source, target: '_blank', rel: 'noopener' }, 'La scheda su Wikimedia Commons')),
    scene.length ? h('section', {}, h('h2', {}, 'Scene già scelte'), h('p.mut', {}, 'Con l’adattamento italiano e le indicazioni del direttore.'), h('div.scene', {}, ...scene.map((s) => tesseraScena(s, { apri: async () => { const p = await apriScena(s); if (p) nav('#leggio/' + p.id); } })))) : '',
    h('h2', { style: { marginTop: '2rem' } }, scene.length ? 'Oppure scegline una tu' : 'Scegli la tua scena'),
    zona);
  v.querySelector('a.btn svg')?.remove();
  try {
    const [url, it, en] = await Promise.all([indirizzo(f), sottotitoli(f, 'it').catch(() => []), sottotitoli(f, 'en').catch(() => [])]);
    if (mio !== giro) return;
    const lista = it.length ? it : en;
    const vai = h('button.btn-pieno.btn-grande', { type: 'button' }, 'Prepara la scena e doppia');
    const da = lista.length ? Math.max(0, lista[Math.floor(lista.length * 0.3)].start - 1) : Math.min(f.posterAt, f.durata - 45);
    const sel = selettore({ url, durata: f.durata, cue: lista, da, a: Math.min(f.durata, da + 40), striscia: (t) => immagine(f, 250, t), onCambia: (x) => { vai.disabled = !x.ok; } });
    vai.onclick = async () => {
      const z = sel.valore();
      const r = await conPreparazione({
        titolo: f.title, immagine: immagine(f, 500, z.da + 3), nota: it.length ? 'Le battute vengono dai sottotitoli italiani: adattale alla bocca se serve.' : en.length ? 'Le battute vengono dai sottotitoli inglesi, poi le traduco: una bozza da adattare.' : 'Questo film non ha sottotitoli: ascolto e scrivo le battute io.',
        opzioni: { src: url, from: z.da, to: z.a, cue: it, cueOrig: en, lingua: it.length || en.length ? '' : f.originalLanguage },
      });
      if (!r) return;
      const m = Math.floor(z.da / 60), s = String(Math.floor(z.da % 60)).padStart(2, '0');
      const p = await salvaScena(r, { title: `${f.title}, ${m}:${s}`, credits: f.credits, license: f.license, licenseUrl: f.licenseUrl, source: f.source, originalLanguage: f.originalLanguage });
      for (const a of r.avvisi.slice(0, 1)) toast(a, 9000);
      nav('#leggio/' + p.id);
    };
    zona.replaceChildren(sel.el, h('div.importa-via.in-riga', {}, vai, h('p.mut', {}, lista.length ? (it.length ? 'Sottotitoli italiani disponibili: niente traduzione automatica.' : 'Sottotitoli inglesi disponibili: la bozza italiana la preparo io, poi la adatti.') : 'Per questo film non ci sono sottotitoli: scegli il pezzo guardando il video.')));
  } catch (e) {
    console.error(e);
    zona.replaceChildren(h('p.avviso.rosso', {}, 'Il film non si carica: ' + e.message + '.'), h('button', { type: 'button', onclick: () => openCineteca(f.id, { navigate: nav }) }, 'Riprova'));
  }
}
