import { useMemo, useRef, useState } from 'react';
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
import { exportJson, importJson, uid, useResumeDoc } from './store';
import { sampleDoc } from './sample';
import type { FitMode, ResumeDoc, Variant } from './types';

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
  const { doc, setDoc, update } = useResumeDoc();
  const [active, setActive] = useState<DragData | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [pages, setPages] = useState(1);
  const [overflow, setOverflow] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const entriesById = useMemo(() => new Map(doc.entries.map((e) => [e.id, e])), [doc.entries]);
  const sectionsById = useMemo(() => new Map(doc.sections.map((s) => [s.id, s])), [doc.sections]);

  function onDragStart(e: DragStartEvent) {
    setActive(e.active.data.current as DragData);
  }

  function onDragOver(e: DragOverEvent) {
    setOverId(e.over ? String(e.over.id) : null);
  }

  function onDragEnd(e: DragEndEvent) {
    setActive(null);
    setOverId(null);
    const a = e.active.data.current as DragData | undefined;
    const o = e.over?.data.current as DragData | undefined;
    if (!a || !o) return;

    update((d) => {
      switch (a.type) {
        case 'lib-entry':
          placeEntry(d, a.entryId, a.variant, o);
          break;
        case 'lib-section':
          placeSection(d, a.sectionId, o);
          break;
        case 'page-section': {
          const from = d.page.findIndex((p) => p.id === a.psId);
          if (o.type === 'library') {
            d.page.splice(from, 1);
          } else if (o.type === 'page-section') {
            const to = d.page.findIndex((p) => p.id === o.psId);
            d.page = arrayMove(d.page, from, to);
          }
          break;
        }
        case 'page-item': {
          const ps = d.page.find((p) => p.id === a.psId);
          if (!ps) return;
          const from = ps.items.findIndex((i) => i.id === a.itemId);
          if (o.type === 'library') {
            ps.items.splice(from, 1);
          } else if (o.type === 'page-item' && o.psId === a.psId) {
            const to = ps.items.findIndex((i) => i.id === o.itemId);
            ps.items = arrayMove(ps.items, from, to);
          }
          break;
        }
      }
    });
  }

  function setFit(fit: FitMode) {
    update((d) => {
      d.fit = fit;
    });
  }

  async function onImport(file: File | undefined) {
    if (!file) return;
    try {
      setDoc(await importJson(file));
    } catch (err) {
      alert(`Could not import: ${(err as Error).message}`);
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
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActive(null);
        setOverId(null);
      }}
    >
      <div className="app">
        <header className="toolbar no-print">
          <div className="brand">Resume Playground</div>
          <div className="toolbar-group" role="group" aria-label="Fit to pages">
            <span className="toolbar-label">Fit to</span>
            {fitOptions.map((f) => (
              <button
                key={String(f.value)}
                className={`seg ${doc.fit === f.value ? 'seg-on' : ''}`}
                onClick={() => setFit(f.value)}
              >
                {f.label}
              </button>
            ))}
            {doc.fit === 'off' && (
              <label className="density">
                Size
                <input
                  type="range"
                  min={0.7}
                  max={1.2}
                  step={0.01}
                  value={doc.density}
                  onChange={(ev) => update((d) => void (d.density = Number(ev.target.value)))}
                />
                <span>{Math.round(doc.density * 100)}%</span>
              </label>
            )}
          </div>
          <div className={`page-count ${overflow ? 'warn' : ''}`}>
            {pages} page{pages === 1 ? '' : 's'}
            {overflow && ' — too much content to fit; switch some entries to Short'}
          </div>
          <div className="toolbar-group right">
            <button onClick={() => window.print()} className="primary">
              Print / Save PDF
            </button>
            <button onClick={() => exportJson(doc)}>Export</button>
            <button onClick={() => fileInput.current?.click()}>Import</button>
            <button
              onClick={() => {
                if (confirm('Replace everything with the sample resume?')) setDoc(sampleDoc());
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

        <Library
          doc={doc}
          update={update}
          selectedEntryId={selectedEntryId}
          onSelectEntry={setSelectedEntryId}
          dragging={active}
        />

        <Canvas
          doc={doc}
          update={update}
          entriesById={entriesById}
          sectionsById={sectionsById}
          overId={overId}
          active={active}
          selectedEntryId={selectedEntryId}
          onSelectEntry={setSelectedEntryId}
          onMeasure={(p, over) => {
            setPages(p);
            setOverflow(over);
          }}
        />
      </div>

      <DragOverlay dropAnimation={null}>
        {active?.type === 'lib-entry' && (
          <div className="drag-ghost">
            {entriesById.get(active.entryId)?.title}
            <span className={`chip chip-${active.variant}`}>{active.variant}</span>
          </div>
        )}
        {active?.type === 'lib-section' && (
          <div className="drag-ghost">{sectionsById.get(active.sectionId)?.title} section</div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

/** Put a library entry on the page inside the page section for its library section. */
function placeEntry(d: ResumeDoc, entryId: string, variant: Variant, over: DragData) {
  const entry = d.entries.find((e) => e.id === entryId);
  if (!entry) return;

  // An entry appears on the page at most once: dragging it again moves it / switches version.
  for (const ps of d.page) ps.items = ps.items.filter((i) => i.entryId !== entryId);

  let ps = d.page.find((p) => p.sectionId === entry.sectionId);
  let index = ps ? ps.items.length : 0;

  if (over.type === 'page-item' && ps && over.psId === ps.id) {
    const i = ps.items.findIndex((it) => it.id === over.itemId);
    if (i >= 0) index = i;
  }

  if (!ps) {
    ps = { id: uid('ps'), sectionId: entry.sectionId, items: [] };
    let at = d.page.length;
    if (over.type === 'page-section' || over.type === 'page-item') {
      at = d.page.findIndex((p) => p.id === over.psId) + 1;
    }
    d.page.splice(at, 0, ps);
    index = 0;
  }
  ps.items.splice(index, 0, { id: uid('pi'), entryId, variant });
}

function placeSection(d: ResumeDoc, sectionId: string, over: DragData) {
  const existing = d.page.findIndex((p) => p.sectionId === sectionId);
  const ps = existing >= 0 ? d.page.splice(existing, 1)[0] : { id: uid('ps'), sectionId, items: [] };
  let at = d.page.length;
  if (over.type === 'page-section') {
    at = d.page.findIndex((p) => p.id === over.psId);
    if (at < 0) at = d.page.length;
  }
  d.page.splice(at, 0, ps);
}
