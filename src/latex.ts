import { DEFAULT_FONT, type Entry, type Header, type Job, type ResumeDoc, type ResumeFont, type Section } from './types';

/**
 * Everything above this line never changes between compiles, so a compiler can precompile it
 * once into a format file and skip it on every later run (the server does this with mylatexformat,
 * the in-browser engine caches its own format).
 */
export const STATIC_MARKER = '% ==== END STATIC PREAMBLE ====';

/**
 * Fit-to-pages happens inside TeX in a single run: \rfit typesets the body into a scratch box at
 * different sizes, binary-searching for the largest size whose height fits the page budget, then
 * typesets it for real. Typesetting a resume takes milliseconds; a whole extra compile takes
 * hundreds, so this is ~6x faster than compiling once per guess.
 */
const STATIC_PREAMBLE = String.raw`\documentclass[letterpaper]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
FONTPKG
\usepackage[letterpaper,margin=0.5in]{geometry}
\usepackage{enumitem}
\usepackage{tabularx}
\usepackage{xcolor}
\usepackage[hidelinks]{hyperref}
\usepackage{microtype}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\makeatletter
\newdimen\rfs \newdimen\rls \newdimen\rgap \newdimen\rtmp
\newdimen\rlo \newdimen\rhi \newdimen\rmid \newdimen\rlimit \newdimen\rh \newcount\riter
\newbox\rtrial
% \rsize{factor}: body text size times factor
\newcommand\rsize[1]{\rtmp=#1\rfs\relax\rls=1.24\rtmp\relax\fontsize{\the\rtmp}{\the\rls}\selectfont}
% sizes for the current \rscale; spacing shrinks faster (scale squared) than text
\def\rsetup{\rfs=10.5pt \rfs=\rscale\rfs \rgap=1pt \rgap=\rscale\rgap \rgap=\rscale\rgap \rsize{1}}
\def\rtry#1{\edef\rscale{\strip@pt\dimexpr#1\relax}%
  \setbox\rtrial=\vbox{\hsize=\textwidth \linewidth=\textwidth \rsetup\rcontent}%
  \rh=\ht\rtrial \advance\rh by \dp\rtrial}
\def\rbisect{\ifnum\riter>0 \advance\riter by -1
  \rmid=\rlo \advance\rmid by \rhi \divide\rmid by 2
  \rtry{\rmid}\ifdim\rh>\rlimit \rhi=\rmid \else \rlo=\rmid \fi
  \expandafter\rbisect\fi}
% \rfit{pages}{min scale}{max scale}{slack}: sets \rscale to the largest size that fits
\newcommand\rfit[4]{\rlimit=#1\textheight \advance\rlimit by -#4\relax
  \rlo=#2pt \rhi=#3pt
  \rtry{\rhi}%
  \ifdim\rh>\rlimit
    \rtry{\rlo}%
    \ifdim\rh>\rlimit \def\rscale{#2}\typeout{RFIT-OVERFLOW}%
    \else \riter=7 \rbisect \edef\rscale{\strip@pt\rlo}\fi
  \else \edef\rscale{#3}\fi
  \typeout{RFIT-SCALE=\rscale}}
\AtEndDocument{\typeout{RFIT-PAGES=\thepage}}
\makeatother
\newcommand\rsection[1]{\par\vspace{9\rgap}{\rsize{1.2}\bfseries #1\par}\vspace{1\rgap}\hrule height 0.6pt\vspace{4\rgap}}
\newcommand\rline[2]{\noindent\textbf{#1}\hfill{}#2\par}
\newcommand\rsub[2]{\noindent\textit{#1}\hfill\textit{#2}\par}
\newenvironment{rbullets}{\begin{itemize}[leftmargin=1.3em,topsep=1.5\rgap,itemsep=0.5\rgap,parsep=0pt,partopsep=0pt]}{\end{itemize}}
`;

/**
 * Charter typeface: Debian/Ubuntu TeX Live ships the classic `charter` metrics, the in-browser
 * TeX Live ships `XCharter` (the same design, extended). They look the same.
 */
export type FontFlavor = 'charter' | 'xcharter';

/** Preamble lines that load each typeface (all are pdflatex Type 1 fonts). */
function fontPreamble(face: ResumeFont, flavor: FontFlavor | undefined): string {
  switch (face) {
    case 'pagella': return String.raw`\usepackage{tgpagella}`;
    case 'heros': return String.raw`\usepackage{tgheros}\renewcommand*\familydefault{\sfdefault}`;
    case 'lato': return String.raw`\usepackage[default]{lato}`;
    default: return flavor === 'charter' ? String.raw`\usepackage{charter}` : String.raw`\usepackage{XCharter}`;
  }
}

export interface FitOptions {
  font?: FontFlavor;
  /** Typeface; Charter when absent. */
  face?: ResumeFont;
  /** Target page count, or null for a fixed size. */
  pages: number | null;
  /** Fixed size (when pages is null), 1 = 10.5pt body text. */
  scale: number;
  min: number;
  max: number;
}

/** The dynamic part: define the body, pick the size, typeset. */
function documentTex(content: string, fit: FitOptions, setup = ''): string {
  // Page breaks only fall between entries, so a multi-page fit loses a little space per break.
  const slack = fit.pages ? `${4 + (fit.pages - 1) * 36}pt` : '0pt';
  const sizing = fit.pages
    ? `\\rfit{${fit.pages}}{${fit.min}}{${fit.max}}{${slack}}`
    : `\\def\\rscale{${fit.scale.toFixed(4)}}\\typeout{RFIT-SCALE=\\rscale}`;
  const preamble = STATIC_PREAMBLE.replace('FONTPKG', () => fontPreamble(fit.face ?? DEFAULT_FONT, fit.font));
  return `${preamble}${STATIC_MARKER}
\\begin{document}
${setup}\\long\\def\\rcontent{%
${content}}
${sizing}
\\rsetup
\\rcontent
\\end{document}
`;
}

/** Read what \\rfit decided from a TeX log. */
export function parseFitLog(log: string): { scale: number | null; pages: number | null; overflow: boolean } {
  const scale = log.match(/RFIT-SCALE=([0-9.]+)/);
  const pages = log.match(/RFIT-PAGES=(\d+)/);
  return {
    scale: scale ? Number(scale[1]) : null,
    pages: pages ? Number(pages[1]) : null,
    overflow: log.includes('RFIT-OVERFLOW'),
  };
}

const CHAR_MAP: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '&': '\\&',
  '%': '\\%',
  $: '\\$',
  '#': '\\#',
  _: '\\_',
  '{': '\\{',
  '}': '\\}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
  '|': '\\textbar{}',
  '<': '\\textless{}',
  '>': '\\textgreater{}',
  '‐': '-',
  '‑': '-',
  '‒': '--',
  '–': '--',
  '—': '---',
  '‘': '`',
  '’': "'",
  '“': '``',
  '”': "''",
  '•': '\\textbullet{}',
  '…': '\\ldots{}',
  ' ': '~',
};

/** Escape text for LaTeX; characters pdflatex can't typeset are dropped rather than breaking the build. */
export function tex(s: string): string {
  let out = '';
  for (const ch of s) {
    if (ch in CHAR_MAP) out += CHAR_MAP[ch];
    else if (ch.codePointAt(0)! > 0x17f) out += '';
    else out += ch;
  }
  return out;
}

function headerTex(h: Header): string {
  const contacts = h.contacts.filter((c) => c.trim()).map(tex).join(' \\enspace\\textbar\\enspace ');
  return String.raw`{\centering
{\rsize{2.1}\bfseries ${tex(h.name)}\par}
\vspace{2\rgap}
{\rsize{0.95}${contacts}\par}
}
\vspace{6\rgap}
`;
}

function entryTex(e: Entry, bullets: string[]): string {
  const lines: string[] = [];
  if (e.subtitle) {
    lines.push(`\\rline{${tex(e.title)}}{${tex(e.rightTop)}}`);
    lines.push(`\\rsub{${tex(e.subtitle)}}{${tex(e.rightBottom)}}`);
  } else {
    const right = [e.rightTop && `\\textit{${tex(e.rightTop)}}`, e.rightBottom && `\\textit{${tex(e.rightBottom)}}`]
      .filter(Boolean)
      .join(' \\textperiodcentered{} ');
    lines.push(`\\rline{${tex(e.title)}}{${right}}`);
  }
  if (bullets.length) {
    lines.push('\\begin{rbullets}', ...bullets.map((b) => `  \\item ${tex(b)}`), '\\end{rbullets}');
  }
  // minipage keeps an entry from splitting across pages
  return `\\noindent\\begin{minipage}[t]{\\linewidth}\n${lines.join('\n')}\n\\end{minipage}\\par`;
}

function skillsTex(entries: { e: Entry; bullets: string[] }[]): string {
  const rows: string[] = [];
  for (let i = 0; i < entries.length; i += 3) {
    const chunk = entries.slice(i, i + 3);
    while (chunk.length < 3) chunk.push({ e: { title: '' } as Entry, bullets: [] });
    rows.push(chunk.map((c) => (c.e.title ? `\\textbf{${tex(c.e.title)}}` : '')).join(' & ') + ' \\\\');
    rows.push(chunk.map((c) => tex(c.bullets.join(', '))).join(' & ') + ' \\\\[3\\rgap]');
  }
  return `\\noindent\\begin{tabularx}{\\linewidth}{@{}*{3}{>{\\raggedright\\arraybackslash}X}@{}}\n${rows.join('\n')}\n\\end{tabularx}`;
}

export function resumeTex(doc: ResumeDoc, job: Job, fit: FitOptions): string {
  const sections = new Map<string, Section>(doc.sections.map((s) => [s.id, s]));
  const entries = new Map<string, Entry>(doc.entries.map((e) => [e.id, e]));
  const body: string[] = [];

  for (const ps of job.page) {
    const section = sections.get(ps.sectionId);
    if (!section) continue;
    const items = ps.items
      .map((it) => {
        const e = entries.get(it.entryId);
        if (!e) return null;
        const bullets = (it.variant === 'short' ? e.shortBullets : e.longBullets).filter((b) => b.trim());
        return { e, bullets };
      })
      .filter((x): x is { e: Entry; bullets: string[] } => !!x);
    if (!items.length) continue;
    body.push(`\\rsection{${tex(section.title)}}`);
    if (section.kind === 'skills') body.push(skillsTex(items));
    else body.push(items.map(({ e, bullets }) => entryTex(e, bullets)).join('\n\\vspace{5\\rgap}\n'));
  }

  return documentTex(`${headerTex(doc.header)}
${body.join('\n')}
`, fit);
}

export function fillPlaceholders(s: string, doc: ResumeDoc, job: Job): string {
  const values: Record<string, string> = {
    company: job.company || 'your company',
    role: job.role || 'open',
    name: doc.header.name,
  };
  // A value ending in a period ("Acme Co.") swallows the sentence's own period.
  return s.replace(/\{\{\s*(company|role|name)\s*\}\}(\.?)/gi, (_, key: string, dot: string) => {
    const v = values[key.toLowerCase()];
    return v + (dot && !v.endsWith('.') ? dot : '');
  });
}

export function letterDate(date: string): string {
  return date || new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

export function letterParagraphs(doc: ResumeDoc, job: Job): string[] {
  return fillPlaceholders(job.letter.body, doc, job)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

export function letterTex(doc: ResumeDoc, job: Job, fit: FitOptions): string {
  const L = job.letter;
  const fill = (s: string) => tex(fillPlaceholders(s, doc, job));
  const recipient = fillPlaceholders(L.recipient, doc, job)
    .split('\n')
    .filter((l) => l.trim())
    .map(tex)
    .join('\\\\\n');
  const paras = letterParagraphs(doc, job).map(tex).join('\n\n\\vspace{8\\rgap}\n');

  const content = `\\rsize{1.05}
${headerTex(doc.header)}
\\hrule height 0.4pt
\\vspace{14\\rgap}
${tex(letterDate(L.date))}\\par
\\vspace{12\\rgap}
${recipient}\\par
\\vspace{12\\rgap}
${fill(L.greeting)}\\par
\\vspace{8\\rgap}
${paras}\\par
\\vspace{12\\rgap}
${fill(L.closing)}\\par
\\vspace{24\\rgap}
${tex(doc.header.name)}\\par
`;
  return documentTex(content, fit, '\\newgeometry{margin=1in}\n');
}
