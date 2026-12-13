export type SectionKind = 'experience' | 'projects' | 'education' | 'skills' | 'custom';
export type Variant = 'short' | 'long';

/** A reusable section in the library (e.g. "Work Experience"). */
export interface Section {
  id: string;
  title: string;
  kind: SectionKind;
}

/** One entry inside a library section (a job, a degree, a project...). */
export interface Entry {
  id: string;
  sectionId: string;
  /** Left of the first line — company / school / project / skill category. */
  title: string;
  /** Right of the first line — location / tools / dates. */
  rightTop: string;
  /** Left of the second line — role / degree. */
  subtitle: string;
  /** Right of the second line — dates / GPA. */
  rightBottom: string;
  shortBullets: string[];
  longBullets: string[];
}

/** An entry placed on the page, in a short or long version. */
export interface PlacedItem {
  id: string;
  entryId: string;
  variant: Variant;
}

/** A section placed on the page, holding placed entries in order. */
export interface PageSection {
  id: string;
  sectionId: string;
  items: PlacedItem[];
}

export interface Header {
  name: string;
  contacts: string[];
}

export type FitMode = 'off' | 1 | 2;

export interface Letter {
  date: string;
  /** Recipient block, one line per line. */
  recipient: string;
  greeting: string;
  /** Paragraphs separated by a blank line. {{company}}, {{role}} and {{name}} are filled in. */
  body: string;
  closing: string;
}

/** A target job: its own resume layout and cover letter. The first job is the base resume. */
export const STAGES = ['Draft', 'Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn'] as const;
export interface Job {
  overrides?: Record<string, Entry>;
  pins?: string[];
  tracking?: {
    status?: typeof STAGES[number];
    url?: string;
    applied?: string;
    deadline?: string;
    interview?: string;
    notes?: string;
  };
  id: string;
  company: string;
  role: string;
  description: string;
  page: PageSection[];
  fit: FitMode;
  /** Manual size used when fit is off (1 = normal). */
  density: number;
  letter: Letter;
}

/** Typefaces offered for the resume and cover letter; every one compiles on both engines. */
export const FONTS = [
  { id: 'charter', label: 'Charter', hint: 'Classic serif, very readable small' },
  { id: 'pagella', label: 'Palatino', hint: 'Warm, traditional serif' },
  { id: 'heros', label: 'Helvetica', hint: 'Neutral, corporate sans-serif' },
  { id: 'lato', label: 'Lato', hint: 'Modern, friendly sans-serif' },
] as const;
export type ResumeFont = typeof FONTS[number]['id'];
export const DEFAULT_FONT: ResumeFont = 'charter';

export interface ResumeDoc {
  version: 2;
  /** Typeface for the resume and cover letter (Charter when absent). */
  font?: ResumeFont;
  header: Header;
  sections: Section[];
  entries: Entry[];
  jobs: Job[];
  activeJobId: string;
}

export const BASE_JOB_ID = 'base';

export function activeJob(doc: ResumeDoc): Job {
  return doc.jobs.find((j) => j.id === doc.activeJobId) ?? doc.jobs[0];
}

/** Resolve the active application's wording without modifying the shared library. */
export function forJob(doc: ResumeDoc, job: Job): ResumeDoc {
  const overrides = job.overrides;
  if (!overrides) return doc;
  return { ...doc, entries: doc.entries.map(e => Object.hasOwn(overrides, e.id) ? overrides[e.id] : e) };
}

export function jobLabel(job: Job): string {
  if (job.id === BASE_JOB_ID) return 'Base resume';
  return [job.company, job.role].filter(Boolean).join(' — ') || 'Untitled job';
}

export const KIND_LABELS: Record<SectionKind, string> = {
  experience: 'Experience',
  projects: 'Projects',
  education: 'Education',
  skills: 'Skills',
  custom: 'Custom',
};

export const FIELD_LABELS: Record<SectionKind, [string, string, string, string]> = {
  experience: ['Company', 'Location', 'Role / title', 'Dates'],
  projects: ['Project name', 'Tools / tech', 'Role or context', 'Dates'],
  education: ['School', 'Dates', 'Degree', 'GPA / honors'],
  skills: ['Category', '', '', ''],
  custom: ['Title', 'Right (top)', 'Subtitle', 'Right (bottom)'],
};
