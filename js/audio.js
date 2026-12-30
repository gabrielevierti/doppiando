// Doppiando — motore audio: microfono, trasporto agganciato al video, mix della scena.
import { voiceBus, schedule } from './fx.js';
import { prefs } from './store.js';

const WORKLETS = new URL('./worklets.js', import.meta.url).href;

// v2: si parte in meno di un secondo e in silenzio. Chi aveva salvato le vecchie impostazioni (tre bip, tre secondi) passa a queste.
const PREDEFINITE = { v: 2, preroll: 0.8, tail: 0.6, beeps: false, guide: 0, altri: true, riascolta: false, modo: 'una', latencyMs: 0, micId: '', karaoke: true };
const salvate = prefs.read('settings', {});
export const settings = Object.assign({}, PREDEFINITE, salvate.v === 2 ? salvate : { latencyMs: salvate.latencyMs || 0, micId: salvate.micId || '', guide: salvate.guide || 0 });
export const saveSettings = () => prefs.write('settings', settings);

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/** Porta il video su un istante e aspetta che il fotogramma ci sia davvero. */
export async function posiziona(video, t, ms = 4000) {
  video.pause();
  video.playbackRate = 1;
  if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - t) < 0.02) return true;
  if (video.readyState < 1 && !(await arriva(video, 'loadedmetadata', ms, () => video.readyState >= 1))) return false;
  const ok = arriva(video, 'seeked', ms, () => !video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - t) < 0.05);
  try { video.currentTime = t; } catch { return false; }
  return ok;
}
function arriva(video, evento, ms, gia) {
  return new Promise((ok) => {
    const fine = (v) => { clearTimeout(t); clearInterval(c); video.removeEventListener(evento, si); ok(v); }, si = () => fine(true);
    const t = setTimeout(() => fine(false), ms), c = setInterval(() => { if (gia()) fine(true); }, 60);
    video.addEventListener(evento, si);
  });
}

/** Fa partire il video e dice, appena si muove, quale istante è sullo schermo e quando: { media, perf }. */
async function parte(video, da, ms = 1500) {
  const limite = performance.now() + ms, conFotogrammi = 'requestVideoFrameCallback' in video && document.visibilityState === 'visible';
  try { await Promise.race([video.play(), pausa(ms)]); } catch { return null; }
  while (performance.now() < limite) {
    if (conFotogrammi) {
      const f = await Promise.race([new Promise((r) => video.requestVideoFrameCallback((ora, m) => r({ media: m.mediaTime, perf: m.expectedDisplayTime || ora }))), pausa(400)]);
      if (f && f.media > da + 0.005) return f;
      if (!f && video.currentTime > da + 0.03) return { media: video.currentTime, perf: performance.now() };
    } else {
      if (video.currentTime > da + 0.03) return { media: video.currentTime, perf: performance.now() };
      await pausa(8);
    }
  }
  return null;
}

/** Inviluppo per righe: `base` fuori dagli intervalli, `v` dentro, rampe brevi ai bordi. */
function intervalPoints(intervals, base, v, ramp = 0.06) {
  if (!intervals.length || base === v) return [[0, base]];
  const iv = intervals.slice().sort((a, b) => a[0] - b[0]);
  const w = (t) => {
    let m = 0;
    for (const [a, e] of iv) {
      const x = t < a - ramp || t > e + ramp ? 0 : t < a ? (t - (a - ramp)) / ramp : t <= e ? 1 : 1 - (t - e) / ramp;
      if (x > m) m = x;
    }
    return m;
  };
  const ts = [...new Set(iv.flatMap(([a, e]) => [a - ramp, a, e, e + ramp]).map((t) => Math.max(0, t)))].sort((a, b) => a - b);
  return ts.map((t) => [t, base + (v - base) * w(t)]);
}

/**
 * Costruisce il mix della scena su un contesto (dal vivo o offline).
 * t0 = tempo di scena che parte all'istante `when` del contesto.
 */
export function sceneGraph(ctx, dest, { media, takes, lines, zones, mix, t0, when, until, replaced = new Set(), guide = 0, beeps = [] }) {
  const sources = [], master = ctx.createGain();
  master.connect(dest);
  const start = (buf, out, sceneAt = 0) => {
    if (!buf) return null;
    const end = sceneAt + buf.duration;
    if (end <= t0 || (until != null && sceneAt >= until)) return null;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(out);
    if (sceneAt >= t0) s.start(when + (sceneAt - t0));
    else s.start(when, t0 - sceneAt);
    sources.push(s);
    return s;
  };
  const repl = lines.filter((l) => replaced.has(l.id)).map((l) => [l.start - 0.05, l.end + 0.12]);
  if (media.bed) {
    const g = ctx.createGain();
    g.gain.value = mix.bed;
    g.connect(master);
    start(media.bed, g);
  } else if (media.mix) {
    // nessuna separazione: si abbassa l'originale dove c'è la tua voce
    const g = ctx.createGain();
    g.connect(master);
    schedule(g.gain, intervalPoints(repl, mix.bed, mix.bed * 0.1, 0.08), t0, when);
    start(media.mix, g);
  }
  if (media.voice) {
    const g = ctx.createGain();
    g.connect(master);
    schedule(g.gain, intervalPoints(repl, mix.orig, guide), t0, when);
    start(media.voice, g);
  }
  if (takes && takes.size) {
    const bus = voiceBus(ctx, zones, t0, when), vg = ctx.createGain();
    vg.gain.value = mix.voice;
    bus.output.connect(vg); vg.connect(master);
    for (const tk of takes.values()) {
      const g = ctx.createGain();
      g.gain.value = tk.gain ?? 1;
      g.connect(bus.input);
      start(tk.buffer, g, tk.offset);
    }
  }
  for (const at of beeps) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 1000; g.gain.value = 0.22;
    o.connect(g); g.connect(master);
    o.start(at); o.stop(at + 0.11);
    sources.push(o);
  }
  return {
    master,
    stop() { for (const s of sources) { try { s.stop(); } catch { /* già fermo */ } } try { master.disconnect(); } catch { /* */ } },
  };
}

export class Engine {
  constructor() {
    this.ctx = null;
    this.mic = null;
    this.level = 0;
    this.player = null;
  }

  /** Crea il motore senza farlo suonare: si può chiamare in ogni momento, anche prima che la persona tocchi la pagina. */
  prepara() {
    return (this._pronto ||= (async () => {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      await this.ctx.audioWorklet.addModule(WORKLETS);
      return this.ctx;
    })().catch((e) => { this._pronto = null; this.ctx = null; throw e; }));
  }

  /** Motore acceso e uscita audio davvero in moto. Senza un clic il browser lo tiene fermo: non si aspetta all'infinito. */
  async ready() {
    const ctx = await this.prepara();
    if (ctx.state !== 'running') {
      await Promise.race([ctx.resume(), pausa(2500)]);
      if (ctx.state !== 'running') throw new Error('Il browser tiene fermo l’audio finché non tocchi la pagina: premi di nuovo.');
      // cuffie Bluetooth e schede audio ci mettono un attimo a svegliarsi: si parte quando l'orologio audio cammina
      const t = ctx.currentTime;
      for (let i = 0; i < 40 && ctx.currentTime < t + 0.05; i++) await pausa(20);
    }
    return ctx;
  }

  get outLatency() { const c = this.ctx; return c ? (c.outputLatency || 0) + (c.baseLatency || 0) : 0; }

  async decode(data) {
    const ab = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
    const ctx = this.ctx || new OfflineAudioContext(2, 1, 48000);
    return await ctx.decodeAudioData(ab.slice(0));
  }

  buffer(data, sr) {
    const b = new AudioBuffer({ length: Math.max(1, data.length), numberOfChannels: 1, sampleRate: sr });
    b.copyToChannel(data, 0);
    return b;
  }

  /* ---------------- microfono ---------------- */
  async openMic() {
    await this.ready();
    if (this.mic) return this.mic;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Questo browser non dà accesso al microfono. Apri il sito in https con Chrome, Safari, Firefox o Edge recenti.');
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
    if (settings.micId) audio.deviceId = { ideal: settings.micId };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio }); }
    catch (e) {
      if (e.name === 'NotAllowedError') throw new Error('Il microfono è bloccato. Consenti l’accesso dall’icona nella barra degli indirizzi e riprova.');
      if (e.name === 'NotFoundError') throw new Error('Nessun microfono trovato. Collegane uno e riprova.');
      throw e;
    }
    const src = this.ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(this.ctx, 'registratore', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    src.connect(node); node.connect(mute); mute.connect(this.ctx.destination);
    const track = stream.getAudioTracks()[0];
    this.mic = { stream, src, node, mute, inLatency: track.getSettings?.().latency || 0.01, label: track.label, chunks: [], onStop: null };
    node.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'level') { this.level = m.peak; this.onLevel?.(m.peak); }
      else if (m.type === 'data') this.mic.chunks.push(m);
      else if (m.type === 'stopped') this.mic.onStop?.();
    };
    return this.mic;
  }

  closeMic() {
    if (!this.mic) return;
    this.mic.stream.getTracks().forEach((t) => t.stop());
    try { this.mic.src.disconnect(); this.mic.node.disconnect(); } catch { /* */ }
    this.mic = null;
  }

  startCapture() { this.mic.chunks = []; this.mic.node.port.postMessage('start'); }

  /** Ferma la cattura e restituisce i campioni con l'istante (tempo del contesto) del primo. */
  stopCapture() {
    const mic = this.mic;
    return new Promise((resolve) => {
      mic.onStop = () => {
        mic.onStop = null;
        const ch = mic.chunks;
        if (!ch.length) return resolve(null);
        const first = ch[0].frame, last = ch.at(-1), len = last.frame + last.data.length - first;
        const data = new Float32Array(len);
        for (const c of ch) data.set(c.data, c.frame - first);
        resolve({ data, sr: this.ctx.sampleRate, ctxTime: first / this.ctx.sampleRate });
      };
      mic.node.port.postMessage('stop');
    });
  }

  /* ---------------- trasporto ---------------- */
  /**
   * Suona la scena da `from` a `to`. Il video comanda la partenza: prima si porta il fotogramma giusto, poi si fa partire il video,
   * e l'audio si aggancia all'istante che è davvero sullo schermo. Così restano insieme anche se il video ci mette un attimo.
   * L'orologio può partire prima (`clockFrom`) quando la battuta è all'inizio: in quel tempo il video resta fermo sul primo fotogramma.
   */
  async play({ scene, from, to, clockFrom = from, video, videoOffset = 0, onTime, onEnd, replaced, guide = 0, withTakes = true, takes, beepAt = [], mix }) {
    this.stop();
    const player = { whenClock: 0, clockFrom, from, to, stopped: false, graph: null };
    this.player = player;
    player.stop = (ended = false) => {
      if (player.stopped) return;
      player.stopped = true;
      player.graph?.stop();
      if (video) { video.pause(); video.playbackRate = 1; }
      cancelAnimationFrame(player.raf);
      if (this.player === player) this.player = null;
      onEnd?.(ended);
    };
    let ctx;
    try { ctx = await this.ready(); } catch (e) { player.stopped = true; if (this.player === player) this.player = null; throw e; }
    if (player.stopped) return player;
    const attesaVideo = from - clockFrom > 0.01;
    let t0 = from, when;
    if (video) {
      await posiziona(video, from + videoOffset);
      if (player.stopped) return player;
    }
    if (video && !attesaVideo) {
      const f = await parte(video, from + videoOffset);
      if (player.stopped) return player;
      const anticipo = 0.03, lat = this.outLatency;
      const ora = f ? f.media - videoOffset + (performance.now() - f.perf) / 1000 : from;
      t0 = Math.max(0, ora + anticipo + lat);
      when = ctx.currentTime + anticipo;
    } else when = ctx.currentTime + 0.05 + (from - clockFrom);
    player.whenClock = when - (t0 - clockFrom);
    player.graph = sceneGraph(ctx, ctx.destination, {
      media: scene.media, takes: withTakes ? takes || scene.takes : null, lines: scene.lines, zones: scene.zones, mix: mix || scene.mix,
      t0, when, until: to, replaced, guide,
      beeps: beepAt.map((b) => player.whenClock + (b - clockFrom)).filter((b) => b > ctx.currentTime),
    });
    player.now = () => clockFrom + (ctx.currentTime - player.whenClock) - this.outLatency;
    let corretto = performance.now(), fuori = 0;
    const tick = () => {
      if (player.stopped) return;
      const t = player.now();
      if (video && t >= from) {
        const target = t + videoOffset, diff = target - video.currentTime, adesso = performance.now();
        player.scarto = diff;
        if (video.ended || (video.duration && target >= video.duration - 0.05)) { /* il video è finito, resta l'ultimo fotogramma */ }
        else if (video.paused) video.play().catch(() => {});
        else if (!video.seeking && video.readyState >= 2) {
          // un salto solo quando serve, mai a raffica: ripetuto a ogni fotogramma bloccherebbe il video
          fuori = Math.abs(diff) > 0.2 ? fuori + 1 : 0;
          if (fuori > 6 && adesso - corretto > 1200) { corretto = adesso; fuori = 0; video.playbackRate = 1; try { video.currentTime = target + 0.03; } catch { /* */ } }
          else {
            const v = Math.abs(diff) > 0.045 || (video.playbackRate !== 1 && Math.abs(diff) > 0.015) ? 1 + Math.max(-0.1, Math.min(0.1, diff)) : 1;
            if (Math.abs(video.playbackRate - v) > 0.01) video.playbackRate = v;
          }
        }
      }
      onTime?.(t);
      if (t >= to) return player.stop(true);
      player.raf = requestAnimationFrame(tick);
    };
    player.raf = requestAnimationFrame(tick);
    return player;
  }

  stop() { this.player?.stop(false); }

  /**
   * Incide una o più battute in un colpo solo. `lines` in ordine di tempo; il microfono resta aperto dall'inizio alla fine
   * e ogni battuta diventa un take separato, già riportato al tempo di scena.
   * In cuffia passa solo la colonna: mai i tuoi take, di questa o di altre battute. `mute` = battute il cui originale va zittito,
   * `takes` = voci da far sentire comunque (per esempio quelle dell'altra persona nelle scene in coppia).
   */
  async record({ scene, lines, video, videoOffset = 0, onTime, mute, takes = new Map(), preroll = settings.preroll, tail = settings.tail, autoStop = true }) {
    await this.openMic();
    const first = lines[0], last = lines.at(-1);
    const clockFrom = first.start - preroll, from = Math.max(0, clockFrom);
    const to = Math.min(scene.duration, last.end + tail);
    const beepAt = settings.beeps ? [first.start - Math.min(0.5, preroll)] : [];
    let resolveEnd;
    const done = new Promise((r) => (resolveEnd = r));
    this.startCapture();
    let quiet = 0, prevT = null;
    let p;
    try { p = await this.play({
      scene, from, to, clockFrom, video, videoOffset, beepAt, takes,
      replaced: mute || new Set(lines.map((l) => l.id)), guide: settings.guide,
      onTime: (t) => {
        onTime?.(t);
        // finita la battuta, appena c'è silenzio si chiude: niente attese inutili
        if (autoStop && t > last.end + 0.1) {
          quiet = this.level < 0.012 ? quiet + (t - (prevT ?? t)) : 0;
          if (quiet > 0.22) this.player?.stop(true);
        }
        prevT = t;
      },
      onEnd: (ended) => resolveEnd(ended),
    }); } catch (e) { await this.stopCapture(); throw e; }
    const ended = await done;
    const cap = await this.stopCapture();
    if (!cap || !p.graph) return { takes: [], complete: false }; // fermato prima ancora di partire
    const lat = this.outLatency + (this.mic?.inLatency || 0) + settings.latencyMs / 1000;
    const sceneFirst = p.clockFrom + (cap.ctxTime - p.whenClock) - lat; // tempo di scena del primo campione
    const capEnd = sceneFirst + cap.data.length / cap.sr;
    const out = [];
    lines.forEach((l, i) => {
      // ogni take tiene un po' di aria prima e dopo, senza rubarla alla battuta vicina
      const prev = lines[i - 1], next = lines[i + 1];
      const a = Math.max(0, l.start - 0.5, prev ? Math.max(prev.end + 0.02, (prev.end + l.start) / 2) : 0);
      const b = Math.min(l.end + Math.max(tail, 0.6), capEnd, next ? Math.max(l.end, (l.end + next.start) / 2) : to);
      if (capEnd < l.start + 0.15) return; // fermato prima di arrivarci
      const ia = Math.max(0, Math.round((a - sceneFirst) * cap.sr)), ib = Math.min(cap.data.length, Math.round((b - sceneFirst) * cap.sr));
      if (ib - ia < cap.sr * 0.15) return;
      const data = cap.data.slice(ia, ib), n = Math.min(data.length, Math.round(cap.sr * 0.01));
      for (let k = 0; k < n; k++) { data[k] *= k / n; data[data.length - 1 - k] *= k / n; } // bordi morbidi: niente scatti
      let peak = 0;
      for (let k = 0; k < data.length; k++) { const v = Math.abs(data[k]); if (v > peak) peak = v; }
      out.push({ line: l.id, data, sr: cap.sr, offset: sceneFirst + ia / cap.sr, peak, whole: capEnd >= l.end - 0.05 });
    });
    return { takes: out, complete: ended };
  }

  /** Mix completo offline, per ascolto e file. */
  async render({ scene, from = 0, to = scene.duration, sr = 48000, mix, replaced, withTakes = true, onlyVoice = false }) {
    const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil((to - from) * sr)), sr);
    await ctx.audioWorklet.addModule(WORKLETS);
    const media = onlyVoice ? {} : scene.media;
    sceneGraph(ctx, ctx.destination, { media, takes: withTakes ? scene.takes : null, lines: scene.lines, zones: scene.zones, mix: mix || scene.mix, t0: from, when: 0, until: to, replaced });
    return await ctx.startRendering();
  }
}

export const engine = new Engine();
