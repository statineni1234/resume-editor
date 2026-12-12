import { validate } from './validate';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { BASE_JOB_ID, type Entry, type FitMode, type PageSection, type ResumeDoc, type Section, type SectionKind } from './types';
import { defaultLetter, sampleDoc } from './sample';

const STORAGE_KEY = 'resume-editor:doc:v2';

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

interface ResumeDocV1 {
  version: 1;
  header: ResumeDoc['header'];
  sections: Section[];
  entries: Entry[];
  page: PageSection[];
  fit: FitMode;
  density: number;
}

/** Bring older saved documents up to the current shape. */
export function migrate(raw: unknown): ResumeDoc {
  const d = raw as ResumeDoc | ResumeDocV1;
  if (!d || !Array.isArray(d.sections) || !Array.isArray(d.entries)) throw new Error('Not a resume-editor file');
  if (d.version === 2) return validate(d);
  if (d.version === 1) {
    return validate({
      version: 2,
      header: d.header,
      sections: d.sections,
      entries: d.entries,
      activeJobId: BASE_JOB_ID,
      jobs: [
        { id: BASE_JOB_ID, company: '', role: '', description: '', page: d.page, fit: d.fit, density: d.density, letter: defaultLetter() },
      ],
    });
  }
  throw new Error('Unknown file version');
}

const SAVED_AT_KEY = 'resume-editor:savedAt';
const HISTORY_MAX = 200;
export type Mutator = (draft: ResumeDoc) => void;
export type Update = (fn: Mutator, group?: string) => void;

// Layout preferences are optional even if storage is full or disabled.
export const preferences = {
  getItem(key: string) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  setItem(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* keep the in-memory preference */ }
  },
};

function load() {
  const raw = preferences.getItem(STORAGE_KEY);
  const json = raw ?? preferences.getItem('resume-editor:doc:v1');
  try {
    return { raw, doc: json !== null ? migrate(JSON.parse(json)) : sampleDoc(),
      savedAt: json ? Number(preferences.getItem(SAVED_AT_KEY) ?? 1) : 0 };
  } catch {
    return { raw, doc: sampleDoc(), savedAt: 0, invalid: true };
  }
}

export function useResumeDoc() {
  const [initial] = useState(load);
  const [doc, setDocState] = useState(initial.doc);
  const [savedAt, setSavedAt] = useState(initial.savedAt);
  const docRef = useRef(doc);
  const cached = useRef(initial.raw);
  const [cacheError, setCacheError] = useState(initial.invalid ? 'Unreadable browser copy' : '');

  const checkCache = useCallback(() => {
    if (preferences.getItem(STORAGE_KEY) !== cached.current) {
      setCacheError('Another tab changed this document');
      return false;
    }
    return true;
  }, []);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || !e.key) checkCache();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [checkCache]);

  const publish = useCallback((next: ResumeDoc, time?: number) => {
    docRef.current = next;
    setDocState(next);
    setSavedAt(t => time ?? Math.max(Date.now(), t + 1));
  }, []);
  useEffect(() => {
    if (initial.invalid || (doc === initial.doc && savedAt === initial.savedAt) || !checkCache()) return;
    try {
      const json = JSON.stringify(doc);
      localStorage.setItem(STORAGE_KEY, json);
      cached.current = json;
      localStorage.setItem(SAVED_AT_KEY, String(savedAt));
      setCacheError('');
    } catch {
      setCacheError('Browser storage failed');
    }
  }, [doc, savedAt, initial, checkCache]);

  // ---- Undo / redo ----
  const past = useRef<ResumeDoc[]>([]);
  const future = useRef<ResumeDoc[]>([]);
  const lastChange = useRef({ group: '', time: 0 });

  const commit = useCallback((next: ResumeDoc, group?: string) => {
    const now = Date.now();
    if (!(group && group === lastChange.current.group && now - lastChange.current.time < 1000 && past.current.length)) {
      past.current.push(docRef.current);
      if (past.current.length > HISTORY_MAX) past.current.shift();
    }
    lastChange.current = { group: group ?? '', time: now };
    future.current = [];
    publish(next);
  }, [publish]);

  /** Apply a mutation to a deep copy of the document (undoable; only consecutive edits of the same named field merge). */
  const update = useCallback(
    (fn: Mutator, group?: string) => {
      const next = structuredClone(docRef.current);
      fn(next);
      commit(next, group);
    },
    [commit],
  );

  /** Replace the whole document (Import, Reset): one undo step of its own. */
  const setDoc = useCallback((d: ResumeDoc) => commit(d), [commit]);

  const step = useCallback((from: MutableRefObject<ResumeDoc[]>, to: MutableRefObject<ResumeDoc[]>) => {
    const d = from.current.pop();
    if (!d) return;
    to.current.push(docRef.current);
    lastChange.current.group = '';
    publish(d);
  }, [publish]);
  const undo = useCallback(() => step(past, future), [step]);
  const redo = useCallback(() => step(future, past), [step]);

  /** Take a newer copy from disk without counting it as an edit here. */
  const adopt = useCallback((s: { doc: ResumeDoc; savedAt: number }) => {
    past.current = [];
    future.current = [];
    lastChange.current.group = '';
    publish(s.doc, s.savedAt);
  }, [publish]);

  return {
    cacheError,
    doc,
    savedAt,
    setDoc,
    update,
    adopt,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}

export function newEntry(section: Section): Entry {
  const blank: Record<SectionKind, Partial<Entry>> = {
    experience: { title: 'New Company', subtitle: 'Role', rightTop: 'City, ST', rightBottom: 'Start – End' },
    projects: { title: 'New Project', rightTop: 'Tools', rightBottom: 'Start – End' },
    education: { title: 'New School', subtitle: 'Degree', rightTop: 'Start – End' },
    skills: { title: 'New Category', shortBullets: ['Skill A, Skill B'], longBullets: ['Skill A, Skill B, Skill C'] },
    custom: { title: 'New Item' },
  };
  return {
    id: uid('e'),
    sectionId: section.id,
    title: '',
    rightTop: '',
    subtitle: '',
    rightBottom: '',
    shortBullets: section.kind === 'education' ? [] : ['Short version bullet'],
    longBullets: section.kind === 'education' ? [] : ['Long version bullet one', 'Long version bullet two'],
    ...blank[section.kind],
  };
}

export function exportJson(doc: ResumeDoc) {
  void download(`${slug(doc.header.name)}.json`, JSON.stringify(doc, null, 2), 'application/json');
}

export async function importJson(file: File): Promise<ResumeDoc> {
  const j = JSON.parse(await file.text());
  // Accept an Export file or a save file ({ savedAt, doc }).
  return migrate(j && typeof j === 'object' && 'doc' in j && 'savedAt' in j ? j.doc : j);
}

/**
 * Save a file. Inside a Claude artifact, downloads go through the host's `downloads` capability
 * (the sandbox blocks ordinary ones); everywhere else, an ordinary download link.
 */
export async function download(name: string, data: Blob | string, type: string): Promise<void> {
  if (import.meta.env.VITE_MOBILE === '1') {
    // The iOS / Android app has no downloads folder: write the file, then open the share sheet
    // (Save to Files, Drive, Mail, ...).
    const { shareFile } = await import('./mobileShare');
    return shareFile(name, typeof data === 'string' ? new Blob([data], { type }) : data);
  }
  const host = (window as unknown as { claude?: { use: (n: string) => Promise<unknown> } }).claude;
  if (host?.use) {
    const d = (await host.use('downloads').catch(() => null)) as {
      save: (r: { filename: string; data: Blob | string }) => Promise<unknown>;
    } | null;
    if (d) {
      try {
        await d.save({ filename: name, data });
        return;
      } catch { /* try the ordinary download path below */ }
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function slug(s: string): string {
  return s.trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'resume';
}
