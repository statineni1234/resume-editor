import { BriefcaseBusiness } from 'lucide-react';
import { useMemo, useState } from 'react';
import { setVariant } from './placement';
import { coverage, entryText, matches, type Keyword } from './keywords';
import type { Update } from './store';
import { autoTailor } from './tailor';
import { BASE_JOB_ID, activeJob, type ResumeDoc } from './types';

interface Props {
  doc: ResumeDoc;
  update: Update;
  keywords: Keyword[];
  showTailor: boolean;
}

/** The target job: who it's for, its description, and how well the current page covers it. */
export function JobPanel({ doc, update, keywords, showTailor }: Props) {
  const job = activeJob(doc);
  const [term, setTerm] = useState('');
  const [preview, setPreview] = useState(false);
  const selected = keywords.find(k => k.term === term);
  const suggestions = selected ? doc.entries.flatMap(e =>
    (['short', 'long'] as const).filter(v => matches(entryText(e, v), [selected]).length).map(variant => {
      const bullets = variant === 'short' ? e.shortBullets : e.longBullets;
      return { e, variant, bullet: bullets.find(b => matches(b, [selected]).length) };
    })) : [];
  const proposal = useMemo(() => preview ? autoTailor(doc, job, keywords) : [], [doc, job, keywords, preview]);
  const proposed = coverage(doc, { ...job, page: proposal }, keywords);
  const current = job.page.flatMap(p => p.items);
  const future = proposal.flatMap(p => p.items);
  const changes = preview ? doc.entries.flatMap(e => {
    const before = current.find(i => i.entryId === e.id);
    const after = future.find(i => i.entryId === e.id);
    if (before?.variant === after?.variant) return [];
    return [`${e.title} · ${before?.variant ?? 'add'} → ${after?.variant ?? 'remove'}`];
  }) : [];
  const isBase = job.id === BASE_JOB_ID;
  const covered = useMemo(() => coverage(doc, job, keywords), [doc, job, keywords]);
  const set = (k: 'company' | 'role' | 'description', v: string) =>
    update((d) => {
      activeJob(d)[k] = v;
    }, `job:${job.id}:${k}`);

  return (
    <details className="card job-panel" open={!isBase || undefined}>
      <summary><BriefcaseBusiness /> Target job {isBase && <small>Optional</small>}</summary>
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
              <button key={k.term} aria-pressed={term === k.term} onClick={() => setTerm(term === k.term ? '' : k.term)} className={`kw ${covered.has(k.term) ? 'kw-yes' : 'kw-no'}`} title={covered.has(k.term) ? 'On your page' : 'Not on your page yet'}>
                {covered.has(k.term) ? '✓ ' : ''}
                {k.term}
              </button>
            ))}
          </div>
          {selected && <div className="suggestions">
            <b>Library matches for “{selected.term}”</b>
            {!suggestions.length && <p className="hint">No matching wording in your library yet.</p>}
            {suggestions.map(({ e, variant, bullet }) => {
              const item = current.find(i => i.entryId === e.id);
              return <div className="suggestion" key={e.id + variant}>
                <div><strong>{e.title}</strong>{bullet && <div>{bullet}</div>}</div>
                <button disabled={item?.variant === variant} onClick={() => update(d => setVariant(d, e.id, variant))}>
                  {item?.variant === variant ? 'On page' : item ? 'Use' : 'Add'} {variant}
                </button>
              </div>;
            })}
          </div>}
          {showTailor && !preview && <button className="primary" onClick={() => setPreview(true)}>Preview auto-tailor</button>}
          {showTailor && preview && <div className="suggestions">
            <b>Keyword coverage · {covered.size} → {proposed.size} of {keywords.length}</b>
            {keywords.filter(k => covered.has(k.term) !== proposed.has(k.term)).map(k =>
              <div key={k.term}>{proposed.has(k.term) ? '+' : '−'} {k.term}</div>)}
            <p>Proposed order · pinned entries keep their wording.</p>
            <ol>{future.map(i => <li key={i.id}>{doc.entries.find(e => e.id === i.entryId)?.title} · {i.variant}</li>)}</ol>
            {changes.map((change, i) => <p key={i}>{change}</p>)}
            <div className="row">
              <button className="primary" onClick={() => {
                update(d => { activeJob(d).page = proposal; });
                setPreview(false);
              }}>Apply changes</button>
              <button onClick={() => setPreview(false)}>Cancel</button>
            </div>
          </div>}
        </>
      )}
    </details>
  );
}
