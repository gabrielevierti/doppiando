// Doppiando — motore audio: microfono, trasporto agganciato al video, mix della scena.
import { voiceBus, schedule } from './fx.js';
import { prefs } from './store.js';

const WORKLETS = new URL('./worklets.js', import.meta.url).href;

export const settings = Object.assign(
  { preroll: 3, tail: 0.8, beeps: true, guide: 0, latencyMs: 0, micId: '', karaoke: true },
  prefs.read('settings', {}),
);
export const saveSettings = () => prefs.write('settings', settings);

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

  async ready() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      await this.ctx.audioWorklet.addModule(WORKLETS);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return this.ctx;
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
   * Suona la scena da `from` a `to`. L'orologio può partire prima (`clockFrom`), per il conto alla rovescia:
   * in quel tempo il video resta fermo sul primo fotogramma.
   */
  async play({ scene, from, to, clockFrom = from, video, videoOffset = 0, onTime, onEnd, replaced, guide = 0, withTakes = true, takes, beepAt = [], mix }) {
    const ctx = await this.ready();
    this.stop();
    const whenClock = ctx.currentTime + 0.12;
    const whenAudio = whenClock + (from - clockFrom);
    const g = sceneGraph(ctx, ctx.destination, {
      media: scene.media, takes: withTakes ? takes || scene.takes : null, lines: scene.lines, zones: scene.zones, mix: mix || scene.mix,
      t0: from, when: whenAudio, until: to, replaced, guide,
      beeps: beepAt.map((b) => whenClock + (b - clockFrom)),
    });
    if (video) {
      video.pause();
      video.playbackRate = 1;
      try { video.currentTime = from + videoOffset; } catch { /* */ }
    }
    const player = { whenClock, clockFrom, from, to, stopped: false, graph: g };
    const lat = () => this.outLatency;
    player.now = () => clockFrom + (ctx.currentTime - whenClock) - lat();
    player.stop = (ended = false) => {
      if (player.stopped) return;
      player.stopped = true;
      g.stop();
      if (video) { video.pause(); video.playbackRate = 1; }
      cancelAnimationFrame(player.raf);
      if (this.player === player) this.player = null;
      onEnd?.(ended);
    };
    const tick = () => {
      if (player.stopped) return;
      const t = player.now();
      if (video) {
        if (t < from) { if (!video.paused) video.pause(); }
        else {
          const target = t + videoOffset, diff = target - video.currentTime;
          if (video.paused && video.readyState >= 2) video.play().catch(() => {});
          if (Math.abs(diff) > 0.2) { try { video.currentTime = target; } catch { /* */ } }
          else video.playbackRate = Math.abs(diff) > 0.03 ? 1 + Math.max(-0.08, Math.min(0.08, diff * 0.6)) : 1;
        }
      }
      onTime?.(t);
      if (t >= to) return player.stop(true);
      player.raf = requestAnimationFrame(tick);
    };
    player.raf = requestAnimationFrame(tick);
    this.player = player;
    return player;
  }

  stop() { this.player?.stop(false); }

  /**
   * Incide una battuta: tre bip, la scena che scorre, il microfono aperto.
   * Restituisce i campioni già riportati al tempo di scena (compensando i ritardi).
   */
  async recordLine({ scene, line, video, videoOffset = 0, onTime, onPhase, preroll = settings.preroll, tail = settings.tail }) {
    await this.openMic();
    const lead = 3;
    const from = Math.max(0, line.start - preroll);
    const clockFrom = Math.min(from, line.start - lead);
    const to = Math.min(scene.duration, line.end + tail);
    const beepAt = settings.beeps ? [line.start - 3, line.start - 2, line.start - 1] : [];
    let resolveEnd;
    const done = new Promise((r) => (resolveEnd = r));
    this.startCapture();
    const p = await this.play({
      scene, from, to, clockFrom, video, videoOffset, beepAt,
      // il tuo take precedente di questa battuta non deve suonare mentre la rifai
      takes: new Map([...(scene.takes || [])].filter(([k]) => k !== line.id)),
      replaced: new Set([...(scene.takes?.keys() || []), line.id]), guide: settings.guide,
      onTime: (t) => { onTime?.(t); onPhase?.(t < line.start ? 'countdown' : 'rec', t); },
      onEnd: (ended) => resolveEnd(ended),
    });
    this.recording = p;
    const ended = await done;
    this.recording = null;
    const cap = await this.stopCapture();
    if (!cap) return null;
    const lat = this.outLatency + (this.mic?.inLatency || 0) + settings.latencyMs / 1000;
    // tempo di scena del primo campione
    const sceneFirst = p.clockFrom + (cap.ctxTime - p.whenClock) - lat;
    const keepFrom = Math.max(0, line.start - 0.6), keepTo = to;
    const a = Math.max(0, Math.round((keepFrom - sceneFirst) * cap.sr));
    const b = Math.min(cap.data.length, Math.round((keepTo - sceneFirst) * cap.sr));
    if (b - a < cap.sr * 0.2) return null;
    return { data: cap.data.slice(a, b), sr: cap.sr, offset: sceneFirst + a / cap.sr, complete: ended };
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
