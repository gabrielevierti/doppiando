// Doppiando — separa voce e colonna in un worker, per non bloccare la pagina.
import { separate, HQ3 } from './mdx.js';

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const CACHE = 'doppiando-modelli-1';
let ort = null, session = null, ep = null;

const post = (m, t) => self.postMessage(m, t || []);

async function fetchModel(urls) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch { /* niente cache in questo contesto */ }
  for (const url of urls) {
    try {
      const abs = new URL(url, self.location.href).href;
      const hit = cache && (await cache.match(abs));
      if (hit) { post({ type: 'progress', phase: 'download', p: 1, note: 'Modello già scaricato.' }); return new Uint8Array(await hit.arrayBuffer()); }
      const res = await fetch(abs);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const total = +res.headers.get('content-length') || 66759214;
      const reader = res.body.getReader(), parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value); got += value.length;
        post({ type: 'progress', phase: 'download', p: Math.min(1, got / total), note: `Scarico il modello: ${(got / 1048576).toFixed(0)} di ${(total / 1048576).toFixed(0)} MB` });
      }
      if (got < 1_000_000) throw new Error('file troppo piccolo');
      const bytes = new Uint8Array(got);
      let o = 0;
      for (const p of parts) { bytes.set(p, o); o += p.length; }
      try { await cache?.put(abs, new Response(bytes.slice(0))); } catch { /* spazio pieno: pazienza */ }
      return bytes;
    } catch (e) {
      post({ type: 'progress', phase: 'download', p: 0, note: `Non trovo il modello in ${url} (${e.message}), provo altrove…` });
    }
  }
  throw new Error('non riesco a scaricare il modello di separazione');
}

async function makeSession(bytes, wantGpu) {
  if (!ort) {
    try { ort = await import(ORT + 'ort.webgpu.min.mjs'); } catch { ort = await import(ORT + 'ort.wasm.min.mjs'); }
    ort.env.wasm.wasmPaths = ORT;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
  }
  const tries = wantGpu && 'gpu' in navigator ? ['webgpu', 'wasm'] : ['wasm'];
  let last;
  for (const e of tries) {
    try {
      session = await ort.InferenceSession.create(bytes, { executionProviders: [e], graphOptimizationLevel: 'all' });
      ep = e;
      return;
    } catch (err) { last = err; }
  }
  throw last;
}

self.onmessage = async (e) => {
  const { left, right, urls } = e.data;
  try {
    const bytes = await fetchModel(urls);
    post({ type: 'progress', phase: 'load', p: 1, note: 'Preparo il modello…' });
    await makeSession(bytes, true);
    const inName = session.inputNames[0], outName = session.outputNames[0];
    let checked = false;
    const run = async (spec) => {
      let out = (await session.run({ [inName]: new ort.Tensor('float32', spec, [1, 4, HQ3.dimF, HQ3.dimT]) }))[outName].data;
      if (!checked) {
        checked = true;
        let bad = false;
        for (let i = 0; i < out.length; i += 997) if (!Number.isFinite(out[i])) { bad = true; break; }
        if (bad && ep !== 'wasm') {
          // la scheda video ha dato numeri non validi: rifaccio sul processore
          await makeSession(bytes, false);
          out = (await session.run({ [inName]: new ort.Tensor('float32', spec, [1, 4, HQ3.dimF, HQ3.dimT]) }))[outName].data;
        }
      }
      return out;
    };
    const t0 = performance.now();
    const [bedL, bedR] = await separate(left, right, run, {
      onProgress: (p, i, n) => {
        const el = (performance.now() - t0) / 1000, left = (el / i) * (n - i);
        post({ type: 'progress', phase: 'run', p, note: `Separo: pezzo ${i} di ${n}${i < n ? `, mancano circa ${Math.ceil(left)} s` : ''} (${ep === 'webgpu' ? 'scheda video' : 'processore'})` });
      },
    });
    post({ type: 'done', bedL, bedR, ep }, [bedL.buffer, bedR.buffer]);
  } catch (err) {
    post({ type: 'error', message: err?.message || String(err) });
  }
};
