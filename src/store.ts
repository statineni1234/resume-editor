import { useCallback, useEffect, useState } from 'react';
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

export function useResumeDoc() {
  const [doc, setDoc] = useState<ResumeDoc>(load);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  }, [doc]);

  /** Apply a mutation to a deep copy of the document. */
  const update = useCallback((fn: Mutator) => {
    setDoc((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  }, []);

  return { doc, setDoc, update };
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
  return migrate(JSON.parse(await file.text()));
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
