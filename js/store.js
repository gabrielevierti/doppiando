// Doppiando — archivio locale nel browser (IndexedDB). Niente server: tutto resta su questo computer.

const NAME = 'doppiando', VERSION = 1, STORES = ['projects', 'media', 'takes'];
let dbp = null;
const memory = Object.fromEntries(STORES.map((s) => [s, new Map()]));

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  if (!db) return fn(null, memory[store])?.result;
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode), os = t.objectStore(store);
    const req = fn(os);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const db = {
  get: (store, key) => tx(store, 'readonly', (os, mem) => (mem ? { result: mem.get(key) } : os.get(key))),
  put: (store, key, value) => tx(store, 'readwrite', (os, mem) => (mem ? (mem.set(key, value), null) : os.put(value, key))),
  del: (store, key) => tx(store, 'readwrite', (os, mem) => (mem ? (mem.delete(key), null) : os.delete(key))),
  keys: (store) => tx(store, 'readonly', (os, mem) => (mem ? { result: [...mem.keys()] } : os.getAllKeys())).then((r) => r ?? []),
  all: async (store) => {
    const ks = await db.keys(store);
    return Promise.all(ks.map((k) => db.get(store, k)));
  },
};

/** Le preferenze piccole restano in localStorage. */
export const prefs = {
  read(key, fallback) { try { const v = localStorage.getItem('doppiando.' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  write(key, value) { try { localStorage.setItem('doppiando.' + key, JSON.stringify(value)); } catch { /* navigazione privata: pazienza */ } },
};

export async function saveProject(p) { p.updatedAt = Date.now(); await db.put('projects', p.id, JSON.parse(JSON.stringify(p))); return p; }
export const loadProject = (id) => db.get('projects', id);
export const listProjects = async () => (await db.all('projects')).filter(Boolean).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

export async function deleteProject(p) {
  for (const k of Object.values(p.mediaKeys || {})) if (k) await db.del('media', k);
  for (const t of Object.values(p.takes || {})) for (const tk of t.list || []) await db.del('takes', tk.id);
  await db.del('projects', p.id);
}

export async function saveTake(id, data, sr) { await db.put('takes', id, { sr, data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) }); }
export async function loadTake(id) { const r = await db.get('takes', id); return r ? { sr: r.sr, data: new Float32Array(r.data) } : null; }

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
