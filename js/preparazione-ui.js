// Doppiando — la finestra che mostra la preparazione di una scena, passo per passo.
import { h, toast } from './ui.js';
import { Preparazione, PASSI } from './preparatore.js';

const SEGNI = { 'in-corso': '›', fatto: '✓', errore: '!', saltato: '–' };

/**
 * Prepara una scena mostrando i progressi. Restituisce il risultato, oppure null se la persona annulla o qualcosa va storto.
 * passi = quali mostrare (per le scene del catalogo il copione c'è già).
 */
export async function conPreparazione({ titolo, immagine, nota, opzioni }) {
  const ids = opzioni.battute ? ['video', 'audio', 'sep', 'righe'] : Object.keys(PASSI);
  const righe = {};
  const salta = h('button.btn-piccolo', { type: 'button', hidden: true, onclick: () => prep.salta('sep') }, 'Salta, voglio doppiare subito');
  const lista = h('ul.lavori', {}, ...ids.map((k) => (righe[k] = h('li', {}, h('span.stato-l', {}, '·'), h('span', {}, PASSI[k]), h('span.nota'), h('div.progresso', {}, h('i'))))));
  const errore = h('p.errore', { hidden: true });
  const annulla = h('button', { type: 'button' }, 'Annulla');
  const d = h('dialog.preparazione', { 'aria-label': 'Preparo la scena' },
    immagine ? h('img', { src: immagine, alt: '' }) : null,
    h('div.pp-corpo', {}, h('h2', {}, titolo), nota ? h('p.mut', {}, nota) : null, lista, errore, h('div.dialog-azioni', {}, salta, annulla)));
  document.body.append(d);
  d.addEventListener('cancel', (e) => e.preventDefault());
  d.showModal();
  const prep = new Preparazione((id, stato, testo, p) => {
    const li = righe[id];
    if (!li) return;
    if (stato) { li.className = stato; li.querySelector('.stato-l').textContent = SEGNI[stato] || '·'; if (id === 'sep') salta.hidden = stato !== 'in-corso'; }
    if (testo != null) li.querySelector('.nota').textContent = testo;
    if (p != null) li.querySelector('.progresso i').style.width = Math.round(p * 100) + '%';
  });
  const chiudi = () => { d.close(); d.remove(); };
  return new Promise((ok) => {
    annulla.onclick = () => { prep.annulla(); chiudi(); ok(null); };
    prep.esegui(opzioni).then((r) => { chiudi(); ok(r); }, (e) => {
      if (prep.annullata) return;
      console.error(e);
      prep.annulla();
      errore.hidden = false;
      errore.textContent = 'Preparazione interrotta: ' + e.message + '.';
      annulla.textContent = 'Chiudi';
      toast('La scena non si è preparata.');
    });
  });
}
