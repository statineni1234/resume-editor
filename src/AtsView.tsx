import { Fragment, useEffect, useMemo, useState } from 'react';
import { extractPdfText, runAtsChecks, type CheckStatus } from './ats';
import type { Keyword } from './keywords';
import type { ResumeDoc } from './types';

const ICON: Record<CheckStatus, string> = { pass: '✓', warn: '!', fail: '✕' };
const WORD: Record<CheckStatus, string> = { pass: 'Pass', warn: 'Check', fail: 'Fix' };

/** Reads the compiled PDF as plain text (as an ATS would) and lists what passes and what to fix. */
export function AtsView({ pdf, doc, keywords }: { pdf: Blob; doc: ResumeDoc; keywords: Keyword[] }) {
  const [read, setRead] = useState<{ text: string; pages: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    extractPdfText(pdf).then(
      (r) => live && (setRead(r), setError(null)),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [pdf]);

  const report = useMemo(() => (read ? runAtsChecks(read.text, read.pages, doc, keywords) : null), [read, doc, keywords]);

  if (error) return <div className="tex-error">Could not read the PDF: {error}</div>;
  if (!report) return <div className="empty">Reading the PDF…</div>;

  const counts = { pass: 0, warn: 0, fail: 0 } as Record<CheckStatus, number>;
  for (const c of report.checks) counts[c.status]++;
  const total = report.checks.length;

  return (
    <div className="ats">
      <section className="ats-card">
        <div className="ats-head">
          <h2>ATS check</h2>
          <span className="ats-score">
            <b>{counts.pass}</b> of {total} passed
            {counts.warn > 0 && <> · <b className="ats-warn-t">{counts.warn}</b> to check</>}
            {counts.fail > 0 && <> · <b className="ats-fail-t">{counts.fail}</b> to fix</>}
          </span>
        </div>
        <div className="ats-bar" role="img" aria-label={`${counts.pass} passed, ${counts.warn} to check, ${counts.fail} to fix`}>
          {(['pass', 'warn', 'fail'] as const).map((s) =>
            counts[s] ? <span key={s} className={`ats-seg ats-${s}`} style={{ flexGrow: counts[s] }} /> : null,
          )}
        </div>
        <table className="ats-table">
          <thead>
            <tr>
              <th>Result</th>
              <th>Check</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {[...report.checks]
              .sort((a, b) => order(a.status) - order(b.status))
              .map((c) => (
                <tr key={c.id}>
                  <td>
                    <span className={`ats-pill ats-${c.status}`}>
                      <span aria-hidden>{ICON[c.status]}</span> {WORD[c.status]}
                    </span>
                  </td>
                  <td className="ats-label">{c.label}</td>
                  <td>{c.detail}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      {keywords.length > 0 && (
        <section className="ats-card">
          <h3>
            Job keywords in the PDF text · {report.keywordsFound.length} of {keywords.length}
          </h3>
          <div className="kw-list">
            {report.keywordsFound.map((k) => (
              <span key={k} className="kw kw-yes">
                ✓ {k}
              </span>
            ))}
            {report.keywordsMissing.map((k) => (
              <span key={k} className="kw kw-no">
                {k}
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="ats-card">
        <h3>What an ATS reads</h3>
        <p className="hint">
          The PDF's text, top to bottom, the way applicant tracking systems pull it out before parsing.
          {keywords.length > 0 && ' Job keywords are highlighted.'}
        </p>
        <pre className="ats-text">
          <Highlighted text={report.text} terms={report.keywordsFound} />
        </pre>
      </section>
    </div>
  );
}

const order = (s: CheckStatus) => (s === 'fail' ? 0 : s === 'warn' ? 1 : 2);

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  // Keywords are lower-case words or phrases; match them as whole words, any case, across spaces or line breaks.
  const esc = [...terms].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'));
  const re = new RegExp(`(?<![\\w])(${esc.join('|')})(?![\\w])`, 'gi');
  const parts = text.split(re);
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}
