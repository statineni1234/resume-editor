import { scoreEntry, type Keyword } from './keywords';
import { uid } from './store';
import type { Job, PageSection, ResumeDoc } from './types';

/**
 * Rebuild a job's page around the job description:
 * - experience: keep every job (gaps look odd), long version for the most relevant, short for the rest
 * - projects: only the best-matching few, most relevant first
 * - everything else: kept as is
 * Section order is kept; sections not yet on the page are added at the end.
 */
export function autoTailor(doc: ResumeDoc, job: Job, kws: Keyword[]): PageSection[] {
  const order = [
    ...job.page.map((p) => p.sectionId),
    ...doc.sections.map((s) => s.id).filter((id) => !job.page.some((p) => p.sectionId === id)),
  ];
  const result: PageSection[] = [];

  for (const sectionId of order) {
    const section = doc.sections.find((s) => s.id === sectionId);
    if (!section) continue;
    const existing = job.page.find((p) => p.sectionId === sectionId);
    const entries = doc.entries.filter((e) => e.sectionId === sectionId);
    const scored = entries.map((e) => ({ e, s: scoreEntry(e, kws) }));
    const best = Math.max(0, ...scored.map((x) => x.s));
    let items: PageSection['items'];

    switch (section.kind) {
      case 'experience':
        items = scored.map(({ e, s }) => ({
          id: uid('pi'),
          entryId: e.id,
          variant: best > 0 && s >= best * 0.5 ? 'long' : 'short',
        }));
        break;
      case 'projects': {
        const ranked = [...scored].sort((a, b) => b.s - a.s);
        const keep = ranked.filter((x, i) => i < 2 || (i < 3 && x.s > 0));
        items = keep.map(({ e }, i) => ({ id: uid('pi'), entryId: e.id, variant: i < 2 ? 'long' : 'short' }));
        break;
      }
      default:
        if (existing) {
          result.push(existing);
          continue;
        }
        items = entries.map((e) => ({ id: uid('pi'), entryId: e.id, variant: 'long' }));
    }
    // Preserve the selected wording and relative position of pinned entries.
    if (existing && job.pins?.length) {
      const pinned = existing.items.filter(i => job.pins!.includes(i.entryId));
      items = items.filter(i => !pinned.some(p => p.entryId === i.entryId));
      for (const item of pinned) items.splice(existing.items.indexOf(item), 0, item);
    }
    if (items.length) result.push({ id: existing?.id ?? uid('ps'), sectionId, items });
  }
  return result;
}
