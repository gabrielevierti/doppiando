// Doppiando — prima bozza italiana delle battute inglesi (Opus-MT, Università di Helsinki), nel browser.
const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0/dist/transformers.min.js';
const post = (m) => self.postMessage(m);

self.onmessage = async (e) => {
  try {
    const lib = await import(TJS);
    lib.env.allowLocalModels = false;
    const files = new Map();
    const pipe = await lib.pipeline('translation', 'Xenova/opus-mt-en-it', {
      device: 'wasm', dtype: 'q8',
      progress_callback: (x) => {
        if (x.status !== 'progress' || !x.total) return;
        files.set(x.file, [x.loaded, x.total]);
        let a = 0, b = 0;
        for (const [l, t] of files.values()) { a += l; b += t; }
        post({ type: 'progress', phase: 'download', p: a / b, note: `Scarico il traduttore: ${(a / 1048576).toFixed(0)} di ${(b / 1048576).toFixed(0)} MB (solo la prima volta)` });
      },
    });
    const out = [];
    for (const [i, t] of e.data.righe.entries()) {
      const r = await pipe(t, { max_new_tokens: 120 });
      out.push((Array.isArray(r) ? r[0] : r).translation_text.trim());
      post({ type: 'progress', phase: 'run', p: (i + 1) / e.data.righe.length, note: `Traduco: ${i + 1} di ${e.data.righe.length}` });
    }
    post({ type: 'done', righe: out });
  } catch (err) {
    post({ type: 'error', message: err?.message || String(err) });
  }
};
