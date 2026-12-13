import { ChevronDown, FileDown, FileText, FileUp, Mail, PanelLeft, Redo2, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { Applications } from './Applications';
import { remember } from './history';
import { ActionMenu } from './ActionMenu';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Library } from './Library';
import { Canvas } from './Canvas';
import { JobPanel } from './JobPanel';
import { LetterEditor, LetterPreview } from './LetterTab';
import { Output, type View } from './Output';
import { CompilerSettingsButton } from './CompilerSettings';
import { loadSettings, saveSettings, useResolvedEngine, warmBrowserEngine, type CompilerSettings } from './compile';
import { extractKeywords, scoreEntry } from './keywords';
import { letterTex, resumeTex, type FontFlavor } from './latex';
import { DialogHost, ask, notify } from './dialog';
import { useDiskSync } from './persist';
import { DiskButton } from './DiskButton';
import { preferences, exportJson, importJson, slug, uid, useResumeDoc } from './store';
import { defaultLetter, sampleDoc } from './sample';
import { BASE_JOB_ID, DEFAULT_FONT, FONTS, activeJob, forJob, jobLabel, type FitMode, type ResumeFont, type Job, type ResumeDoc, type Variant } from './types';

type Tab = 'resume' | 'letter';

export type DragData =
  | { type: 'lib-entry'; entryId: string; variant: Variant }
  | { type: 'lib-section'; sectionId: string }
  | { type: 'page-section'; psId: string }
  | { type: 'page-item'; psId: string; itemId: string }
  | { type: 'canvas' }
  | { type: 'library' };

const PRIORITY: Record<string, number> = { 'page-item': 0, 'page-section': 1, canvas: 2, library: 3 };

/** Only let each kind of drag land on targets that make sense for it. */
const collision: CollisionDetection = (args) => {
  const active = args.active.data.current as DragData | undefined;
  if (!active) return [];
  const allow = (d: DragData | undefined): boolean => {
    if (!d) return false;
    switch (active.type) {
      case 'lib-entry':
        return d.type === 'page-item' || d.type === 'page-section' || d.type === 'canvas';
      case 'lib-section':
        return d.type === 'page-section' || d.type === 'canvas';
      case 'page-section':
        return d.type === 'page-section' || d.type === 'library';
      case 'page-item':
        return (d.type === 'page-item' && d.psId === active.psId) || d.type === 'library';
      default:
        return false;
    }
  };
  const containers = args.droppableContainers.filter((c) => allow(c.data.current as DragData));
  const within = pointerWithin({ ...args, droppableContainers: containers });

  // Dropping a page block back on the library removes it.
  const lib = within.find((c) => (c.data?.droppableContainer.data.current as DragData)?.type === 'library');
  if (lib) return [lib];

  if (active.type === 'page-section' || active.type === 'page-item') {
    return closestCenter({
      ...args,
      droppableContainers: containers.filter((c) => (c.data.current as DragData).type !== 'library'),
    });
  }
  return [...within].sort((a, b) => {
    const ta = (a.data?.droppableContainer.data.current as DragData).type;
    const tb = (b.data?.droppableContainer.data.current as DragData).type;
    return PRIORITY[ta] - PRIORITY[tb];
  });
};

export default function App() {
  const { doc: stored, cacheError, savedAt, setDoc, update, adopt, undo, redo, canUndo, canRedo } = useResumeDoc();
  const job = activeJob(stored);
  const doc = useMemo(() => forJob(stored, job), [stored, job]);
  const [draftCount, setDraftCount] = useState(0);
  const [documentKey, setDocumentKey] = useState(0);
  const loadDocument = useCallback((saved: Parameters<typeof adopt>[0]) => {
    adopt(saved);
    setDocumentKey(n => n + 1);
  }, [adopt]);
  const sync = useDiskSync({ doc: stored, savedAt }, loadDocument, cacheError, draftCount > 0);

  // Ctrl/Cmd+Z undoes the last change (typing bursts count as one), Ctrl/Cmd+Shift+Z or Ctrl+Y redoes.
  // Inside the Save-to-apply editors the browser's own text undo is used instead, since those edits aren't applied yet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const isUndo = k === 'z' && !e.shiftKey;
      const isRedo = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey);
      if (!isUndo && !isRedo) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-native-undo]')) return;
      e.preventDefault();
      if (isUndo) undo();
      else redo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);
  const [historyError, setHistoryError] = useState(false);
  const lastSnapshot = useRef(stored);
  useEffect(() => {
    if (!savedAt || stored === lastSnapshot.current) return;
    const timer = setTimeout(() => {
      void remember(stored, 'Automatic', true).then(() => {
        lastSnapshot.current = stored;
        setHistoryError(false);
      }, () => setHistoryError(true));
    }, 3000);
    return () => clearTimeout(timer);
  }, [stored, savedAt]);
  useEffect(() => {
    if (!draftCount && !cacheError && sync.status.kind !== 'blocked') return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draftCount, cacheError, sync.status.kind]);
  const [tab, setTab] = useState<Tab>(() => (location.hash === '#cover-letter' ? 'letter' : 'resume'));
  const [view, setView] = useState<View>('preview');
  const [active, setActive] = useState<DragData | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  // The left panel can be hidden to give the page more room; it comes back when an entry is opened.
  const [libHidden, setLibHidden] = useState(() => preferences.getItem('resume-editor:libHidden') === '1');
  useEffect(() => preferences.setItem('resume-editor:libHidden', libHidden ? '1' : '0'), [libHidden]);
  useEffect(() => {
    if (selectedEntryId) setLibHidden(false);
  }, [selectedEntryId]);
  const [libWidth, setLibWidth] = useLibWidth();
  const [resizing, setResizing] = useState(false);
  // Clicking anywhere outside the open entry editor closes it (unsaved edits stay, marked "unsaved").
  useEffect(() => {
    if (!selectedEntryId) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.('.entry-selected, .popover, .modal-back')) return;
      setSelectedEntryId(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [selectedEntryId]);
  const [settings, setSettings] = useState<CompilerSettings>(loadSettings);
  const fileInput = useRef<HTMLInputElement>(null);
  const { engine, serverVersion } = useResolvedEngine(settings);

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => {
    history.replaceState(null, '', tab === 'letter' ? '#cover-letter' : '#resume');
  }, [tab]);
  // Start fetching the in-browser engine right away so the first PDF is quick.
  useEffect(() => {
    if (engine === 'browser') void warmBrowserEngine().catch(() => {});
  }, [engine]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const entriesById = useMemo(() => new Map(doc.entries.map((e) => [e.id, e])), [doc.entries]);
  const sectionsById = useMemo(() => new Map(doc.sections.map((s) => [s.id, s])), [doc.sections]);
  const keywords = useMemo(() => extractKeywords(job.description, [job.company]), [job.description, job.company]);
  const scores = useMemo(
    () => (keywords.length ? new Map(doc.entries.map((e) => [e.id, scoreEntry(e, keywords)])) : null),
    [doc.entries, keywords],
  );

  const makeResumeTex = useCallback(
    (font: FontFlavor) =>
      resumeTex(doc, job, { font, face: doc.font, pages: job.fit === 'off' ? null : job.fit, scale: job.density, min: 0.72, max: 1.12 }),
    [doc, job],
  );
  const makeLetterTex = useCallback(
    (font: FontFlavor) => letterTex(doc, job, { font, face: doc.font, pages: 1, scale: 1, min: 0.85, max: 1 }),
    [doc, job],
  );
  const fontPicker = (
    <label className="toolbar-group font-picker" title="Typeface for the resume and cover letter">
      <span className="toolbar-label">Font</span>
      <select
        aria-label="Font"
        value={doc.font ?? DEFAULT_FONT}
        onChange={(ev) => update((d) => void (d.font = ev.target.value as ResumeFont))}
      >
        {FONTS.map((f) => (
          <option key={f.id} value={f.id} title={f.hint}>
            {f.label}
          </option>
        ))}
      </select>
    </label>
  );
  const baseName = slug([doc.header.name, job.id === BASE_JOB_ID ? '' : [job.company, job.role].filter(Boolean).join(' ')].filter(Boolean).join(' '));

  function onDragEnd(e: DragEndEvent) {
    setActive(null);
    setOverId(null);
    const a = e.active.data.current as DragData | undefined;
    const o = e.over?.data.current as DragData | undefined;
    if (!a || !o) return;

    update((d) => {
      const j = activeJob(d);
      switch (a.type) {
        case 'lib-entry':
          placeEntry(d, j, a.entryId, a.variant, o);
          break;
        case 'lib-section':
          placeSection(j, a.sectionId, o);
          break;
        case 'page-section': {
          const from = j.page.findIndex((p) => p.id === a.psId);
          if (o.type === 'library') j.page.splice(from, 1);
          else if (o.type === 'page-section') j.page = arrayMove(j.page, from, j.page.findIndex((p) => p.id === o.psId));
          break;
        }
        case 'page-item': {
          const ps = j.page.find((p) => p.id === a.psId);
          if (!ps) return;
          const from = ps.items.findIndex((i) => i.id === a.itemId);
          if (o.type === 'library') ps.items.splice(from, 1);
          else if (o.type === 'page-item' && o.psId === a.psId)
            ps.items = arrayMove(ps.items, from, ps.items.findIndex((i) => i.id === o.itemId));
          break;
        }
      }
    });
  }

  function newJob() {
    const id = uid('job');
    update((d) => {
      const from = activeJob(d);
      const copy: Job = {
        ...structuredClone(from),
        id,
        tracking: {},
        overrides: {},
        company: '',
        role: '',
        description: '',
        letter: structuredClone(d.jobs.find((x) => x.id === BASE_JOB_ID)?.letter ?? defaultLetter()),
      };
      d.jobs.push(copy);
      d.activeJobId = id;
    });
  }

  async function deleteJob() {
    if (job.id === BASE_JOB_ID) return;
    if (!(await ask(`Delete "${jobLabel(job)}" (its tailored resume and cover letter)?`))) return;
    update((d) => {
      d.jobs = d.jobs.filter((x) => x.id !== job.id);
      d.activeJobId = BASE_JOB_ID;
    });
  }

  function replaceDocument(next: ResumeDoc) {
    void remember(stored, 'Before replacement', true).catch(() => setHistoryError(true));
    setDocumentKey(n => n + 1);
    setSelectedEntryId(null);
    setDoc(next);
  }

  async function onImport(file: File | undefined) {
    if (!file) return;
    try {
      const next = await importJson(file);
      if (await ask('Replace all jobs, letters and unsaved drafts with this file?')) replaceDocument(next);
    } catch (err) {
      void notify(`Could not import: ${(err as Error).message}`);
    }
  }

  const fitOptions: { value: FitMode; label: string }[] = [
    { value: 1, label: '1 page' },
    { value: 2, label: '2 pages' },
    { value: 'off', label: 'Manual' },
  ];

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(e: DragStartEvent) => setActive(e.active.data.current as DragData)}
      onDragOver={(e: DragOverEvent) => setOverId(e.over ? String(e.over.id) : null)}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActive(null);
        setOverId(null);
      }}
    >
      <div className={`app ${libHidden ? 'lib-hidden' : ''} ${resizing ? 'resizing' : ''}`} style={{ '--lib-w': `${libWidth}px` } as CSSProperties}>
        <header className="toolbar no-print">
          <button
            className="panel-toggle"
            onClick={() => setLibHidden((h) => !h)}
            aria-pressed={!libHidden}
            title={libHidden ? 'Show the left panel' : 'Hide the left panel (more room for the page)'}
            aria-controls="editor-panel"
          >
            <PanelLeft />
            <span className="panel-label">{libHidden ? 'Editor' : 'Page'}</span>
            <span className="panel-description">{libHidden ? 'Show the left panel' : 'Hide the left panel'}</span>
          </button>
          <div className="brand">
            <svg width="29" height="30" viewBox="0 0 29 30" fill="none" aria-hidden="true">
              <path d="M1 5 18 1l6 22-17 5z" fill="#80ba9d" />
              <path d="M9 4h13l6 6v18H9z" fill="#e2fae5" />
              <path d="M22 4v6h6M13 14h11m-11 4h11m-11 4h7" stroke="#194335" strokeWidth="1.6" />
            </svg>
            <span>Resume Playground</span>
          </div>
          {draftCount > 0 && <span className="unsaved" title="Drafts are excluded from downloads until saved">{draftCount} unsaved</span>}
          <nav className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'resume'} className={`tab ${tab === 'resume' ? 'tab-on' : ''}`} onClick={() => setTab('resume')}>
              <FileText /> Resume
            </button>
            <button role="tab" aria-selected={tab === 'letter'} className={`tab ${tab === 'letter' ? 'tab-on' : ''}`} onClick={() => setTab('letter')}>
              <Mail /> Cover letter
            </button>
          </nav>
          <div className="toolbar-group history-actions">
            <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
              <Undo2 />
            </button>
            <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              <Redo2 />
            </button>
          </div>
          <div className="toolbar-group right">
            {historyError && <span className="unsaved">History unavailable</span>}
            <Applications doc={stored} resolved={doc} update={update} replace={replaceDocument}
              engine={engine} serverUrl={settings.serverUrl} name={baseName}
              resume={makeResumeTex} letter={makeLetterTex} drafts={draftCount} keywords={keywords} />
            <DiskButton sync={sync} />
            <CompilerSettingsButton settings={settings} onChange={setSettings} engine={engine} serverVersion={serverVersion} />
            <ActionMenu label="File" trigger={<>File <ChevronDown /></>}>
              <button onClick={() => exportJson(stored)} title="Save everything (all jobs) to a JSON file">
                <FileDown /> Export JSON
              </button>
              <button onClick={() => fileInput.current?.click()}><FileUp /> Import JSON</button>
              <button
                onClick={async () => {
                  if (await ask('Replace everything (all jobs and letters) with the sample resume?')) replaceDocument(sampleDoc());
                }}
              >
                <RotateCcw /> Reset to sample
              </button>
            </ActionMenu>
            <input
              ref={fileInput}
              type="file"
              accept="application/json"
              hidden
              onChange={(ev) => {
                void onImport(ev.target.files?.[0]);
                ev.target.value = '';
              }}
            />
          </div>
        </header>

        <div
          className={`splitter no-print ${resizing ? 'splitter-active' : ''}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the left panel"
          aria-valuenow={libWidth}
          aria-valuemin={LIB_MIN}
          aria-valuemax={libMax()}
          tabIndex={0}
          title="Drag to resize · double-click to reset"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setResizing(true);
          }}
          onPointerMove={(e) => {
            if (resizing) setLibWidth(e.clientX);
          }}
          onPointerUp={() => setResizing(false)}
          onPointerCancel={() => setResizing(false)}
          onDoubleClick={() => setLibWidth(LIB_DEFAULT)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setLibWidth(libWidth - 20);
            if (e.key === 'ArrowRight') setLibWidth(libWidth + 20);
          }}
        />

        <aside id="editor-panel" className="left no-print">
          <div className="toolbar-group job-picker">
            <select aria-label="Current resume" value={job.id} onChange={(e) => update((d) => void (d.activeJobId = e.target.value))}>
              {doc.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {jobLabel(j)}
                </option>
              ))}
            </select>
            <button onClick={newJob} title="Start a tailored copy of the current resume for a new application">
              + New job
            </button>
            {job.id !== BASE_JOB_ID && (
              <button className="danger" aria-label="Delete job" title="Delete job" onClick={deleteJob}>
                <Trash2 />
              </button>
            )}
          </div>
          <JobPanel key={job.id} doc={doc} update={update} keywords={keywords} showTailor={tab === 'resume'} />
          <div hidden={tab !== 'resume'}>
              <Library
                key={documentKey}
                onDraftCount={setDraftCount}
                doc={doc}
                update={update}
                selectedEntryId={selectedEntryId}
                onSelectEntry={setSelectedEntryId}
                dragging={active}
                scores={scores}
              />
          </div>
          {tab === 'letter' && <LetterEditor doc={doc} update={update} keywords={keywords} />}
        </aside>
        {tab === 'resume' ? (
          <>
            <Output
              key="resume"
              engine={engine}
              serverUrl={settings.serverUrl}
              makeTex={makeResumeTex}
              fileBase={`${baseName}_Resume`}
              ats={{ doc, keywords }}
              view={view}
              onView={setView}
              controls={
                <>
                {fontPicker}
                <div className="toolbar-group fit-options" role="group" aria-label="Fit to pages">
                  <span className="toolbar-label">Fit to</span>
                  {fitOptions.map((f) => (
                    <button
                      key={String(f.value)}
                      aria-pressed={job.fit === f.value}
                      className={`seg ${job.fit === f.value ? 'seg-on' : ''}`}
                      onClick={() => update((d) => void (activeJob(d).fit = f.value))}
                    >
                      {f.label}
                    </button>
                  ))}
                  {job.fit === 'off' && (
                    <label className="density">
                      Size
                      <input
                        type="range"
                        min={0.5}
                        max={2}
                        step={0.01}
                        value={job.density}
                        onChange={(ev) => update((d) => void (activeJob(d).density = Number(ev.target.value)), `density:${job.id}`)}
                      />
                      <span>{Math.round(job.density * 100)}%</span>
                    </label>
                  )}
                </div>
                </>
              }
              previewLabel="Edit"
              preview={
                <Canvas
                  doc={doc}
                  update={update}
                  entriesById={entriesById}
                  sectionsById={sectionsById}
                  overId={overId}
                  active={active}
                  selectedEntryId={selectedEntryId}
                  onSelectEntry={setSelectedEntryId}
                  onMeasure={() => {}}
                />
              }
            />
          </>
        ) : (
          <>
            <Output
              key="letter"
              engine={engine}
              serverUrl={settings.serverUrl}
              makeTex={makeLetterTex}
              fileBase={`${baseName}_Cover_Letter`}
              controls={fontPicker}
              view={view}
              onView={setView}
              previewLabel="Preview"
              preview={
                <div className="canvas-inner">
                  <LetterPreview doc={doc} />
                </div>
              }
            />
          </>
        )}
      </div>

      <DialogHost />
      <DragOverlay dropAnimation={null}>
        {active?.type === 'lib-entry' && (
          <div className="drag-ghost">
            {entriesById.get(active.entryId)?.title}
            <span className={`chip chip-${active.variant}`}>{active.variant}</span>
          </div>
        )}
        {active?.type === 'lib-section' && <div className="drag-ghost">{sectionsById.get(active.sectionId)?.title} section</div>}
      </DragOverlay>
    </DndContext>
  );
}

/** Put a library entry on the page inside the page section for its library section. */
function placeEntry(d: ResumeDoc, job: Job, entryId: string, variant: Variant, over: DragData) {
  const entry = d.entries.find((e) => e.id === entryId);
  if (!entry) return;

  // An entry appears on the page at most once: dragging it again moves it / switches version.
  for (const ps of job.page) ps.items = ps.items.filter((i) => i.entryId !== entryId);

  let ps = job.page.find((p) => p.sectionId === entry.sectionId);
  let index = ps ? ps.items.length : 0;

  if (over.type === 'page-item' && ps && over.psId === ps.id) {
    const i = ps.items.findIndex((it) => it.id === over.itemId);
    if (i >= 0) index = i;
  }

  if (!ps) {
    ps = { id: uid('ps'), sectionId: entry.sectionId, items: [] };
    let at = job.page.length;
    if (over.type === 'page-section' || over.type === 'page-item') {
      at = job.page.findIndex((p) => p.id === over.psId) + 1;
    }
    job.page.splice(at, 0, ps);
    index = 0;
  }
  ps.items.splice(index, 0, { id: uid('pi'), entryId, variant });
}

function placeSection(job: Job, sectionId: string, over: DragData) {
  const existing = job.page.findIndex((p) => p.sectionId === sectionId);
  const ps = existing >= 0 ? job.page.splice(existing, 1)[0] : { id: uid('ps'), sectionId, items: [] };
  let at = job.page.length;
  if (over.type === 'page-section') {
    at = job.page.findIndex((p) => p.id === over.psId);
    if (at < 0) at = job.page.length;
  }
  job.page.splice(at, 0, ps);
}

const LIB_DEFAULT = 400;
const LIB_MIN = 260;
const libMax = () => Math.max(LIB_MIN, Math.round(window.innerWidth * 0.7));

/** Width of the left panel, kept within bounds and remembered in this browser. */
function useLibWidth() {
  const KEY = 'resume-editor:libWidth';
  // Remember the user's choice, even when a narrow viewport temporarily limits it.
  const [preferred, setPreferred] = useState(() => Number(preferences.getItem(KEY)) || LIB_DEFAULT);
  const [limit, setLimit] = useState(libMax);
  const clamp = (width: number) => Math.round(Math.min(limit, Math.max(LIB_MIN, width)));
  useEffect(() => preferences.setItem(KEY, String(preferred)), [preferred]);
  useEffect(() => {
    const onResize = () => setLimit(libMax());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return [clamp(preferred), (width: number) => setPreferred(clamp(width))] as const;
}
