import type { Entry, Job, ResumeDoc } from './types';

/** Common English and job-posting filler words that say nothing about the role. */
const STOP = new Set(
  `a about above across after again against all also am an and any are as at be because been before being below
between both but by can could did do does doing down during each either etc few for from further had has have
having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on
once only or other our ours out over own per same she should so some such than that the their theirs them then
there these they this those through to too under until up very via was we were what when where which while who
whom why will with within without would you your yours
ability able across work working works job role position candidate candidates team teams company opportunity
opportunities including include includes required requirements require requires preferred plus strong excellent
experience experienced years year using use used new well must may including responsibilities responsible
looking seeking join help ensure provide provides support supporting related relevant knowledge skills skill
understanding equivalent degree bachelor bachelors master masters field minimum least etc e.g i.e like within
day days time full part based level highly great good best other others one two three four five make makes
across key various multiple within us our we're you'll you're will all-around environment benefits salary pay
apply application equal employer status gender race religion disability veteran national origin orientation
identity age marital protected law applicable accommodation
build building deliver delivering collaborate collaborating partner partnering drive driving manage managing
work closely ideal ideally passion passionate want wants need needs get gets take takes able across
competitive office remote hybrid location located inc llc corp co ltd company's`.split(/\s+/),
);

export interface Keyword {
  term: string;
  weight: number;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‐-―]/g, '-')
    .replace(/[^a-z0-9+#./\- ]+/g, ' ')
    .replace(/(^|\s)[./-]+|[./-]+(?=\s|$)/g, ' ');
}

function tokens(text: string): string[] {
  return normalize(text).split(/\s+/).filter(Boolean);
}

const useful = (t: string) => !STOP.has(t) && !/^\d+$/.test(t) && (t.length > 1 || t === 'r' || t === 'c');

/** Pull the terms that matter out of a job description, most important first. */
export function extractKeywords(description: string, exclude: string[] = [], max = 30): Keyword[] {
  // The employer's own name says nothing about fit.
  const skip = new Set(exclude.flatMap((x) => tokens(x)));
  const toks = tokens(description).filter((t) => !skip.has(t));
  const counts = new Map<string, number>();
  const bump = (k: string, by = 1) => counts.set(k, (counts.get(k) ?? 0) + by);
  for (let i = 0; i < toks.length; i++) {
    if (!useful(toks[i])) continue;
    bump(toks[i]);
    if (i + 1 < toks.length && useful(toks[i + 1])) bump(`${toks[i]} ${toks[i + 1]}`, 1);
  }
  // A two-word phrase is only worth showing if it repeats. A word that mostly appears inside a
  // kept phrase ("power" in "power bi") is dropped in favour of the phrase.
  const phrases = [...counts].filter(([k, c]) => k.includes(' ') && c >= 2);
  for (const [k] of counts) if (k.includes(' ') && (counts.get(k) ?? 0) < 2) counts.delete(k);
  for (const [w, c] of [...counts]) {
    if (w.includes(' ')) continue;
    const inPhrases = phrases.filter(([k]) => k.split(' ').includes(w)).reduce((a, [, n]) => a + n, 0);
    if (inPhrases && c - inPhrases <= 1) counts.delete(w);
  }
  return [...counts]
    .map(([term, c]) => ({ term, weight: c * (term.includes(' ') ? 1.5 : 1) }))
    .sort((a, b) => b.weight - a.weight || b.term.length - a.term.length)
    .slice(0, max);
}

/** Space-padded normalized text, so `includes(' sql ')` matches whole words only. */
export function searchable(text: string): string {
  return ` ${tokens(text).join(' ')} `;
}

export function entryText(e: Entry, variant: 'short' | 'long' | 'both' = 'both'): string {
  const bullets = variant === 'short' ? e.shortBullets : variant === 'long' ? e.longBullets : [...e.shortBullets, ...e.longBullets];
  return [e.title, e.rightTop, e.subtitle, e.rightBottom, ...bullets].join(' ');
}

export function matches(text: string, kws: Keyword[]): Keyword[] {
  const s = searchable(text);
  return kws.filter((k) => s.includes(` ${k.term} `));
}

/** 0..1: share of the job's keyword weight an entry covers. */
export function scoreEntry(e: Entry, kws: Keyword[]): number {
  const total = kws.reduce((a, k) => a + k.weight, 0);
  if (!total) return 0;
  return matches(entryText(e), kws).reduce((a, k) => a + k.weight, 0) / total;
}

/** Which keywords the job's current page covers. */
export function coverage(doc: ResumeDoc, job: Job, kws: Keyword[]): Set<string> {
  const byId = new Map(doc.entries.map((e) => [e.id, e]));
  // Count the version that is actually on the page (short or long).
  const text = job.page
    .flatMap((ps) => ps.items)
    .map((it) => {
      const e = byId.get(it.entryId);
      return e ? entryText(e, it.variant) : '';
    })
    .join(' ');
  return new Set(matches(text, kws).map((k) => k.term));
}

/** The resume bullets that best match the job, for quoting in a cover letter. */
export function topBullets(doc: ResumeDoc, kws: Keyword[], n = 4): { entry: Entry; bullet: string; hits: string[] }[] {
  const out: { entry: Entry; bullet: string; hits: string[]; w: number }[] = [];
  for (const e of doc.entries) {
    for (const b of e.longBullets) {
      const m = matches(b, kws);
      if (m.length) out.push({ entry: e, bullet: b, hits: m.map((k) => k.term), w: m.reduce((a, k) => a + k.weight, 0) });
    }
  }
  return out.sort((a, b) => b.w - a.w).slice(0, n);
}
