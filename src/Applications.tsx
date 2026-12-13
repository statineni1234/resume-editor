import { useEffect, useRef, useState } from 'react';
import { activeJob, BASE_JOB_ID, STAGES, jobLabel, type Job, type ResumeDoc } from './types';
import { download, exportJson, migrate, type Update } from './store';
import { ask } from './dialog';
import { fontFor, useLatexCompile, type CompileOutput } from './compile';
import { loadPdfJs } from './PdfView';
import { deleteVersion, listVersions, remember, type Snapshot } from './history';
import { letterDate } from './latex';
import { coverage, type Keyword } from './keywords';
import './applications.css';

interface Props {
  doc: ResumeDoc;
  resolved: ResumeDoc;
  update: Update;
  replace: (doc: ResumeDoc) => void;
  engine: CompileOutput['engine'] | null;
  serverUrl: string;
  name: string;
  resume: (font: ReturnType<typeof fontFor>) => string;
  letter: (font: ReturnType<typeof fontFor>) => string;
  drafts: number;
  keywords: Keyword[];
}

export function Applications(props: Props) {
  const [panel, setPanel] = useState<'Review' | 'Tracker' | 'History' | null>(null);
  const close = () => setPanel(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (panel) dialog.current?.focus();
  }, [panel]);
  return <>
    <button className="apps-open" onClick={() => setPanel('Review')}>Applications</button>
    {panel && <div className="modal-back app-back" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="app-dialog" role="dialog" aria-modal="true" aria-label="Applications"
        data-native-undo ref={dialog} tabIndex={-1} onKeyDown={e => {
          if (e.key === 'Escape') close();
          if (e.key === 'Tab') {
            const items = e.currentTarget.querySelectorAll<HTMLElement>('button:enabled,input,textarea,select,summary');
            const first = items[0], last = items[items.length - 1];
            if (e.shiftKey && (e.target === first || e.target === dialog.current)) { e.preventDefault(); last.focus(); }
            if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
          }
        }}>
        <header>
          {(['Review','Tracker','History'] as const).map(tab =>
            <button key={tab} aria-pressed={panel === tab} onClick={() => setPanel(tab)}>{tab}</button>)}
          <button className="close-apps" onClick={close}>Close</button>
        </header>
        <div className="app-body">
          {panel === 'Review' && <Review {...props} />}
          {panel === 'Tracker' && <Tracker {...props} close={close} />}
          {panel === 'History' && <History {...props} close={close} />}
        </div>
      </div>
    </div>}
  </>;
}

function Tracker({ doc, update, close }: Props & { close: () => void }) {
  const [filter, setFilter] = useState('');
  const jobs = doc.jobs.filter(j => j.id !== BASE_JOB_ID &&
    (jobLabel(j) + ' ' + (j.tracking?.status ?? 'Draft')).toLowerCase().includes(filter.toLowerCase()));
  function change(id: string, key: keyof NonNullable<Job['tracking']>, value: string) {
    update(d => {
      const j = d.jobs.find(j => j.id === id)!;
      j.tracking = { ...j.tracking, [key]: value };
    }, `tracker:${id}:${key}`);
  }
  return <>
    <h2>Job applications</h2>
    <input type="search" placeholder="Filter by employer, role or stage" value={filter} onChange={e => setFilter(e.target.value)} />
    {!jobs.length && <p>{filter ? 'No matching jobs.' : 'Choose + New job to start tracking an application.'}</p>}
    {jobs.map(j => <section key={j.id}>
      <div className="app-line">
        <strong>{jobLabel(j)}</strong>
        <select aria-label="Stage" value={j.tracking?.status ?? 'Draft'} onChange={e => change(j.id, 'status', e.target.value)}>
          {STAGES.map(stage => <option key={stage}>{stage}</option>)}
        </select>
        <button onClick={() => { update(d => { d.activeJobId = j.id; }); close(); }}>Open</button>
      </div>
      <details>
        <summary>{[j.tracking?.deadline && 'Due ' + j.tracking.deadline, j.tracking?.applied && 'Applied ' + j.tracking.applied,
          j.tracking?.interview && 'Interview ' + j.tracking.interview].filter(Boolean).join(' · ') || 'Dates, posting and notes'}</summary>
        <div className="app-dates">
          {([['deadline','Deadline'], ['applied','Date applied'], ['interview','Interview']] as const).map(([key, label]) =>
            <label key={key}>{label}<input type="date" value={j.tracking?.[key] ?? ''} onChange={e => change(j.id, key, e.target.value)} /></label>)}
        </div>
        <label>Posting URL<input type="url" value={j.tracking?.url ?? ''} onChange={e => change(j.id, 'url', e.target.value)} /></label>
        <label>Notes and next steps<textarea rows={3} value={j.tracking?.notes ?? ''} onChange={e => change(j.id, 'notes', e.target.value)} /></label>
      </details>
    </section>)}
  </>;
}

function History({ doc, replace, close }: Props & { close: () => void }) {
  const [list, setList] = useState<Snapshot[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  async function reload(action?: Promise<unknown>) {
    try {
      await action;
      setList(await listVersions());
    } catch { setError('Could not access version history. Check browser storage and export a copy.'); }
  }
  useEffect(() => { void reload(); }, []);
  return <>
    <h2>Version history</h2>
    <p>This browser keeps the last 30 automatic versions plus named versions and PDF packages. Each version includes all jobs. Export important copies before clearing browser data.</p>
    <form className="app-line" onSubmit={e => {
      e.preventDefault();
      void reload(remember(doc, name.trim() || 'Saved version'));
      setName('');
    }}>
      <input placeholder="Version name" value={name} onChange={e => setName(e.target.value)} />
      <button className="primary">Save version</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {list.map(v => <section key={v.id}>
      <div className="app-line">
        <strong>{v.name} · {v.job}</strong>
        <small>{new Date(v.time).toLocaleString()}</small>
      </div>
      <details>
        <summary>{v.doc.jobs.length} resume(s) · {v.doc.header.name}</summary>
        {v.doc.jobs.map(j => <p key={j.id}>{jobLabel(j)} · {j.page.flatMap(s => s.items).length} entries · {j.tracking?.status ?? 'Draft'}</p>)}
      </details>
      <div className="app-line">
        {v.archive && <button className="primary" onClick={() => void download(v.filename!, v.archive!, 'application/zip')}>Download original ZIP</button>}
        <button onClick={() => exportJson(v.doc)}>Export JSON</button>
        <button onClick={async () => {
          if (!await ask('Restore all jobs from this version? Unsaved drafts will be discarded.')) return;
          try { replace(migrate(v.doc)); close(); } catch { setError('This version is incomplete. Export it for recovery.'); }
        }}>Restore</button>
        <button className="danger" onClick={async () => {
          if (await ask('Permanently delete this saved version?')) await reload(deleteVersion(v.id));
        }}>Delete</button>
      </div>
    </section>)}
  </>;
}

function TextPreview({ pdf }: { pdf: Blob }) {
  const [text, setText] = useState('Reading PDF…');
  useEffect(() => {
    let live = true;
    void (async () => {
      const lib = await loadPdfJs();
      const task = lib.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) });
      try {
        const file = await task.promise;
        const pages = [];
        for (let i = 1; i <= file.numPages; i++) {
          const content = await (await file.getPage(i)).getTextContent();
          pages.push(content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join(''));
        }
        if (live) setText(pages.join('\n\n') || 'No extractable text.');
      } finally { await task.destroy(); }
    })().catch(() => { if (live) setText('Could not extract text. Check the PDF manually.'); });
    return () => { live = false; };
  }, [pdf]);
  return <pre>{text}</pre>;
}

function Review({ doc, resolved, engine, serverUrl, name, resume, letter, drafts, keywords, update }: Props) {
  const job = activeJob(doc);
  const a = useLatexCompile(engine, serverUrl, engine && resume(fontFor(engine)));
  const b = useLatexCompile(engine, serverUrl, engine && letter(fontFor(engine)));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const covered = coverage(resolved, job, keywords);
  const missing = keywords.filter(k => !covered.has(k.term));
  const issues = [
    !job.company.trim() && 'Set the company to replace “your company” in the letter.',
    !job.role.trim() && 'Set the role to replace “open” in the letter.',
    /\{\{[^}]+\}\}/.test(Object.values(job.letter).join(' ').replace(/\{\{\s*(company|name|role)\s*\}\}/gi, '')) && 'The letter contains unknown placeholders.',
    drafts > 0 && 'Unsaved drafts are excluded. Save them in the editor before exporting.',
  ].filter(Boolean);
  async function pack(applied: boolean) {
    if (a.state.state !== 'done' || b.state.state !== 'done') return;
    setBusy(true);
    setMessage('');
    try {
      const { zipSync } = await import('fflate');
      const bytes = zipSync({
        [name + '_Resume.pdf']: new Uint8Array(await a.state.result.pdf.arrayBuffer()),
        [name + '_Cover_Letter.pdf']: new Uint8Array(await b.state.result.pdf.arrayBuffer()),
      }, { level: 0 });
      const archive = new Blob([new Uint8Array(bytes)], { type: 'application/zip' });
      const filename = name + '_Application.zip';
      await download(filename, archive, archive.type);
      const snapshot = structuredClone(doc);
      const copy = activeJob(snapshot);
      copy.letter.date = letterDate(copy.letter.date);
      if (applied) {
        const now = new Date();
        const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        copy.tracking = { ...copy.tracking, status: 'Applied', applied: date };
        update(d => {
          const target = d.jobs.find(j => j.id === copy.id);
          if (target) target.tracking = { ...target.tracking, status: 'Applied', applied: date };
        });
      }
      await remember(snapshot, applied ? 'Applied' : 'PDF package', false, archive, filename);
      setMessage('Both PDFs are in the ZIP. An exact copy is available in History.');
    } catch { setMessage('Could not complete export and archiving. Check downloads and browser storage.'); }
    finally { setBusy(false); }
  }
  return <>
    <h2>{jobLabel(job)}</h2>
    <p>Check both documents before sending. Only the PDFs go into the ZIP.</p>
    {issues.map(issue => <p className="check-warning" key={String(issue)}>{issue}</p>)}
    {!!keywords.length && <p>Resume keywords · {keywords.length - missing.length} of {keywords.length}
      {missing.length > 0 && ' · Missing ' + missing.map(k => k.term).join(', ')}</p>}
    {([['Resume', a, job.fit], ['Cover letter', b, 1]] as const).map(([title, { state: st, retry }, pages]) =>
      <section key={title}>
        <strong>{title}</strong>
        {st.state === 'done' ? <>
          <span> · {st.result.pages} {st.result.pages === 1 ? 'page' : 'pages'}</span>
          {(st.result.overflow || (pages !== 'off' && st.result.pages > pages)) &&
            <p className="check-warning">Exceeds the page target. Shorten the text or adjust the layout.</p>}
          <details><summary>Read extracted PDF text</summary><TextPreview pdf={st.result.pdf} /></details>
        </> : st.state === 'error' ? <p role="alert">{st.message} <button onClick={retry}>Retry</button></p> : ' · Preparing PDF…'}
      </section>)}
    <div className="app-line">
      <button className="primary" disabled={busy || a.state.state !== 'done' || b.state.state !== 'done'}
        onClick={() => void pack(false)}>Download both PDFs</button>
      {job.id !== BASE_JOB_ID && <button disabled={busy || a.state.state !== 'done' || b.state.state !== 'done'}
        onClick={() => void pack(true)}>Download & mark applied</button>}
    </div>
    <p role="status">{message}</p>
  </>;
}
