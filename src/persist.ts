// Keeps your work somewhere sturdier than the browser's own storage, without exporting:
//  - Docker / desktop app / `npm run server`: the app's server writes it to disk (with daily backups).
//  - GitHub Pages (no server): a save file you pick once on your computer, written on every change
//    (Chrome and Edge; the browser asks for one click to reconnect it when you come back).
// Never write until both copies are read and reconciled.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ResumeDoc } from './types';
import { exportJson, migrate } from './store';

export interface Saved {
  savedAt: number;
  doc: ResumeDoc;
}

export type SaveState = 'saved' | 'saving' | 'error';
export type DiskStatus =
  | { kind: 'checking' }
  | { kind: 'blocked'; error: string; conflict: boolean }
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
  if (import.meta.env.VITE_MOBILE === '1' || /\.github\.io$/.test(location.hostname) || location.protocol === 'file:') return false;
  try {
    const r = await fetch(api('health'), { signal: AbortSignal.timeout(2500) });
    return r.ok && ((await r.json()) as { storage?: boolean }).storage === true;
  } catch {
    return false;
  }
}

class Conflict extends Error {
  constructor() { super('The saved copy differs from this tab. Export your changes before loading the saved copy.'); }
}

type Target = { kind: 'server'; tag: string | null } | { kind: 'file'; handle: FileHandle; contents: string };

async function readTarget(t: Target): Promise<Saved | null> {
  if (t.kind === 'file') {
    const f = await t.handle.getFile();
    t.contents = await f.text();
    return t.contents === '' ? null : parseSaved(t.contents, f.lastModified);
  }
  const r = await fetch(api('doc'), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (r.status === 404) {
    t.tag = null;
    return null;
  }
  if (!r.ok) throw new Error(`Read failed (HTTP ${r.status})`);
  t.tag = r.headers.get('ETag');
  if (!t.tag) throw new Error('Restart the updated server before saving.');
  return parseSaved(await r.text(), 0);
}

async function saveTarget(t: Target, s: Saved, closing: boolean) {
  if (t.kind === 'file') {
    const save = async () => {
      if (await (await t.handle.getFile()).text() !== t.contents) throw new Conflict();
      const next = JSON.stringify(s, null, 2);
      const w = await t.handle.createWritable();
      await w.write(next);
      await w.close();
      t.contents = next;
    };
    return navigator.locks ? navigator.locks.request('resume-save-file', save) : save();
  }
  const headers = new Headers({ 'Content-Type': 'application/json', 'X-Resume-Editor': '1' });
  if (t.tag) headers.set('If-Match', t.tag);
  else headers.set('If-None-Match', '*');
  const body = JSON.stringify(s);
  const r = await fetch(api('doc'), { method: 'PUT', headers, body, keepalive: closing && new Blob([body]).size < 64000 });
  if (r.status === 412) throw new Conflict();
  if (!r.ok) throw new Error(`Save failed (HTTP ${r.status})`);
  t.tag = r.headers.get('ETag');
  if (!t.tag) throw new Error('Missing save confirmation. Restart the updated server.');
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

export function useDiskSync(local: Saved, adopt: (s: Saved) => void, cacheError: string, hasDrafts: boolean) {
  const [status, setStatus] = useState<DiskStatus>({ kind: 'checking' });
  const target = useRef<Target | null>(null);
  const pendingDrafts = useRef(hasDrafts);
  pendingDrafts.current = hasDrafts;
  const latest = useRef(local);
  latest.current = local;
  const ready = useRef(false);
  const writing = useRef(false);
  const written = useRef<ResumeDoc | null>(null);
  const blocked = cacheError && cacheError !== 'Browser storage failed';
  const paused = useRef(blocked);
  paused.current = blocked;

  function fail(e: unknown) {
    ready.current = false;
    setStatus({ kind: 'blocked', error: (e as Error).message, conflict: e instanceof Conflict });
  }
  function progress(t: Target, state: SaveState) {
    setStatus(t.kind === 'file' ? { kind: 'file', name: t.handle.name, state } : { kind: 'server', state });
  }
  const write = useCallback(async (closing = false) => {
    const t = target.current;
    if (!t || !ready.current || paused.current || writing.current) return;
    writing.current = true;
    try {
      while (ready.current && !paused.current && target.current === t && latest.current.doc !== written.current) {
        const next = latest.current;
        progress(t, 'saving');
        await saveTarget(t, next, closing);
        written.current = next.doc;
      }
      if (target.current === t && ready.current) progress(t, 'saved');
    } catch (e) {
      if (target.current === t) fail(e);
    } finally {
      writing.current = false;
    }
  }, []);

  const connect = useCallback(async (t: Target, mode: 'auto' | 'load' | 'replace' = 'auto') => {
    target.current = t;
    ready.current = false;
    setStatus({ kind: 'checking' });
    const start = latest.current.doc;
    try {
      const remote = await readTarget(t);
      if (target.current !== t) return;
      const mine = latest.current;
      const same = remote && JSON.stringify(remote.doc) === JSON.stringify(mine.doc);
      if (mode === 'load' && !remote) throw new Error('No saved document found.');
      if (remote && !same && (start !== mine.doc || (mode === 'auto' && (mine.savedAt !== 0 || pendingDrafts.current)))) throw new Conflict();
      if (t.kind === 'file') void storeHandle(t.handle);
      if (remote && !same && mode !== 'replace') {
        latest.current = remote;
        written.current = remote.doc;
        adopt(remote);
      } else {
        written.current = same ? mine.doc : null;
      }
      ready.current = true;
      progress(t, written.current ? 'saved' : 'saving');
      if (!written.current) void write();
    } catch (e) {
      if (target.current === t) fail(e);
    }
  }, [adopt, write]);

  const useFile = useCallback((handle: FileHandle) => connect({ kind: 'file', handle, contents: '' }), [connect]);

  useEffect(() => {
    let live = true;
    void navigator.storage?.persist?.().catch(() => false);
    void (async () => {
      if (await serverHasStorage()) {
        if (live) await connect({ kind: 'server', tag: null });
        return;
      }
      const handle = canUseFile() ? await loadHandle() : undefined;
      if (handle) {
        const permission = await handle.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt');
        if (!live) return;
        if (permission === 'granted') return useFile(handle);
        return setStatus({ kind: 'file-reconnect', name: handle.name });
      }
      if (live) setStatus({ kind: 'browser', canUseFile: canUseFile() });
    })();
    return () => {
      live = false;
      ready.current = false;
      target.current = null;
    };
  }, [connect, useFile]);

  useEffect(() => {
    const t = target.current;
    if (!t || !ready.current || paused.current || written.current === local.doc) return;
    progress(t, 'saving');
    const timer = setTimeout(() => void write(), 600);
    return () => clearTimeout(timer);
  }, [local.doc, write]);

  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') void write(true);
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, [write]);

  async function forgetFile() {
    ready.current = false;
    target.current = null;
    await storeHandle(null);
    setStatus({ kind: 'browser', canUseFile: canUseFile() });
  }

  return {
    status, cacheError, forgetFile,
    exportCopy: () => exportJson(latest.current.doc),
    isFile: target.current?.kind === 'file',
    retry(mode: 'auto' | 'load' | 'replace' = 'auto') {
      const t = target.current;
      if (t) void connect(t, mode);
    },
    async createFile() {
      const handle = await (window as PickerWindow).showSaveFilePicker!({
        suggestedName: 'resume-playground.json', types: pickerTypes,
      }).catch(() => null);
      if (handle) await useFile(handle);
    },
    async openFile() {
      const [handle] = await (window as PickerWindow).showOpenFilePicker!({ types: pickerTypes, multiple: false }).catch(() => []);
      if (handle && await handle.requestPermission({ mode: 'readwrite' }) === 'granted') await useFile(handle);
    },
    async reconnect() {
      const handle = await loadHandle();
      if (!handle) return forgetFile();
      if (await handle.requestPermission({ mode: 'readwrite' }).catch(() => 'denied') === 'granted') await useFile(handle);
    },
  };
}
