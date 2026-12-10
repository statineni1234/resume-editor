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
  if (d.version === 2) return d;
  if (d.version === 1) {
    return {
      version: 2,
      header: d.header,
      sections: d.sections,
      entries: d.entries,
      activeJobId: BASE_JOB_ID,
      jobs: [
        { id: BASE_JOB_ID, company: '', role: '', description: '', page: d.page, fit: d.fit, density: d.density, letter: defaultLetter() },
      ],
    };
  }
  throw new Error('Unknown file version');
}

function load(): ResumeDoc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem('resume-editor:doc:v1');
    if (raw) return migrate(JSON.parse(raw));
  } catch {
    /* fall through to sample */
  }
  return sampleDoc();
}

export type Mutator = (draft: ResumeDoc) => void;

const SAVED_AT_KEY = 'resume-editor:savedAt';
const HISTORY_MAX = 200;
/** Changes closer together than this (e.g. typing in a field) undo as one step. */
const COALESCE_MS = 1000;

export function useResumeDoc() {
  const [doc, setDocState] = useState<ResumeDoc>(load);
  /** When this browser's copy last changed (0 = never edited here, e.g. the first-run sample). */
  const [savedAt, setSavedAt] = useState(() => Number(localStorage.getItem(SAVED_AT_KEY)) || 0);
  const docRef = useRef(doc);
  docRef.current = doc;

  useEffect(() => {
    const json = JSON.stringify(doc);
    const stored = localStorage.getItem(STORAGE_KEY);
    if (json === stored) return;
    // The very first write (nothing stored yet) is the sample, not an edit: it must not beat a saved copy.
    const t = stored === null ? 0 : Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, json);
      localStorage.setItem(SAVED_AT_KEY, String(t));
    } catch {
      /* storage full or blocked: the disk copy (if any) still gets it */
    }
    setSavedAt(t);
  }, [doc]);

  // ---- Undo / redo ----
  const past = useRef<ResumeDoc[]>([]);
  const future = useRef<ResumeDoc[]>([]);
  const lastChange = useRef(0);
  const [, bump] = useState(0);

  const commit = useCallback((next: ResumeDoc, coalesce: boolean) => {
    const now = Date.now();
    if (!(coalesce && now - lastChange.current < COALESCE_MS && past.current.length)) {
      past.current.push(docRef.current);
      if (past.current.length > HISTORY_MAX) past.current.shift();
    }
    lastChange.current = coalesce ? now : 0;
    future.current = [];
    docRef.current = next;
    setDocState(next);
    bump((n) => n + 1);
  }, []);

  /** Apply a mutation to a deep copy of the document (undoable; quick successive edits merge into one step). */
  const update = useCallback(
    (fn: Mutator) => {
      const next = structuredClone(docRef.current);
      fn(next);
      commit(next, true);
    },
    [commit],
  );

  /** Replace the whole document (Import, Reset): one undo step of its own. */
  const setDoc = useCallback((d: ResumeDoc) => commit(d, false), [commit]);

  const step = useCallback((from: MutableRefObject<ResumeDoc[]>, to: MutableRefObject<ResumeDoc[]>) => {
    const d = from.current.pop();
    if (!d) return;
    to.current.push(docRef.current);
    lastChange.current = 0;
    docRef.current = d;
    setDocState(d);
    bump((n) => n + 1);
  }, []);
  const undo = useCallback(() => step(past, future), [step]);
  const redo = useCallback(() => step(future, past), [step]);

  /** Take a newer copy from disk without counting it as an edit here. */
  const adopt = useCallback((s: { doc: ResumeDoc; savedAt: number }) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s.doc));
      localStorage.setItem(SAVED_AT_KEY, String(s.savedAt));
    } catch {
      /* ignore */
    }
    past.current = [];
    future.current = [];
    docRef.current = s.doc;
    setSavedAt(s.savedAt);
    setDocState(s.doc);
  }, []);

  return {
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
  const host = (window as unknown as { claude?: { use: (n: string) => Promise<unknown> } }).claude;
  if (host?.use) {
    const d = (await host.use('downloads').catch(() => null)) as {
      save: (r: { filename: string; data: Blob | string }) => Promise<unknown>;
    } | null;
    if (d) {
      await d.save({ filename: name, data }).catch(() => {});
      return;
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
