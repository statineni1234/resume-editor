// Keeps your work somewhere sturdier than the browser's own storage, without exporting:
//  - Docker / desktop app / `npm run server`: the app's server writes it to disk (with daily backups).
//  - GitHub Pages (no server): a save file you pick once on your computer, written on every change
//    (Chrome and Edge; the browser asks for one click to reconnect it when you come back).
// The browser copy (localStorage) stays as a fast cache. Whichever copy was changed last wins on load.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ResumeDoc } from './types';
import { migrate } from './store';

export interface Saved {
  savedAt: number;
  doc: ResumeDoc;
}

export type SaveState = 'saved' | 'saving' | 'error';
export type DiskStatus =
  | { kind: 'checking' }
  | { kind: 'server'; state: SaveState; error?: string }
  | { kind: 'file'; name: string; state: SaveState; error?: string }
  | { kind: 'file-reconnect'; name: string }
  | { kind: 'browser'; canUseFile: boolean };

/** Parse a save (server or file): `{ savedAt, doc }`, or a plain Export file. */
export function parseSaved(text: string, fallbackTime: number): Saved {
  const j = JSON.parse(text) as Partial<Saved> & Record<string, unknown>;
  if (j && typeof j === 'object' && 'doc' in j && j.doc) return { savedAt: Number(j.savedAt) || fallbackTime, doc: migrate(j.doc) };
  return { savedAt: fallbackTime, doc: migrate(j) };
}

// ---- The app's server ----
const api = (p: string) => new URL(`api/${p}`, location.origin + '/').href;

async function serverHasStorage(): Promise<boolean> {
  if (/\.github\.io$/.test(location.hostname) || location.protocol === 'file:') return false;
  try {
    const r = await fetch(api('health'), { signal: AbortSignal.timeout(2500) });
    return r.ok && ((await r.json()) as { storage?: boolean }).storage === true;
  } catch {
    return false;
  }
}

async function serverRead(): Promise<Saved | null> {
  const r = await fetch(api('doc'), { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`server answered ${r.status}`);
  return parseSaved(await r.text(), 0);
}

async function serverWrite(s: Saved): Promise<void> {
  const r = await fetch(api('doc'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Resume-Editor': '1' },
    body: JSON.stringify(s),
  });
  if (!r.ok) throw new Error(`server answered ${r.status}`);
}

// ---- A save file on this computer (File System Access API) ----
interface FileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>;
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
}
type PickerWindow = Window & {
  showSaveFilePicker?: (o: unknown) => Promise<FileHandle>;
  showOpenFilePicker?: (o: unknown) => Promise<FileHandle[]>;
};
const pickerTypes = [{ description: 'Resume Playground save', accept: { 'application/json': ['.json'] } }];
export const canUseFile = (): boolean => {
  const w = window as PickerWindow;
  // Pickers don't work inside embedded frames (e.g. an artifact viewer).
  return !!w.showSaveFilePicker && !!w.showOpenFilePicker && window.self === window.top;
};

function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    const open = indexedDB.open('resume-editor', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handles');
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction('handles', mode);
        const req = run(tx.objectStore('handles'));
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      } catch (e) {
        rej(e);
      }
    };
  });
}
const loadHandle = () => idb<FileHandle | undefined>('readonly', (s) => s.get('saveFile')).catch(() => undefined);
const storeHandle = (h: FileHandle | null) =>
  idb<unknown>('readwrite', (s) => (h ? s.put(h, 'saveFile') : s.delete('saveFile')) as IDBRequest<unknown>).catch(() => undefined);

async function fileRead(h: FileHandle): Promise<Saved | null> {
  const f = await h.getFile();
  const text = await f.text();
  return text.trim() ? parseSaved(text, f.lastModified) : null;
}

async function fileWrite(h: FileHandle, s: Saved): Promise<void> {
  const w = await h.createWritable();
  await w.write(JSON.stringify(s, null, 2));
  await w.close();
}

// ---- The hook ----
export function useDiskSync(local: Saved, adopt: (s: Saved) => void) {
  const [status, setStatus] = useState<DiskStatus>({ kind: 'checking' });
  const target = useRef<{ kind: 'server' } | { kind: 'file'; handle: FileHandle } | null>(null);
  const latest = useRef(local);
  latest.current = local;
  const lastWritten = useRef(-1);

  const write = useCallback(async (s: Saved) => {
    const t = target.current;
    if (!t) return;
    const name = t.kind === 'file' ? t.handle.name : '';
    const set = (state: SaveState, error?: string) =>
      setStatus(t.kind === 'server' ? { kind: 'server', state, error } : { kind: 'file', name, state, error });
    set('saving');
    try {
      await (t.kind === 'server' ? serverWrite(s) : fileWrite(t.handle, s));
      lastWritten.current = s.savedAt;
      set('saved');
    } catch (e) {
      lastWritten.current = -1;
      set('error', (e as Error).message);
    }
  }, []);

  /** Load whichever copy is newer, then make sure the target holds the current one. */
  const reconcile = useCallback(
    async (remote: Saved | null) => {
      const mine = latest.current;
      if (remote && remote.savedAt > mine.savedAt) {
        adopt(remote);
        lastWritten.current = remote.savedAt;
        const t = target.current;
        setStatus(t?.kind === 'file' ? { kind: 'file', name: t.handle.name, state: 'saved' } : { kind: 'server', state: 'saved' });
      } else {
        await write(mine);
      }
    },
    [adopt, write],
  );

  const useFile = useCallback(
    async (handle: FileHandle) => {
      target.current = { kind: 'file', handle };
      await storeHandle(handle);
      await reconcile(await fileRead(handle).catch(() => null));
    },
    [reconcile],
  );

  // Startup: ask the browser not to evict our storage, then find where to save.
  useEffect(() => {
    let live = true;
    void navigator.storage?.persist?.().catch(() => false);
    void (async () => {
      if (await serverHasStorage()) {
        if (!live) return;
        target.current = { kind: 'server' };
        setStatus({ kind: 'server', state: 'saving' });
        try {
          await reconcile(await serverRead());
        } catch (e) {
          setStatus({ kind: 'server', state: 'error', error: (e as Error).message });
        }
        return;
      }
      const handle = canUseFile() ? await loadHandle() : undefined;
      if (!live) return;
      if (handle) {
        const p = await handle.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt' as PermissionState);
        if (p === 'granted') return void useFile(handle).catch(() => setStatus({ kind: 'file-reconnect', name: handle.name }));
        return setStatus({ kind: 'file-reconnect', name: handle.name });
      }
      setStatus({ kind: 'browser', canUseFile: canUseFile() });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Write after each change (debounced).
  useEffect(() => {
    if (!target.current || local.savedAt === lastWritten.current || status.kind === 'checking') return;
    const id = setTimeout(() => void write(latest.current), 600);
    return () => clearTimeout(id);
  }, [local.savedAt, status.kind, write]);

  // Flush a pending write when the tab is hidden or closed.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden' && target.current && latest.current.savedAt !== lastWritten.current) {
        if (target.current.kind === 'server') {
          void fetch(api('doc'), {
            method: 'PUT',
            keepalive: true,
            headers: { 'Content-Type': 'application/json', 'X-Resume-Editor': '1' },
            body: JSON.stringify(latest.current),
          }).catch(() => {});
        } else void write(latest.current);
      }
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, [write]);

  const actions = {
    /** Make a new save file and start saving to it. */
    async createFile() {
      const w = window as PickerWindow;
      const handle = await w.showSaveFilePicker!({ suggestedName: 'resume-playground.json', types: pickerTypes }).catch(() => null);
      if (!handle) return;
      target.current = { kind: 'file', handle };
      await storeHandle(handle);
      await write(latest.current); // a new file: this browser's copy goes in
    },
    /** Pick an existing save file (e.g. on another computer, or after clearing the browser). */
    async openFile() {
      const w = window as PickerWindow;
      const [handle] = (await w.showOpenFilePicker!({ types: pickerTypes, multiple: false }).catch(() => [])) ?? [];
      if (!handle) return;
      if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') return;
      await useFile(handle).catch((e: Error) => setStatus({ kind: 'file', name: handle.name, state: 'error', error: e.message }));
    },
    /** The browser forgets file permission between visits: one click brings it back. */
    async reconnect() {
      const handle = await loadHandle();
      if (!handle) return setStatus({ kind: 'browser', canUseFile: canUseFile() });
      if ((await handle.requestPermission({ mode: 'readwrite' }).catch(() => 'denied')) !== 'granted') return;
      await useFile(handle).catch((e: Error) => setStatus({ kind: 'file', name: handle.name, state: 'error', error: e.message }));
    },
    async forgetFile() {
      target.current = null;
      await storeHandle(null);
      setStatus({ kind: 'browser', canUseFile: canUseFile() });
    },
    retry() {
      void write(latest.current);
    },
  };

  return { status, ...actions };
}
