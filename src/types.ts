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

export interface ResumeDoc {
  version: 1;
  header: Header;
  sections: Section[];
  entries: Entry[];
  page: PageSection[];
  fit: FitMode;
  /** Manual density used when fit is off (1 = normal). */
  density: number;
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
