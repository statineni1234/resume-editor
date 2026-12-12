import { uid } from './store';
import { activeJob, type Job, type ResumeDoc, type Variant } from './types';

export function setVariant(doc: ResumeDoc, id: string, variant: Variant) {
  const job = activeJob(doc);
  const entry = doc.entries.find(e => e.id === id);
  if (!entry) return;
  let section = job.page.find(s => s.sectionId === entry.sectionId);
  if (!section) {
    section = { id: uid('ps'), sectionId: entry.sectionId, items: [] };
    job.page.push(section);
  }
  const item = section.items.find(i => i.entryId === id);
  if (item) item.variant = variant;
  else section.items.push({ id: uid('pi'), entryId: id, variant });
}

export function removePlacement(job: Job, id: string) {
  for (const section of job.page) section.items = section.items.filter(i => i.entryId !== id);
  job.pins = job.pins?.filter(item => item !== id);
}

export function deleteEntries(doc: ResumeDoc, ids: string[]) {
  doc.entries = doc.entries.filter(e => !ids.includes(e.id));
  for (const job of doc.jobs) {
    for (const id of ids) {
      removePlacement(job, id);
      if (job.overrides) delete job.overrides[id];
    }
  }
}

export function move<T extends { id: string }>(items: T[], id: string, delta: number) {
  const index = items.findIndex(i => i.id === id);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= items.length) return;
  items.splice(next, 0, ...items.splice(index, 1));
}
