// Date ranges on entries are stored as text ("Jan 2023 – Present") so LaTeX and older files keep working.
// These helpers read that text into months and years (for the pickers and for sorting) and write it back
// in one consistent style.
import type { Entry, SectionKind } from './types';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A point in time: month 1–12, or null when only the year is known. */
export interface YearMonth {
  year: number;
  month: number | null;
}
export interface DateRange {
  start: YearMonth | null;
  /** 'present' for an ongoing role. */
  end: YearMonth | 'present' | null;
}

/** Which text field holds the dates, by section kind. */
export function dateField(kind: SectionKind): 'rightTop' | 'rightBottom' | null {
  if (kind === 'experience' || kind === 'projects') return 'rightBottom';
  if (kind === 'education') return 'rightTop';
  return null;
}

const MONTH_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?$/i;
const SEASONS: Record<string, number> = { spring: 3, summer: 6, fall: 9, autumn: 9, winter: 12 };
const PRESENT_RE = /^(present|current|now|ongoing|today)$/i;

function parsePoint(s: string): YearMonth | 'present' | null {
  const t = s.trim().replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!t) return null;
  if (PRESENT_RE.test(t)) return 'present';
  let m = t.match(/^(\d{1,2})\s*[/.-]\s*(\d{4})$/); // 12/2023
  if (m && +m[1] >= 1 && +m[1] <= 12) return { year: +m[2], month: +m[1] };
  m = t.match(/^(\d{4})\s*[/.-]\s*(\d{1,2})$/); // 2023-12
  if (m && +m[2] >= 1 && +m[2] <= 12) return { year: +m[1], month: +m[2] };
  m = t.match(/^(\d{4})$/);
  if (m) return { year: +m[1], month: null };
  m = t.match(/^([A-Za-z]+\.?) (\d{4})$/); // Dec 2023, December 2023, Summer 2022
  if (m) {
    const word = m[1].toLowerCase();
    if (MONTH_RE.test(word)) return { year: +m[2], month: MONTHS.findIndex((x) => word.startsWith(x.toLowerCase())) + 1 };
    if (SEASONS[word]) return { year: +m[2], month: SEASONS[word] };
  }
  return null;
}

/** Read "Jan 2023 – Present", "2019 - 2023", "May 2020" … Returns null if the text isn't a date range. */
export function parseRange(text: string): DateRange | null {
  const t = text.trim();
  if (!t) return { start: null, end: null };
  const parts = t.split(/\s*(?:–|—|-{1,2}|\bto\b|\buntil\b)\s*/i).filter(Boolean);
  if (parts.length === 1) {
    const p = parsePoint(parts[0]);
    if (!p) return null;
    return p === 'present' ? { start: null, end: 'present' } : { start: null, end: p };
  }
  if (parts.length !== 2) return null;
  const start = parsePoint(parts[0]);
  const end = parsePoint(parts[1]);
  if (!start || start === 'present' || !end) return null;
  return { start, end };
}

function formatPoint(p: YearMonth): string {
  return p.month ? `${MONTHS[p.month - 1]} ${p.year}` : String(p.year);
}

/** Write a range in the one style used everywhere: "Jan 2023 – Present", "Aug 2018 – May 2020", "May 2020". */
export function formatRange(r: DateRange): string {
  const end = r.end === 'present' ? 'Present' : r.end ? formatPoint(r.end) : '';
  const start = r.start ? formatPoint(r.start) : '';
  return start && end ? `${start} – ${end}` : start || end;
}

const rank = (p: YearMonth | 'present' | null) =>
  p === 'present' ? Number.POSITIVE_INFINITY : p ? p.year * 12 + (p.month ?? 12) : Number.NEGATIVE_INFINITY;

/** True when the end comes before the start. */
export function endsBeforeStart(r: DateRange): boolean {
  return !!r.start && !!r.end && r.end !== 'present' && rank(r.end) < r.start.year * 12 + (r.start.month ?? 1);
}

/**
 * Newest first: ongoing roles on top, then by end date, then by start date.
 * Entries whose dates can't be read keep their order, after the dated ones.
 */
export function sortNewestFirst(entries: Entry[], kind: SectionKind): Entry[] {
  const field = dateField(kind);
  if (!field) return entries;
  const keyed = entries.map((e, i) => {
    const r = parseRange(e[field]);
    const end = r ? rank(r.end ?? r.start) : Number.NEGATIVE_INFINITY;
    const start = r ? rank(r.start ?? (r.end === 'present' ? null : r.end)) : Number.NEGATIVE_INFINITY;
    return { e, i, end, start };
  });
  keyed.sort((a, b) => b.end - a.end || b.start - a.start || a.i - b.i);
  return keyed.map((k) => k.e);
}
