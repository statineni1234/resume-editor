import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { DragData } from './App';
import type { Mutator } from './store';
import { KIND_LABELS, activeJob, type Entry, type PageSection, type PlacedItem, type ResumeDoc, type Section } from './types';

/** US Letter, 0.5in margins, at the CSS 96px/in. */
const PX_PER_IN = 96;
const PAGE_W_IN = 8.5;
const PAGE_H_IN = 11;
const MARGIN_IN = 0.5;
const CONTENT_H = (PAGE_H_IN - 2 * MARGIN_IN) * PX_PER_IN;
const MIN_SCALE = 0.72;
const MAX_SCALE = 1.12;
/** Slack so print rounding and keep-together rules don't spill onto an extra page. */
const SAFETY_PX = 14;

interface Props {
  doc: ResumeDoc;
  update: (fn: Mutator) => void;
  entriesById: Map<string, Entry>;
  sectionsById: Map<string, Section>;
  overId: string | null;
  active: DragData | null;
  selectedEntryId: string | null;
  onSelectEntry: (id: string | null) => void;
  onMeasure: (pages: number, overflow: boolean, scale: number) => void;
}

export function Canvas(props: Props) {
  const { doc, update, entriesById, sectionsById, overId, active, onMeasure } = props;
  const job = activeJob(doc);
  const contentRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [pages, setPages] = useState(1);
  const { setNodeRef, isOver } = useDroppable({ id: 'canvas', data: { type: 'canvas' } satisfies DragData });
  const onMeasureRef = useRef(onMeasure);
  onMeasureRef.current = onMeasure;
  const [fontsReady, setFontsReady] = useState(0);
  useEffect(() => {
    void document.fonts?.ready.then(() => setFontsReady((n) => n + 1));
  }, []);

  // Fit: find the largest text scale whose content height fits the target page count.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = (s: number) => {
      el.style.setProperty('--s', String(s));
      return el.scrollHeight;
    };
    let s = job.density;
    let overflow = false;
    if (job.fit !== 'off') {
      const limit = job.fit * CONTENT_H - SAFETY_PX;
      if (measure(MAX_SCALE) <= limit) s = MAX_SCALE;
      else if (measure(MIN_SCALE) > limit) {
        s = MIN_SCALE;
        overflow = true;
      } else {
        let lo = MIN_SCALE;
        let hi = MAX_SCALE;
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) / 2;
          if (measure(mid) <= limit) lo = mid;
          else hi = mid;
        }
        s = lo;
      }
    }
    const h = measure(s);
    const p = Math.max(1, Math.ceil((h - 1) / CONTENT_H));
    setScale(s);
    setPages(p);
    onMeasureRef.current(p, overflow, s);
  }, [doc, job, fontsReady]);

  const isPageDrag = active?.type === 'lib-entry' || active?.type === 'lib-section';

  return (
    <div className="canvas-inner">
      <div
        className="sheet"
        style={{ width: `${PAGE_W_IN}in`, minHeight: `${pages * PAGE_H_IN}in`, padding: `${MARGIN_IN}in` }}
      >
        {Array.from({ length: pages - 1 }, (_, i) => (
          <div
            key={i}
            className="page-break no-print"
            style={{ top: `calc(${MARGIN_IN}in + ${(i + 1) * CONTENT_H}px)` }}
          >
            <span>page {i + 2}</span>
          </div>
        ))}
        <div
          ref={(node) => {
            contentRef.current = node;
            setNodeRef(node);
          }}
          data-font={doc.font ?? 'charter'}
          className={`resume ${isPageDrag ? 'resume-drop' : ''} ${isOver ? 'resume-over' : ''}`}
          style={{ '--s': scale } as CSSProperties}
        >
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

          <SortableContext items={job.page.map((p) => `psec|${p.id}`)} strategy={verticalListSortingStrategy}>
            {job.page.map((ps) => {
              const section = sectionsById.get(ps.sectionId);
              if (!section) return null;
              return (
                <PageSectionView
                  key={ps.id}
                  ps={ps}
                  section={section}
                  entriesById={entriesById}
                  update={update}
                  overId={overId}
                  active={active}
                  selectedEntryId={props.selectedEntryId}
                  onSelectEntry={props.onSelectEntry}
                />
              );
            })}
          </SortableContext>

          {job.page.length === 0 && (
            <div className="empty no-print">Drag sections and entries from the left to build your resume.</div>
          )}
        </div>
      </div>
    </div>
  );
}

function PageSectionView(props: {
  ps: PageSection;
  section: Section;
  entriesById: Map<string, Entry>;
  update: (fn: Mutator) => void;
  overId: string | null;
  active: DragData | null;
  selectedEntryId: string | null;
  onSelectEntry: (id: string | null) => void;
}) {
  const { ps, section, entriesById, update, overId, active } = props;
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: `psec|${ps.id}`,
    data: { type: 'page-section', psId: ps.id } satisfies DragData,
  });
  const style: CSSProperties = { transform: CSS.Translate.toString(transform), transition };
  const entryDrop =
    active?.type === 'lib-entry' && entriesById.get(active.entryId)?.sectionId === section.id;
  const dropTarget = overId === `psec|${ps.id}` && (entryDrop || active?.type === 'lib-section');
  const items = ps.items.filter((i) => entriesById.has(i.entryId));

  return (
    <section
      ref={setNodeRef}
      style={style}
      className={`r-section r-${section.kind} ${isDragging ? 'is-dragging' : ''} ${dropTarget ? 'drop-target' : ''} ${entryDrop ? 'accepts' : ''}`}
    >
      <h2 {...attributes} {...listeners} className="r-section-title" title="Drag to reorder sections">
        {section.title}
        <button
          className="x no-print"
          title="Remove section from page"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => update((d) => void (activeJob(d).page = activeJob(d).page.filter((p) => p.id !== ps.id)))}
        >
          ×
        </button>
      </h2>
      <SortableContext items={items.map((i) => `pitem|${i.id}`)} strategy={verticalListSortingStrategy}>
        <div className={section.kind === 'skills' ? 'r-skills-grid' : 'r-items'}>
          {items.map((item) => (
            <PageItemView
              key={item.id}
              ps={ps}
              item={item}
              entry={entriesById.get(item.entryId)!}
              section={section}
              update={update}
              showInsert={entryDrop && overId === `pitem|${item.id}`}
              selected={props.selectedEntryId === item.entryId}
              onSelect={() => props.onSelectEntry(item.entryId)}
            />
          ))}
        </div>
      </SortableContext>
      {items.length === 0 && (
        <div className="empty-section no-print">Drag {KIND_LABELS[section.kind].toLowerCase()} entries here</div>
      )}
    </section>
  );
}

function PageItemView(props: {
  ps: PageSection;
  item: PlacedItem;
  entry: Entry;
  section: Section;
  update: (fn: Mutator) => void;
  showInsert: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const { ps, item, entry, section, update, showInsert, selected, onSelect } = props;
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: `pitem|${item.id}`,
    data: { type: 'page-item', psId: ps.id, itemId: item.id } satisfies DragData,
  });
  const style: CSSProperties = { transform: CSS.Translate.toString(transform), transition };
  const bullets = (item.variant === 'short' ? entry.shortBullets : entry.longBullets).filter((b) => b.trim());
  const canToggle = entry.shortBullets.length + entry.longBullets.length > 0;

  const mutateItem = (fn: (it: PlacedItem) => void) =>
    update((d) => {
      const it = activeJob(d).page.find((p) => p.id === ps.id)?.items.find((i) => i.id === item.id);
      if (it) fn(it);
    });

  const controls = (
    <div className="item-controls no-print" onPointerDown={(e) => e.stopPropagation()}>
      {canToggle && (
        <button
          className={`chip chip-${item.variant}`}
          title="Switch between short and long version"
          onClick={(e) => {
            e.stopPropagation();
            mutateItem((it) => void (it.variant = it.variant === 'short' ? 'long' : 'short'));
          }}
        >
          {item.variant}
        </button>
      )}
      <button
        className="x"
        title="Remove from page"
        onClick={(e) => {
          e.stopPropagation();
          update((d) => {
            const p = activeJob(d).page.find((x) => x.id === ps.id);
            if (p) p.items = p.items.filter((i) => i.id !== item.id);
          });
        }}
      >
        ×
      </button>
    </div>
  );

  const cls = `r-item ${isDragging ? 'is-dragging' : ''} ${showInsert ? 'insert-before' : ''} ${selected ? 'is-selected' : ''}`;

  if (section.kind === 'skills') {
    return (
      <div ref={setNodeRef} style={style} className={cls} {...attributes} {...listeners} onClick={onSelect}>
        {controls}
        <div className="r-skill-cat">{entry.title}</div>
        <div className="r-skill-list">{bullets.join(', ')}</div>
      </div>
    );
  }

  return (
    <div ref={setNodeRef} style={style} className={cls} {...attributes} {...listeners} onClick={onSelect}>
      {controls}
      {entry.subtitle ? (
        <>
          <div className="r-line">
            <span className="r-title">{entry.title}</span>
            <span className="r-right">{entry.rightTop}</span>
          </div>
          <div className="r-line r-line2">
            <span className="r-sub">{entry.subtitle}</span>
            <span className="r-right">{entry.rightBottom}</span>
          </div>
        </>
      ) : (
        // No subtitle: keep everything on one line (e.g. projects: name | tools · dates).
        <div className="r-line">
          <span className="r-title">{entry.title}</span>
          <span className="r-right">
            {[entry.rightTop, entry.rightBottom].filter(Boolean).map((t, i) => (
              <span key={i} className={i === 1 ? 'r-dates' : undefined}>
                {i === 1 && <span className="r-sep"> · </span>}
                {t}
              </span>
            ))}
          </span>
        </div>
      )}
      {bullets.length > 0 && (
        <ul className="r-bullets">
          {bullets.map((b, i) => (
            <li key={i}>{b}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
