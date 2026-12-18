// Doppiando — trascrive le battute con Whisper, nel browser.
const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
let lib = null, pipe = null, current = null;
const post = (m) => self.postMessage(m);

self.onmessage = async (e) => {
  const { audio, language, model } = e.data;
  try {
    lib ||= await import(TJS);
    lib.env.allowLocalModels = false;
    if (!pipe || current !== model) {
      const files = new Map();
      pipe = await lib.pipeline('automatic-speech-recognition', model, {
        device: 'wasm',
        progress_callback: (x) => {
          if (x.status === 'progress' && x.total) {
            files.set(x.file, [x.loaded, x.total]);
            let a = 0, b = 0;
            for (const [l, t] of files.values()) { a += l; b += t; }
            post({ type: 'progress', phase: 'download', p: a / b, note: `Scarico il modello di trascrizione: ${(a / 1048576).toFixed(0)} di ${(b / 1048576).toFixed(0)} MB` });
          }
        },
      });
      current = model;
    }
    post({ type: 'progress', phase: 'run', p: 0, note: 'Trascrivo… (un minuto di scena richiede circa un minuto)' });
    const base = { task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 };
    if (language) base.language = language;
    let out, mode = 'word';
    try { out = await pipe(audio, { ...base, return_timestamps: 'word' }); }
    catch (err) {
      mode = 'segment';
      post({ type: 'progress', phase: 'run', p: 0.5, note: 'Tempi parola per parola non disponibili, uso le frasi…' });
      out = await pipe(audio, { ...base, return_timestamps: true });
    }
    post({ type: 'done', mode, text: out.text, chunks: (out.chunks || []).map((c) => ({ text: c.text, start: c.timestamp?.[0], end: c.timestamp?.[1] })) });
  } catch (err) {
    post({ type: 'error', message: err?.message || String(err) });
  }
};
