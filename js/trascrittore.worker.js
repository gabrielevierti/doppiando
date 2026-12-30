// Doppiando — riconosce la lingua e trascrive le battute con Whisper, nel browser.
const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0/dist/transformers.min.js';
const MODELLI = {
  base: { id: 'onnx-community/whisper-base_timestamped', gpu: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, cpu: 'q8' },
  small: { id: 'onnx-community/whisper-small_timestamped', gpu: { encoder_model: 'q4', decoder_model_merged: 'q4' }, cpu: 'q8' },
  turbo: { id: 'onnx-community/whisper-large-v3-turbo_timestamped', gpu: { encoder_model: 'q4', decoder_model_merged: 'q4' }, cpu: 'q8' },
};
const post = (m) => self.postMessage(m);
let pronto = null; // { model, pipe }: riusato se si trascrive di nuovo

const progresso = () => {
  const files = new Map();
  return (x) => {
    if (x.status !== 'progress' || !x.total) return;
    files.set(x.file, [x.loaded, x.total]);
    let a = 0, b = 0;
    for (const [l, t] of files.values()) { a += l; b += t; }
    post({ type: 'progress', phase: 'download', p: a / b, note: `Scarico il modello che ascolta: ${(a / 1048576).toFixed(0)} di ${(b / 1048576).toFixed(0)} MB (solo la prima volta)` });
  };
};

/** Whisper dice la lingua con il primo simbolo che scrive. Guardo il mezzo minuto in cui si parla di più. */
async function riconosciLingua(pipe, audio) {
  const N = 16000 * 30;
  let at = 0, best = -1;
  for (let s = 0; s < Math.max(1, audio.length - N / 2); s += N / 2) {
    let e = 0;
    for (let i = s; i < Math.min(audio.length, s + N); i += 16) e += Math.abs(audio[i]);
    if (e > best) { best = e; at = s; }
  }
  const { input_features } = await pipe.processor(audio.subarray(at, Math.min(audio.length, at + N)));
  const cfg = pipe.model.generation_config, sot = cfg.decoder_start_token_id ?? 50258;
  const out = await pipe.model.generate({ inputs: input_features, decoder_input_ids: [sot], max_new_tokens: 1 });
  const ids = (out.sequences ?? out).tolist()[0], tok = Number(ids.at(-1));
  const hit = Object.entries(cfg.lang_to_id || {}).find(([, v]) => Number(v) === tok);
  return hit ? hit[0].replace(/[<|>]/g, '') : null;
}

self.onmessage = async (e) => {
  const { audio, language, model } = e.data;
  try {
    const lib = await import(TJS);
    lib.env.allowLocalModels = false;
    const m = MODELLI[model] || MODELLI.base;
    let pipe = pronto?.model === model ? pronto.pipe : null, last = null;
    const gpu = 'gpu' in navigator && (await navigator.gpu.requestAdapter().catch(() => null));
    for (const device of pipe ? [] : gpu ? ['webgpu', 'wasm'] : ['wasm']) {
      // sul processore i modelli grandi sono troppo lenti: si scende a quello leggero
      const mm = device === 'wasm' && model === 'turbo' ? MODELLI.small : m;
      try { pipe = await lib.pipeline('automatic-speech-recognition', mm.id, { device, dtype: device === 'webgpu' ? mm.gpu : mm.cpu, progress_callback: progresso() }); break; }
      catch (err) { last = err; }
    }
    if (!pipe) throw last;
    pronto = { model, pipe };
    let lang = language || null;
    if (!lang) {
      post({ type: 'progress', phase: 'run', p: 0, note: 'Riconosco la lingua…' });
      try { lang = await riconosciLingua(pipe, audio); } catch (err) { console.warn('lingua non riconosciuta', err); }
      lang ||= 'it';
    }
    post({ type: 'progress', phase: 'run', p: 0.1, note: 'Scrivo le battute…' });
    const base = { task: 'transcribe', language: lang, chunk_length_s: 30, stride_length_s: 5 };
    let out, mode = 'word';
    try { out = await pipe(audio, { ...base, return_timestamps: 'word' }); }
    catch (err) {
      console.warn('tempi per parola non disponibili', err);
      mode = 'segment';
      out = await pipe(audio, { ...base, return_timestamps: true });
    }
    post({ type: 'done', mode, lang, text: out.text, chunks: (out.chunks || []).map((c) => ({ text: c.text, start: c.timestamp?.[0], end: c.timestamp?.[1] })) });
  } catch (err) {
    post({ type: 'error', message: err?.message || String(err) });
  }
};
