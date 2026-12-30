// Doppiando — le tessere delle scene, usate in home e in cineteca.
import { h, toast } from './ui.js';

export const LIVELLI = { base: 'Per cominciare', intermedio: 'Intermedio', avanzato: 'Avanzato' };

export function avanzamento(project) {
  if (!project) return null;
  const done = project.lines.filter((l) => project.takes?.[l.id]?.active).length;
  if (!done) return null;
  return h('div.avanzamento', { role: 'img', 'aria-label': `${done} battute incise su ${project.lines.length}`, title: `${done} di ${project.lines.length} battute incise` }, h('i', { style: { width: (done / project.lines.length) * 100 + '%' } }));
}

/** Una scena del catalogo. `apri` viene chiamata al clic, `progetto` è quello già iniziato, se c'è. */
export function tesseraScena(s, { apri, progetto = null }) {
  const n = s.personaggi.length;
  const b = h('button.tessera', { type: 'button', 'aria-label': `${s.title}, da ${s.film}. ${LIVELLI[s.level] || ''}. ${s.battute} battute, ${n === 1 ? 'una voce' : n + ' voci'}` },
    h('span.tes-foto', {}, s.poster ? h('img', { src: s.poster, alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }) : null, h('span.tes-dur', {}, `${Math.round(s.durata)} s`), avanzamento(progetto)),
    h('span.tes-testo', {},
      h('span.tes-titolo', {}, s.title),
      h('span.tes-film', {}, `${s.film}${s.anno ? ', ' + s.anno : ''}`),
      h('span.tes-riga', {}, h('span', { class: 'livello-tag ' + (s.level || '') }, LIVELLI[s.level] || s.level || ''), h('span', {}, `${s.battute === 1 ? 'una battuta' : s.battute + ' battute'}, ${n === 1 ? 'una voce' : n + ' voci'}`)),
      h('span.tes-trama', {}, s.summary || '')));
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    try { await apri(); } catch (e) { console.error(e); toast('Non riesco ad aprire la scena: ' + e.message, 8000); }
    b.disabled = false;
  };
  return b;
}
