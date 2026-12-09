import { useMemo } from 'react';
import { coverage, type Keyword } from './keywords';
import type { Mutator } from './store';
import { autoTailor } from './tailor';
import { BASE_JOB_ID, activeJob, type ResumeDoc } from './types';

interface Props {
  doc: ResumeDoc;
  update: (fn: Mutator) => void;
  keywords: Keyword[];
  showTailor: boolean;
}

/** The target job: who it's for, its description, and how well the current page covers it. */
export function JobPanel({ doc, update, keywords, showTailor }: Props) {
  const job = activeJob(doc);
  const isBase = job.id === BASE_JOB_ID;
  const covered = useMemo(() => coverage(doc, job, keywords), [doc, job, keywords]);
  const set = (k: 'company' | 'role' | 'description', v: string) =>
    update((d) => {
      activeJob(d)[k] = v;
    });

  return (
    <details className="card job-panel" open={!isBase || undefined}>
      <summary>{isBase ? 'Target job (optional for the base resume)' : 'Target job'}</summary>
      <div className="grid2">
        <label className="field">
          <span>Company</span>
          <input value={job.company} onChange={(e) => set('company', e.target.value)} placeholder="Acme Corp" />
        </label>
        <label className="field">
          <span>Role</span>
          <input value={job.role} onChange={(e) => set('role', e.target.value)} placeholder="Senior Data Analyst" />
        </label>
      </div>
      <label className="field">
        <span>Job description — paste the posting</span>
        <textarea rows={5} value={job.description} onChange={(e) => set('description', e.target.value)} />
      </label>

      {keywords.length > 0 && (
        <>
          <div className="kw-head">
            <span>
              Keywords on your page: <b>{covered.size}</b> of {keywords.length}
            </span>
            <span className="kw-bar" style={{ ['--p' as string]: covered.size / keywords.length }}>
              <span />
            </span>
          </div>
          <div className="kw-list">
            {keywords.map((k) => (
              <span key={k.term} className={`kw ${covered.has(k.term) ? 'kw-yes' : 'kw-no'}`} title={covered.has(k.term) ? 'On your page' : 'Not on your page yet'}>
                {covered.has(k.term) ? '✓ ' : ''}
                {k.term}
              </span>
            ))}
          </div>
          {showTailor && (
            <div className="row">
              <button
                className="primary"
                title="Pick the best-matching projects and long/short versions for this job"
                onClick={() =>
                  update((d) => {
                    const j = activeJob(d);
                    j.page = autoTailor(d, j, keywords);
                  })
                }
              >
                Auto-tailor this resume
              </button>
              <span className="hint-inline">Then fine-tune by dragging.</span>
            </div>
          )}
        </>
      )}
    </details>
  );
}
