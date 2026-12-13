import { KIND_LABELS, BASE_JOB_ID, STAGES, FONTS, type ResumeDoc, type Entry } from './types';

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Incomplete or inconsistent resume. Check jobs, sections and entries.');
}

function strings(...values: unknown[]) {
  check(values.every(v => typeof v === 'string'));
}

function list(value: unknown) {
  check(Array.isArray(value) && value.every(v => typeof v === 'string'));
}

export function validate(doc: ResumeDoc) {
  check(doc && doc.header && Array.isArray(doc.jobs) && Array.isArray(doc.sections) && Array.isArray(doc.entries));
  strings(doc.header.name, doc.activeJobId);
  list(doc.header.contacts);
  if (doc.font !== undefined) check(FONTS.some(f => f.id === doc.font));
  for (const group of [doc.sections, doc.entries, doc.jobs]) {
    check(group.every(x => x && typeof x.id === 'string' && x.id));
    check(new Set(group.map(x => x.id)).size === group.length);
  }
  const sections = new Set(doc.sections.map(s => s.id));
  for (const s of doc.sections) {
    strings(s.title, s.kind);
    check(Object.hasOwn(KIND_LABELS, s.kind));
  }
  function entry(e: Entry) {
    check(e && sections.has(e.sectionId));
    strings(e.title, e.subtitle, e.rightTop, e.rightBottom);
    list(e.shortBullets);
    list(e.longBullets);
  }
  doc.entries.forEach(entry);
  const entries = new Map(doc.entries.map(e => [e.id, e]));
  check(doc.jobs.some(j => j.id === BASE_JOB_ID) && doc.jobs.some(j => j.id === doc.activeJobId));
  for (const j of doc.jobs) {
    check(j.letter && Array.isArray(j.page) && [1, 2, 'off'].includes(j.fit) && Number.isFinite(j.density));
    strings(j.company, j.role, j.description, j.letter.body, j.letter.date, j.letter.recipient, j.letter.greeting, j.letter.closing);
    const seen = new Set<string>();
    for (const ps of j.page) {
      check(ps && sections.has(ps.sectionId) && Array.isArray(ps.items));
      strings(ps.id);
      for (const it of ps.items) {
        check(it && entries.get(it.entryId)?.sectionId === ps.sectionId && ['long','short'].includes(it.variant));
        strings(it.id);
        check(!seen.has(it.entryId));
        seen.add(it.entryId);
      }
    }
    if (j.pins !== undefined) list(j.pins);
    if (j.overrides !== undefined) {
      check(j.overrides && typeof j.overrides === 'object' && !Array.isArray(j.overrides));
      for (const [id, e] of Object.entries(j.overrides)) {
        entry(e);
        check(id === e.id && entries.get(id)?.sectionId === e.sectionId);
      }
    }
    if (j.tracking !== undefined) {
      check(j.tracking && typeof j.tracking === 'object');
      strings(...Object.values(j.tracking));
      if (j.tracking.status) check(STAGES.includes(j.tracking.status));
    }
  }
  return doc;
}
