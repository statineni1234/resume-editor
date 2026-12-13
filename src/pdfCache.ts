/**
 * Finished compiles, kept so the same LaTeX never compiles twice: in memory for this visit, and in
 * IndexedDB so reopening the app shows the last PDF without waiting for the engine to start.
 * Entries keep the PDF *and* what TeX's log said (pages, size, overflow), which the PDF alone
 * can't tell. Keyed by engine and exact LaTeX source.
 */
export interface CachedCompile {
  pdf: Blob;
  pages: number;
  scale: number | null;
  overflow: boolean;
  engine: 'browser' | 'server';
}

const MEMORY_MAX = 24;
const DISK_MAX = 30;
const memory = new Map<string, CachedCompile>();
const memKey = (engine: string, tex: string) => `${engine}\n${tex}`;

function remember(key: string, value: CachedCompile) {
  memory.delete(key);
  memory.set(key, value);
  if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value!);
}

/** Synchronous lookup, for showing a result with no delay at all. */
export function peekCompile(engine: string, tex: string): CachedCompile | undefined {
  return memory.get(memKey(engine, tex));
}

// ---- IndexedDB (best effort: private windows and some hosts refuse it) ----
interface Row { k: string; t: number; pdf: ArrayBuffer; pages: number; scale: number | null; overflow: boolean; engine: 'browser' | 'server' }

let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open('resume-editor-compiles', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('pdf', { keyPath: 'k' }).createIndex('t', 't');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function diskKey(engine: string, tex: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null; // not a secure context
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(memKey(engine, tex))));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Memory first, then the device's storage. */
export async function getCompile(engine: 'browser' | 'server', tex: string): Promise<CachedCompile | undefined> {
  const hit = peekCompile(engine, tex);
  if (hit) return hit;
  try {
    const [d, k] = await Promise.all([db(), diskKey(engine, tex)]);
    if (!d || !k) return undefined;
    const row = (await request(d.transaction('pdf').objectStore('pdf').get(k))) as Row | undefined;
    if (!row) return undefined;
    const value: CachedCompile = {
      pdf: new Blob([row.pdf], { type: 'application/pdf' }),
      pages: row.pages,
      scale: row.scale,
      overflow: row.overflow,
      engine: row.engine,
    };
    remember(memKey(engine, tex), value);
    return value;
  } catch {
    return undefined;
  }
}

export async function putCompile(tex: string, value: CachedCompile): Promise<void> {
  remember(memKey(value.engine, tex), value);
  try {
    const [d, k] = await Promise.all([db(), diskKey(value.engine, tex)]);
    if (!d || !k) return;
    const row: Row = { k, t: Date.now(), pdf: await value.pdf.arrayBuffer(), pages: value.pages, scale: value.scale, overflow: value.overflow, engine: value.engine };
    const tx = d.transaction('pdf', 'readwrite');
    const store = tx.objectStore('pdf');
    store.put(row);
    // Keep the newest DISK_MAX entries.
    const count = await request(store.count());
    if (count > DISK_MAX) {
      let extra = count - DISK_MAX;
      const cursor = store.index('t').openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c || extra-- <= 0) return;
        c.delete();
        c.continue();
      };
    }
  } catch {
    /* storage full or unavailable: the memory copy still works */
  }
}
