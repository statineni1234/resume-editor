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
import { exportJson, importJson, slug, uid, useResumeDoc } from './store';
import { defaultLetter, sampleDoc } from './sample';
import { BASE_JOB_ID, activeJob, jobLabel, type FitMode, type Job, type ResumeDoc, type Variant } from './types';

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
  const { doc, savedAt, setDoc, update, adopt, undo, redo, canUndo, canRedo } = useResumeDoc();
  const job = activeJob(doc);
  const sync = useDiskSync({ doc, savedAt }, adopt);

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
  const [tab, setTab] = useState<Tab>(() => (location.hash === '#cover-letter' ? 'letter' : 'resume'));
  const [view, setView] = useState<View>('preview');
  const [active, setActive] = useState<DragData | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  // The left panel can be hidden to give the page more room; it comes back when an entry is opened.
  const [libHidden, setLibHidden] = useState(() => localStorage.getItem('resume-editor:libHidden') === '1');
  useEffect(() => localStorage.setItem('resume-editor:libHidden', libHidden ? '1' : '0'), [libHidden]);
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
      resumeTex(doc, job, { font, pages: job.fit === 'off' ? null : job.fit, scale: job.density, min: 0.72, max: 1.12 }),
    [doc, job],
  );
  const makeLetterTex = useCallback(
    (font: FontFlavor) => letterTex(doc, job, { font, pages: 1, scale: 1, min: 0.85, max: 1 }),
    [doc, job],
  );
  const baseName = slug([doc.header.name, job.id === BASE_JOB_ID ? '' : job.company].filter(Boolean).join(' '));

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

  async function onImport(file: File | undefined) {
    if (!file) return;
    try {
      setDoc(await importJson(file));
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
            aria-label={libHidden ? 'Show the left panel' : 'Hide the left panel'}
          >
            {libHidden ? '»' : '«'}
          </button>
          <div className="brand">Resume Playground</div>
          <nav className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'resume'} className={`tab ${tab === 'resume' ? 'tab-on' : ''}`} onClick={() => setTab('resume')}>
              Resume
            </button>
            <button role="tab" aria-selected={tab === 'letter'} className={`tab ${tab === 'letter' ? 'tab-on' : ''}`} onClick={() => setTab('letter')}>
              Cover letter
            </button>
          </nav>
          <div className="toolbar-group job-picker">
            <span className="toolbar-label">For</span>
            <select value={job.id} onChange={(e) => update((d) => void (d.activeJobId = e.target.value))}>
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
              <button className="danger" onClick={deleteJob}>
                Delete
              </button>
            )}
          </div>
          {tab === 'resume' && (
            <div className="toolbar-group" role="group" aria-label="Fit to pages">
              <span className="toolbar-label">Fit to</span>
              {fitOptions.map((f) => (
                <button
                  key={String(f.value)}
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
                    onChange={(ev) => update((d) => void (activeJob(d).density = Number(ev.target.value)))}
                  />
                  <span>{Math.round(job.density * 100)}%</span>
                </label>
              )}
            </div>
          )}
          <div className="toolbar-group">
            <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
              ↶
            </button>
            <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              ↷
            </button>
          </div>
          <div className="toolbar-group right">
            <DiskButton sync={sync} />
            <CompilerSettingsButton settings={settings} onChange={setSettings} engine={engine} serverVersion={serverVersion} />
            <button onClick={() => exportJson(doc)} title="Save everything (all jobs) to a JSON file">
              Export
            </button>
            <button onClick={() => fileInput.current?.click()}>Import</button>
            <button
              onClick={async () => {
                if (await ask('Replace everything (all jobs and letters) with the sample resume?')) setDoc(sampleDoc());
              }}
            >
              Reset
            </button>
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

        {tab === 'resume' ? (
          <>
            <aside className="left no-print">
              <JobPanel doc={doc} update={update} keywords={keywords} showTailor />
              <Library
                doc={doc}
                update={update}
                selectedEntryId={selectedEntryId}
                onSelectEntry={setSelectedEntryId}
                dragging={active}
                scores={scores}
              />
            </aside>
            <Output
              key="resume"
              engine={engine}
              serverUrl={settings.serverUrl}
              makeTex={makeResumeTex}
              fileBase={`${baseName}_Resume`}
              ats={{ doc, keywords }}
              view={view}
              onView={setView}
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
            <aside className="left no-print">
              <JobPanel doc={doc} update={update} keywords={keywords} showTailor={false} />
              <LetterEditor doc={doc} update={update} keywords={keywords} />
            </aside>
            <Output
              key="letter"
              engine={engine}
              serverUrl={settings.serverUrl}
              makeTex={makeLetterTex}
              fileBase={`${baseName}_Cover_Letter`}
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
  const clamp = (w: number) => Math.round(Math.min(libMax(), Math.max(LIB_MIN, w)));
  const [w, setW] = useState(() => clamp(Number(localStorage.getItem(KEY)) || LIB_DEFAULT));
  useEffect(() => localStorage.setItem(KEY, String(w)), [w]);
  // Stay within bounds when the window gets smaller.
  useEffect(() => {
    const onResize = () => setW((x) => clamp(x));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [w, (x: number) => setW(clamp(x))] as const;
}
