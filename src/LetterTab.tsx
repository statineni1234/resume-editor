import { useMemo } from 'react';
import { topBullets, type Keyword } from './keywords';
import { fillPlaceholders, letterDate, letterParagraphs } from './latex';
import type { Update } from './store';
import { activeJob, type Letter, type ResumeDoc } from './types';

export function LetterEditor({ doc, update, keywords }: { doc: ResumeDoc; update: Update; keywords: Keyword[] }) {
  const job = activeJob(doc);
  const L = job.letter;
  const set = (patch: Partial<Letter>) =>
    update((d) => {
      Object.assign(activeJob(d).letter, patch);
    }, `letter:${job.id}:${Object.keys(patch)[0]}`);
  const suggestions = useMemo(() => topBullets(doc, keywords, 5), [doc, keywords]);

  return (
    <div className="card letter-editor">
      <div className="card-title">Cover letter</div>
      <p className="hint">
        <code>{'{{company}}'}</code>, <code>{'{{role}}'}</code> and <code>{'{{name}}'}</code> are filled in from the target job.
      </p>
      <div className="grid2">
        <label className="field">
          <span>Date (blank = today)</span>
          <input value={L.date} onChange={(e) => set({ date: e.target.value })} placeholder={letterDate('')} />
        </label>
        <label className="field">
          <span>Greeting</span>
          <input value={L.greeting} onChange={(e) => set({ greeting: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>Recipient (one line each)</span>
        <textarea rows={3} value={L.recipient} onChange={(e) => set({ recipient: e.target.value })} />
      </label>
      <label className="field">
        <span>Body — blank line between paragraphs</span>
        <textarea rows={14} value={L.body} onChange={(e) => set({ body: e.target.value })} />
      </label>
      <label className="field">
        <span>Closing</span>
        <input value={L.closing} onChange={(e) => set({ closing: e.target.value })} />
      </label>

      {suggestions.length > 0 && (
        <div className="suggestions">
          <div className="card-title">Your bullets that match this job</div>
          {suggestions.map((s, i) => (
            <div key={i} className="suggestion">
              <div>
                <div className="sugg-text">{s.bullet}</div>
                <div className="sugg-meta">
                  {s.entry.title} · matches {s.hits.slice(0, 4).join(', ')}
                </div>
              </div>
              <button
                title="Add as a new paragraph before the closing paragraph"
                onClick={() => {
                  const paras = L.body.split(/\n\s*\n/);
                  paras.splice(Math.max(1, paras.length - 1), 0, s.bullet.replace(/\.?$/, '.'));
                  set({ body: paras.join('\n\n') });
                }}
              >
                + Add
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Instant HTML preview of the letter (the PDF view shows the real LaTeX output). */
export function LetterPreview({ doc }: { doc: ResumeDoc }) {
  const job = activeJob(doc);
  const L = job.letter;
  const fill = (s: string) => fillPlaceholders(s, doc, job);
  return (
    <div className="sheet letter-sheet" style={{ width: '8.5in', minHeight: '11in', padding: '1in' }}>
      <div className="resume letter" data-font={doc.font ?? 'charter'} style={{ ['--s' as string]: 1.05 }}>
        <header className="r-header">
          <h1>{doc.header.name}</h1>
          <div className="r-contacts">
            {doc.header.contacts
              .filter((c) => c.trim())
              .map((c, i) => (
                <span key={i}>{c}</span>
              ))}
          </div>
        </header>
        <hr />
        <p className="l-date">{letterDate(L.date)}</p>
        <p className="l-recipient">
          {fill(L.recipient)
            .split('\n')
            .filter((l) => l.trim())
            .map((l, i) => (
              <span key={i}>
                {l}
                <br />
              </span>
            ))}
        </p>
        <p>{fill(L.greeting)}</p>
        {letterParagraphs(doc, job).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        <p className="l-closing">{fill(L.closing)}</p>
        <p className="l-sign">{doc.header.name}</p>
      </div>
    </div>
  );
}
