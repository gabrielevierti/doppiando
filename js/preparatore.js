// Doppiando — da un pezzo di film a una scena pronta: tutto in automatico, tutto nel browser.
// Lo usano la pagina «Importa», la cineteca e le scene del catalogo.
import { envelope, mono, encodeWav, fmtSec } from './dsp.js';
import { buildLines, rimettiATempo, assegnaVoci, sottotitoliInBattute, linguaTesto, accosta } from './analisi.js';
import { apriFilm, tracciaMigliore, audioPezzo, ritaglia, fotogramma } from './media.js';
import { db, saveProject, uid } from './store.js';
import { CHAR_COLORS, forgetMedia } from './pack.js';

const SR = 44100;
const MODELLO = [
  'models/UVR-MDX-NET-Inst_HQ_3.onnx',
  'https://huggingface.co/Acapellas/uvr5-models/resolve/main/UVR-MDX-NET-Inst_HQ_3.onnx',
];

/** I passi della preparazione, con il nome da mostrare. */
export const PASSI = {
  video: 'Ritaglio la scena dal film',
  audio: 'Estraggo l’audio',
  sep: 'Separo le voci da musica ed effetti',
  asr: 'Ascolto e scrivo le battute',
  trad: 'Preparo la bozza in italiano',
  righe: 'Metto a tempo e riconosco chi parla',
};

let gpu = null;
/** C'è una scheda video utilizzabile? Decide se conviene separare le voci senza chiedere. */
export async function haGpu() {
  if (gpu === null) { try { gpu = !!(await navigator.gpu?.requestAdapter()); } catch { gpu = false; } }
  return gpu;
}
const piccolo = () => matchMedia('(pointer: coarse)').matches && (navigator.deviceMemory || 4) <= 4;

export class Preparazione {
  /** `onPasso(id, stato, nota, p)`: stato = in-corso | fatto | saltato | errore. */
  constructor(onPasso = () => {}) { this.onPasso = onPasso; this.workers = new Map(); this.annullata = false; this.avvisi = []; }

  annulla() { this.annullata = true; for (const w of this.workers.values()) { w.terminate(); w._ko?.(new Error('annullato')); } this.workers.clear(); }
  /** Interrompe un passo lento e va avanti senza. */
  salta(id) { const w = this.workers.get(id); if (!w) return; w.terminate(); this.workers.delete(id); w._ko?.(new Error('saltato')); }

  _worker(id, file, msg, onProgress) {
    return new Promise((ok, ko) => {
      const w = new Worker(new URL(file, import.meta.url), { type: 'module' });
      w._ko = ko;
      this.workers.set(id, w);
      const via = () => { w.terminate(); this.workers.delete(id); };
      w.onmessage = (e) => { const m = e.data; if (m.type === 'progress') onProgress?.(m); else { via(); m.type === 'done' ? ok(m) : ko(new Error(m.message)); } };
      w.onerror = (e) => { via(); ko(new Error(e.message || 'il calcolo in background non parte (serve un browser recente)')); };
      w.postMessage(msg);
    });
  }
  _check() { if (this.annullata) throw new Error('annullato'); }

  /**
   * Prepara la scena. `film` = quello di apriFilm (oppure `src` da aprire).
   * battute: già scritte (catalogo o pack), con tempi relativi all'inizio del pezzo.
   * cue / cueOrig: sottotitoli del film intero, in italiano (o altra lingua) e in originale.
   */
  async esegui({ film, src, from, to, traccia, separa = 'auto', lingua = '', modello = 'auto', voci = 'auto', battute = null, personaggi = null, cue = null, cueOrig = null, traduci = true }) {
    const P = this.onPasso, dur = +(to - from).toFixed(3);
    const mio = !film;
    film ||= await apriFilm(src);
    try {
      this._check();
      // video: va in parallelo al resto, usa un'altra parte della macchina
      P('video', 'in-corso', '', 0);
      const clipP = ritaglia(film, from, to, (p) => P('video', null, null, p))
        .then((r) => {
          if (r) P('video', 'fatto', `${(r.blob.size / 1048576).toFixed(1).replace('.', ',')} MB`, 1);
          else if (typeof film.src === 'string') P('video', 'errore', 'Questo browser non riesce a ritagliarlo.', 1);
          else P('video', 'saltato', 'Uso il file così com’è.', 1);
          return r;
        });
      const posterP = fotogramma(film, from + Math.min(dur * 0.4, 6)).catch(() => null);
      // audio
      P('audio', 'in-corso', '', 0);
      const [L, R] = await audioPezzo(film, traccia || tracciaMigliore(film.tracce), from, to, (p) => P('audio', null, null, p));
      this._check();
      P('audio', 'fatto', fmtSec(dur), 1);
      // separazione
      let bed = null;
      const fare = separa === 'si' || (separa === 'auto' && ((await haGpu()) || !piccolo()));
      if (fare) {
        P('sep', 'in-corso', 'Preparo il modello…', 0);
        try {
          const r = await this._worker('sep', './separatore.worker.js', { left: L.slice(), right: R.slice(), urls: MODELLO.map((u) => new URL(u, document.baseURI).href) }, (m) => P('sep', null, m.note, m.phase === 'run' ? m.p : m.p * 0.3));
          bed = [r.bedL, r.bedR];
          P('sep', 'fatto', r.ep === 'webgpu' ? 'Fatto con la scheda video.' : 'Fatto.', 1);
        } catch (e) {
          this._check();
          if (e.message === 'saltato') P('sep', 'saltato', 'Saltata: l’originale si abbassa sotto la tua voce.', 1);
          else { P('sep', 'errore', 'Non riuscita: ' + e.message, 1); this.avvisi.push('Le voci non si sono separate: mentre parli l’audio originale si abbassa, musica compresa.'); }
        }
      } else P('sep', 'saltato', separa === 'auto' ? 'Su questo dispositivo sarebbe troppo lenta: l’originale si abbassa sotto la tua voce.' : 'Scelto di non separare.', 1);
      this._check();
      let voice = null;
      if (bed) { voice = new Float32Array(L.length); for (let i = 0; i < L.length; i++) voice[i] = (L[i] - bed[0][i] + R[i] - bed[1][i]) / 2; }
      const ref = voice || mono([L, R]), env = envelope(ref, SR), v16 = await a16k(ref);
      // battute
      let lines, linguaOrig = '';
      if (battute) {
        P('asr', 'saltato', 'Il copione c’è già.', 1); P('trad', 'saltato', '', 1);
        lines = battute.map((l) => ({ ...l }));
      } else {
        let grezze = null;
        const nel = (c) => (c || []).filter((x) => x.end > from + 0.2 && x.start < to - 0.2).map((x) => ({ ...x, start: Math.max(0, x.start - from), end: Math.min(dur, x.end - from) }));
        const daCue = sottotitoliInBattute(nel(cue)), daOrig = sottotitoliInBattute(nel(cueOrig));
        if (daCue.length || daOrig.length) {
          P('asr', 'fatto', 'Prese dai sottotitoli.', 1);
          grezze = daCue.length ? (daOrig.length ? accosta(daCue, daOrig) : daCue) : daOrig;
          linguaOrig = daCue.length ? linguaTesto(daCue.map((x) => x.text).join(' ')) || 'it' : linguaTesto(daOrig.map((x) => x.text).join(' ')) || 'en';
        } else if (lingua === 'no') {
          P('asr', 'saltato', 'Solo i tempi: il testo lo scrivi tu.', 1);
          grezze = buildLines({ chunks: [], env, duration: dur });
        } else {
          P('asr', 'in-corso', 'Preparo il modello…', 0);
          try {
            const m = modello === 'auto' ? ((await haGpu()) ? 'small' : 'base') : modello;
            const r = await this._worker('asr', './trascrittore.worker.js', { audio: v16, language: lingua || null, model: m }, (x) => P('asr', null, x.note, x.phase === 'run' ? 0.5 + x.p * 0.5 : x.p * 0.5));
            linguaOrig = r.lang || '';
            grezze = buildLines({ chunks: r.chunks, mode: r.mode, env: voice || !r.chunks.length ? env : null, duration: dur });
            P('asr', 'fatto', `${grezze.length} battute${linguaOrig ? ', in ' + (NOMI[linguaOrig] || linguaOrig) : ''}.`, 1);
          } catch (e) {
            this._check();
            P('asr', e.message === 'saltato' ? 'saltato' : 'errore', e.message === 'saltato' ? 'Saltata: solo i tempi.' : 'Non riuscita: ' + e.message, 1);
            this.avvisi.push('Il testo non è stato riconosciuto: le battute hanno i tempi giusti, le parole vanno scritte nel copione.');
            grezze = buildLines({ chunks: [], env, duration: dur });
          }
        }
        this._check();
        // bozza italiana
        if (linguaOrig && linguaOrig !== 'it' && traduci && grezze.some((l) => l.text)) {
          for (const l of grezze) l.original = l.text;
          if (linguaOrig === 'en') {
            P('trad', 'in-corso', 'Preparo il traduttore…', 0);
            try {
              const r = await this._worker('trad', './traduttore.worker.js', { righe: grezze.map((l) => l.text.replace(/\s*\/+\s*/g, ' ')) }, (x) => P('trad', null, x.note, x.phase === 'run' ? 0.5 + x.p * 0.5 : x.p * 0.5));
              r.righe.forEach((t, i) => (grezze[i].text = tipografia(t)));
              P('trad', 'fatto', 'È una bozza: adattala alla bocca.', 1);
              this.avvisi.push('La traduzione è automatica: serve come traccia. Prima di incidere sistemala nel copione, è un ottimo esercizio di adattamento.');
            } catch (e) {
              this._check();
              P('trad', 'errore', 'Non riuscita: le battute restano in originale.', 1);
              this.avvisi.push('Le battute sono in lingua originale: scrivi tu l’adattamento nel copione.');
            }
          } else { P('trad', 'saltato', `Traduco solo dall’inglese: qui l’originale è in ${NOMI[linguaOrig] || linguaOrig}.`, 1); this.avvisi.push('Le battute sono in lingua originale: scrivi tu l’adattamento nel copione.'); }
        } else P('trad', 'saltato', linguaOrig === 'it' ? 'È già in italiano.' : '', 1);
        lines = grezze.map((l, i) => ({ id: 'l' + String(i + 1).padStart(2, '0'), start: l.start, end: l.end, char: null, note: '', text: l.text, original: l.original }));
      }
      this._check();
      // tempi e personaggi
      P('righe', 'in-corso', '', 0.3);
      if (battute || cue?.length || cueOrig?.length) lines = rimettiATempo(lines, env, dur, { pulita: !!voice });
      lines = lines.map(({ _vuota, ...l }) => l);
      const v = assegnaVoci(personaggi, lines, v16, CHAR_COLORS, voci);
      P('righe', 'fatto', `${v.lines.length} battute, ${v.chars.length === 1 ? 'una voce' : v.chars.length + ' voci'}.`, 1);
      const clip = await clipP, poster = await posterP;
      // un film in rete senza il suo ritaglio non resta a tempo con l'audio: meglio dirlo che dare una scena rotta
      if (!clip && typeof film.src === 'string') throw new Error('non riesco a ritagliare il video da questo film. Riprova tra poco, o usa Chrome o Edge aggiornati');
      this._check();
      return {
        durata: dur, lines: v.lines, characters: v.chars.map(({ id, name, color }) => ({ id, name, color })), linguaOrig, avvisi: this.avvisi,
        clip: clip?.blob || null, clipDa: clip?.offset || 0, poster, from, src: film.src,
        media: bed ? { bed: buffer(bed), voice: buffer([voice]), mix: null } : { bed: null, voice: null, mix: buffer([L, R]) },
      };
    } finally { if (mio) film.chiudi(); }
  }
}

const NOMI = { it: 'italiano', en: 'inglese', fr: 'francese', es: 'spagnolo', de: 'tedesco', ja: 'giapponese', pt: 'portoghese', ru: 'russo', ko: 'coreano', zh: 'cinese' };
const tipografia = (t) => t.replace(/\.\.\./g, '…').replace(/(\p{L})'(\p{L})/gu, '$1’$2');

function buffer(chs) {
  const x = new AudioBuffer({ length: chs[0].length, numberOfChannels: chs.length, sampleRate: SR });
  chs.forEach((c, i) => x.copyToChannel(c, i));
  return x;
}

async function a16k(x) {
  const n = Math.ceil((x.length * 16000) / SR), ctx = new OfflineAudioContext(1, n, 16000), b = ctx.createBuffer(1, x.length, SR);
  b.copyToChannel(x, 0);
  const s = ctx.createBufferSource();
  s.buffer = b; s.connect(ctx.destination); s.start();
  return (await ctx.startRendering()).getChannelData(0);
}

const wav = (b) => new Blob([encodeWav(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), b.sampleRate)], { type: 'audio/wav' });

/** Versione della preparazione. Le scene fatte con una versione più vecchia si rifanno quando si aprono. */
export const PREP = 2;

/** Le scene preparate con la prima versione potevano restare agganciate al film in rete, fuori tempo: qui si ritaglia il pezzo e si salva. */
export async function riparaVideo(p, onP) {
  const film = await apriFilm(p.remoto);
  try {
    const r = await ritaglia(film, p.videoOffset, p.videoOffset + p.duration, onP);
    if (!r) throw new Error('non riesco a ritagliare il video. Riprova tra poco, o usa Chrome o Edge aggiornati');
    await db.put('media', p.id + ':video', r.blob);
    (p.mediaKeys ||= {}).video = p.id + ':video';
    p.videoOffset = r.offset; p.prep = PREP; p.mediaStamp = Date.now();
    delete p.remoto;
    forgetMedia(p.id);
    await saveProject(p);
  } finally { film.chiudi(); }
}

/** Salva nell'archivio del browser il risultato di una preparazione. `base` = campi della scena (titolo, crediti…). */
export async function salvaScena(r, base = {}) {
  const p = {
    id: uid('s-'), createdAt: Date.now(), takes: {}, zones: [], mix: { bed: 1, orig: 1, voice: 1 }, role: null, language: 'it', summary: '', credits: '', license: '',
    ...base,
    originalLanguage: r.linguaOrig || base.originalLanguage || '', duration: r.durata, videoOffset: r.clipDa || 0, prep: PREP, characters: r.characters, lines: r.lines, avvisi: r.avvisi,
  };
  const keys = {}, put = async (kind, blob) => { if (!blob) return; await db.put('media', p.id + ':' + kind, blob); keys[kind] = p.id + ':' + kind; };
  if (r.clip) await put('video', r.clip);
  else { await put('video', r.src); p.videoOffset = r.from; } // file del computer che non si ritaglia: si usa intero
  for (const k of ['bed', 'voice', 'mix']) if (r.media[k]) await put(k, wav(r.media[k]));
  await put('poster', r.poster);
  p.mediaKeys = keys;
  p.mediaStamp = Date.now();
  forgetMedia(p.id);
  await saveProject(p);
  navigator.storage?.persist?.().catch(() => {});
  return p;
}
