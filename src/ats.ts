// ATS check: read the compiled PDF back the way an applicant tracking system does (plain text,
// in reading order), then test the things those systems commonly trip on.
import { loadPdfJs } from './PdfView';
import { matches, type Keyword } from './keywords';
import { activeJob, type Entry, type ResumeDoc } from './types';

export type CheckStatus = 'pass' | 'warn' | 'fail';
export interface Check {
  id: string;
  status: CheckStatus;
  label: string;
  detail: string;
}
export interface AtsReport {
  text: string;
  pages: number;
  checks: Check[];
  keywordsFound: string[];
  keywordsMissing: string[];
}

/** Plain text of a PDF, one line per visual line, pages separated by a blank line. */
export async function extractPdfText(pdf: Blob): Promise<{ text: string; pages: number }> {
  const lib = await loadPdfJs();
  const task = lib.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) });
  const doc = await task.promise;
  const pages: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      // Group text pieces into lines by their baseline, then order each line left to right.
      const lines: { y: number; items: { x: number; w: number; s: string }[] }[] = [];
      for (const it of content.items) {
        if (!('str' in it) || !it.str) continue;
        const [, , , , x, y] = it.transform as number[];
        let line = lines.find((l) => Math.abs(l.y - y) < 2);
        if (!line) lines.push((line = { y, items: [] }));
        line.items.push({ x, w: it.width, s: it.str });
      }
      lines.sort((a, b) => b.y - a.y);
      pages.push(
        lines
          .map((l) => {
            l.items.sort((a, b) => a.x - b.x);
            let out = '';
            let end = -Infinity;
            for (const i of l.items) {
              // A visible gap between pieces is a space (or a column gap) for the reader.
              if (out && i.x - end > 1 && !/\s$/.test(out) && !/^\s/.test(i.s)) out += i.x - end > 20 ? '   ' : ' ';
              out += i.s;
              end = i.x + i.w;
            }
            return out.trimEnd();
          })
          .join('\n'),
      );
    }
  } finally {
    void task.destroy();
  }
  return { text: pages.join('\n\n'), pages: doc.numPages };
}

/** Section titles most ATS parsers recognise, by kind. */
const STANDARD_HEADINGS: [RegExp, string][] = [
  [/\b(work |professional |relevant )?(experience|employment|work history|career history)\b/i, 'Experience'],
  [/\beducation\b|\bacademic/i, 'Education'],
  [/\bskills?\b|\btechnical (skills|proficienc)|\bcompetenc|\btechnologies\b/i, 'Skills'],
  [/\bprojects?\b/i, 'Projects'],
  [/\bcertifications?\b|\blicen[cs]es?\b/i, 'Certifications'],
  [/\bsummary\b|\bprofile\b|\bobjective\b/i, 'Summary'],
  [/\bawards?\b|\bhonou?rs\b|\bachievements?\b/i, 'Awards'],
  [/\bpublications?\b|\bvolunteer|\bleadership\b|\blanguages?\b|\binterests?\b|\bactivities\b|\bcourses?\b|\bcoursework\b/i, 'Other'],
];

const MONTHS =
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/gi;

export function runAtsChecks(text: string, pages: number, doc: ResumeDoc, keywords: Keyword[]): AtsReport {
  const job = activeJob(doc);
  const byId = new Map(doc.entries.map((e) => [e.id, e]));
  const placed = job.page.flatMap((ps) => ps.items.map((it) => byId.get(it.entryId))).filter((e): e is Entry => !!e);
  const flat = text.replace(/\s+/g, ' ');
  const lower = flat.toLowerCase();
  const checks: Check[] = [];
  const add = (id: string, status: CheckStatus, label: string, detail: string) => checks.push({ id, status, label, detail });

  // 1. Is there real text at all?
  const bad = (text.match(/[�-]|\(cid:\d+\)/g) ?? []).length;
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  if (letters < 200) add('text', 'fail', 'Readable text', 'Almost no text could be read from the PDF. An ATS would see an empty resume.');
  else if (bad > 3) add('text', 'warn', 'Readable text', `${bad} characters came out garbled. Parts of the resume may be unreadable to an ATS.`);
  else add('text', 'pass', 'Readable text', `${letters.toLocaleString()} letters read cleanly. The PDF is text, not an image.`);

  // 2. Name and contact details.
  const firstLine = text.split('\n').find((l) => l.trim()) ?? '';
  const name = doc.header.name.trim();
  if (!name) add('name', 'fail', 'Name at the top', 'Your name is empty (Name & contact).');
  else if (firstLine.toLowerCase().includes(name.toLowerCase())) add('name', 'pass', 'Name at the top', `First line reads "${firstLine.trim()}".`);
  else add('name', 'warn', 'Name at the top', `The first line an ATS reads is "${firstLine.trim()}", not your name.`);

  const email = flat.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
  add('email', email ? 'pass' : 'fail', 'Email address', email ? `Found ${email[0]}.` : 'No email address found. Add one under Name & contact.');
  const phone = flat.match(/(\+?\d{1,2}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/);
  add('phone', phone ? 'pass' : 'warn', 'Phone number', phone ? `Found ${phone[0].trim()}.` : 'No phone number found.');
  const linkedin = /linkedin\.com\/in\/[\w-]+/i.test(flat);
  add('linkedin', linkedin ? 'pass' : 'warn', 'LinkedIn', linkedin ? 'LinkedIn profile link found.' : 'No linkedin.com/in/… link found. Recruiters often look for one.');

  // 3. Section headings an ATS will recognise.
  const onPage = job.page.map((ps) => doc.sections.find((s) => s.id === ps.sectionId)).filter((s) => !!s);
  const unknown = onPage.filter((s) => !STANDARD_HEADINGS.some(([re]) => re.test(s.title)));
  const missingInText = onPage.filter((s) => !lower.includes(s.title.toLowerCase()));
  if (!onPage.length) add('headings', 'fail', 'Section headings', 'No sections on the page.');
  else if (unknown.length)
    add(
      'headings',
      'warn',
      'Section headings',
      `Not a standard heading: ${unknown.map((s) => `"${s.title}"`).join(', ')}. ATS parsers look for names like Experience, Education, Skills, Projects.`,
    );
  else if (missingInText.length) add('headings', 'warn', 'Section headings', `Could not read: ${missingInText.map((s) => `"${s.title}"`).join(', ')}.`);
  else add('headings', 'pass', 'Section headings', `All standard: ${onPage.map((s) => s.title).join(', ')}.`);
  const hasExp = onPage.some((s) => s.kind === 'experience');
  const hasEdu = onPage.some((s) => s.kind === 'education');
  if (!hasExp || !hasEdu)
    add('core', 'warn', 'Experience and Education', `Missing ${[!hasExp && 'an Experience', !hasEdu && 'an Education'].filter(Boolean).join(' and ')} section. Most ATS forms expect both.`);

  // 4. Every placed entry readable, in the same order as on the page.
  const titles = placed.map((e) => e.title.trim()).filter(Boolean);
  const notFound = titles.filter((t) => !flat.includes(t));
  let lastPos = -1;
  let outOfOrder = 0;
  for (const t of titles) {
    const pos = flat.indexOf(t, Math.max(0, lastPos));
    if (pos < 0) {
      if (flat.includes(t)) outOfOrder++;
      continue;
    }
    lastPos = pos;
  }
  if (notFound.length) add('order', 'warn', 'Every entry readable', `Could not find: ${notFound.map((t) => `"${t}"`).join(', ')}.`);
  else if (outOfOrder) add('order', 'warn', 'Reading order', `${outOfOrder} entries read out of order. An ATS may attach bullets to the wrong job.`);
  else add('order', 'pass', 'Reading order', `All ${titles.length} entries read top to bottom, in page order.`);

  // 5. Dates on experience entries, and one date style throughout.
  const exp = placed.filter((e) => doc.sections.find((s) => s.id === e.sectionId)?.kind === 'experience');
  const noDate = exp.filter((e) => !/\b(19|20)\d{2}\b/.test(`${e.rightTop} ${e.rightBottom}`));
  if (noDate.length) add('dates', 'warn', 'Dates on every job', `No year found for: ${noDate.map((e) => `"${e.title}"`).join(', ')}.`);
  else if (exp.length) add('dates', 'pass', 'Dates on every job', `All ${exp.length} jobs have dates an ATS can read.`);
  const dateText = placed.map((e) => `${e.rightTop} ${e.rightBottom}`).join(' ');
  const monthWords = [...dateText.matchAll(MONTHS)].map((m) => m[0]);
  const longM = monthWords.filter((m) => m.length > 3 && !/^(june|july)$/i.test(m));
  const shortM = monthWords.filter((m) => m.length === 3 && !/^may$/i.test(m));
  if (longM.length && shortM.length)
    add(
      'datestyle',
      'warn',
      'One date style',
      `Mixes full and short month names (e.g. "${longM[0]}" and "${shortM[0]}"). Pick one, like "Dec 2023", throughout.`,
    );
  else if (monthWords.length) add('datestyle', 'pass', 'One date style', 'Month names are written the same way throughout.');

  // 6. Characters that parse badly.
  const ligatures = (text.match(/[ﬀ-ﬆ]/g) ?? []).length;
  const hyphenBreaks = [...text.matchAll(/([A-Za-z]{2,})-\n\s*([a-z]{2,})/g)].map((m) => `${m[1]}-${m[2]}`);
  if (ligatures) add('chars', 'warn', 'Plain characters', `${ligatures} joined letters (like "ﬁ") may be read as one unknown symbol.`);
  else if (hyphenBreaks.length)
    add('chars', 'warn', 'Plain characters', `Words split across lines: ${hyphenBreaks.slice(0, 4).join(', ')}. An ATS may read them as two words.`);
  else add('chars', 'pass', 'Plain characters', 'No joined letters or words split across lines.');

  // 7. Length.
  if (pages > 2) add('length', 'warn', 'Length', `${pages} pages. Most recruiters expect 1–2.`);
  else add('length', 'pass', 'Length', `${pages} page${pages === 1 ? '' : 's'}.`);

  // 8. Job keywords that actually made it into the PDF text.
  const found = matches(text, keywords).map((k) => k.term);
  const missing = keywords.map((k) => k.term).filter((t) => !found.includes(t));
  if (keywords.length) {
    const share = found.length / keywords.length;
    add(
      'keywords',
      share >= 0.6 ? 'pass' : share >= 0.4 ? 'warn' : 'fail',
      'Job keywords in the PDF',
      `${found.length} of ${keywords.length} (${Math.round(share * 100)}%) found in the text an ATS reads.${missing.length ? ` Missing: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}.` : ''}`,
    );
  }

  return { text, pages, checks, keywordsFound: found, keywordsMissing: missing };
}
