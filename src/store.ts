import { useCallback, useEffect, useState } from 'react';
import type { Entry, ResumeDoc, Section, SectionKind } from './types';
import { sampleDoc } from './sample';

const STORAGE_KEY = 'resume-editor:doc:v1';

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function load(): ResumeDoc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ResumeDoc;
      if (parsed && parsed.version === 1) return parsed;
    }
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
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${doc.header.name.replace(/\s+/g, '_') || 'resume'}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function importJson(file: File): Promise<ResumeDoc> {
  const parsed = JSON.parse(await file.text()) as ResumeDoc;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.sections)) {
    throw new Error('Not a resume-editor file');
  }
  return parsed;
}
