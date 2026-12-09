import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { DragData } from './App';
import { newEntry, uid, type Mutator } from './store';
import { ask } from './dialog';
import { FIELD_LABELS, KIND_LABELS, activeJob, type Entry, type ResumeDoc, type Section, type SectionKind, type Variant } from './types';

interface Props {
  doc: ResumeDoc;
  update: (fn: Mutator) => void;
  selectedEntryId: string | null;
  onSelectEntry: (id: string | null) => void;
  dragging: DragData | null;
  /** Entry id -> how well it matches the target job (0..1), when a job description is set. */
  scores: Map<string, number> | null;
}

export function Library({ doc, update, selectedEntryId, onSelectEntry, dragging, scores }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: 'library', data: { type: 'library' } satisfies DragData });
  const removing = dragging?.type === 'page-item' || dragging?.type === 'page-section';
  const [newKind, setNewKind] = useState<SectionKind>('experience');
  const [newTitle, setNewTitle] = useState('');

  const job = activeJob(doc);
  const placed = new Map<string, Variant>();
  for (const ps of job.page) for (const it of ps.items) placed.set(it.entryId, it.variant);

  return (
    <div ref={setNodeRef} className={`library no-print ${removing ? 'library-remove' : ''} ${isOver ? 'library-over' : ''}`}>
      {removing && <div className="remove-hint">Drop here to remove from page</div>}

      <details className="card header-editor">
        <summary>Name &amp; contact</summary>
        <label className="field">
          <span>Name</span>
          <input value={doc.header.name} onChange={(e) => update((d) => void (d.header.name = e.target.value))} />
        </label>
        <label className="field">
          <span>Contact items (one per line)</span>
          <textarea
            rows={3}
            value={doc.header.contacts.join('\n')}
            onChange={(e) => update((d) => void (d.header.contacts = e.target.value.split('\n')))}
          />
        </label>
      </details>

      <p className="hint">
        Drag a <b>section</b> or an entry's <span className="chip chip-short">short</span> /{' '}
        <span className="chip chip-long">long</span> version onto the page.
      </p>

      {doc.sections.map((s) => (
        <LibrarySection
          key={s.id}
          section={s}
          doc={doc}
          update={update}
          placed={placed}
          selectedEntryId={selectedEntryId}
          onSelectEntry={onSelectEntry}
          scores={scores}
        />
      ))}

      <form
        className="card add-section"
        onSubmit={(e) => {
          e.preventDefault();
          const section: Section = { id: uid('sec'), kind: newKind, title: newTitle.trim() || KIND_LABELS[newKind] };
          update((d) => void d.sections.push(section));
          setNewTitle('');
        }}
      >
        <div className="card-title">New section</div>
        <div className="row">
          <select value={newKind} onChange={(e) => setNewKind(e.target.value as SectionKind)}>
            {Object.entries(KIND_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input placeholder={`Title (e.g. ${KIND_LABELS[newKind]})`} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
          <button type="submit">Add</button>
        </div>
      </form>
    </div>
  );
}

function LibrarySection(props: {
  section: Section;
  doc: ResumeDoc;
  update: (fn: Mutator) => void;
  placed: Map<string, Variant>;
  selectedEntryId: string | null;
  onSelectEntry: (id: string | null) => void;
  scores: Map<string, number> | null;
}) {
  const { section, doc, update, placed, selectedEntryId, onSelectEntry, scores } = props;
  const maxScore = scores ? Math.max(0.0001, ...scores.values()) : 1;
  const entries = doc.entries.filter((e) => e.sectionId === section.id);
  const job = activeJob(doc);
  const onPage = job.page.some((p) => p.sectionId === section.id);
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `libsec|${section.id}`,
    data: { type: 'lib-section', sectionId: section.id } satisfies DragData,
  });

  return (
    <section className="card lib-section">
      <div className="lib-section-head">
        <div ref={setNodeRef} {...attributes} {...listeners} className={`section-handle ${isDragging ? 'dragging' : ''}`} title="Drag section onto the page">
          ⠿
        </div>
        <input
          className="section-title-input"
          value={section.title}
          onChange={(e) =>
            update((d) => {
              const s = d.sections.find((x) => x.id === section.id);
              if (s) s.title = e.target.value;
            })
          }
        />
        <span className="kind">{KIND_LABELS[section.kind]}</span>
        {onPage && <span className="on-page-dot" title="On the page" />}
      </div>

      <ul className="entry-list">
        {entries.map((e) => (
          <LibraryEntry
            key={e.id}
            entry={e}
            kind={section.kind}
            placedAs={placed.get(e.id)}
            match={scores ? (scores.get(e.id) ?? 0) / maxScore : null}
            selected={selectedEntryId === e.id}
            onSelect={() => onSelectEntry(selectedEntryId === e.id ? null : e.id)}
            update={update}
          />
        ))}
      </ul>

      <div className="row section-actions">
        <button
          onClick={() => {
            const e = newEntry(section);
            update((d) => void d.entries.push(e));
            onSelectEntry(e.id);
          }}
        >
          + {section.kind === 'skills' ? 'Skill group' : `${KIND_LABELS[section.kind].replace(/s$/, '')}`}
        </button>
        <button
          title="Put every entry of this section on the page (long versions)"
          onClick={() =>
            update((d) => {
              let ps = activeJob(d).page.find((p) => p.sectionId === section.id);
              if (!ps) {
                ps = { id: uid('ps'), sectionId: section.id, items: [] };
                activeJob(d).page.push(ps);
              }
              const target = ps;
              for (const en of d.entries.filter((x) => x.sectionId === section.id)) {
                if (!activeJob(d).page.some((p) => p.items.some((i) => i.entryId === en.id))) {
                  target.items.push({ id: uid('pi'), entryId: en.id, variant: 'long' });
                }
              }
            })
          }
        >
          Add all
        </button>
        <button
          className="danger"
          onClick={async () => {
            if (!(await ask(`Delete "${section.title}" and its ${entries.length} entries?`))) return;
            update((d) => {
              d.sections = d.sections.filter((s) => s.id !== section.id);
              d.entries = d.entries.filter((x) => x.sectionId !== section.id);
              for (const j of d.jobs) j.page = j.page.filter((p) => p.sectionId !== section.id);
            });
          }}
        >
          Delete
        </button>
      </div>
    </section>
  );
}

function VariantChip({ entry, variant, count }: { entry: Entry; variant: Variant; count: number | null }) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `lib|${entry.id}|${variant}`,
    data: { type: 'lib-entry', entryId: entry.id, variant } satisfies DragData,
  });
  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`chip chip-${variant} chip-drag ${isDragging ? 'dragging' : ''}`}
      title={`Drag the ${variant} version onto the page`}
    >
      ⠿ {count === null ? 'drag' : `${variant} · ${count}`}
    </button>
  );
}

function LibraryEntry(props: {
  entry: Entry;
  kind: SectionKind;
  placedAs: Variant | undefined;
  /** Relevance to the target job relative to the best entry, 0..1; null when no job description. */
  match: number | null;
  selected: boolean;
  onSelect: () => void;
  update: (fn: Mutator) => void;
}) {
  const { entry, kind, placedAs, match, selected, onSelect, update } = props;
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected]);
  const hasBullets = kind !== 'education' || entry.shortBullets.length + entry.longBullets.length > 0;

  return (
    <li ref={ref} className={`entry ${selected ? 'entry-selected' : ''}`}>
      <div className="entry-row">
        <button className="entry-name" onClick={onSelect} title="Edit">
          <span className="entry-title">{entry.title || 'Untitled'}</span>
          {entry.subtitle && <span className="entry-sub">{entry.subtitle}</span>}
        </button>
        {match !== null && kind !== 'education' && (
          <span
            className="match"
            title="How well this entry matches the job description (relative to your best match)"
            style={{ '--m': match } as CSSProperties}
          >
            <span />
          </span>
        )}
        {placedAs && <span className={`placed placed-${placedAs}`} title={`On the page (${placedAs})`}>●</span>}
        <div className="chips">
          {hasBullets ? (
            <>
              <VariantChip entry={entry} variant="short" count={entry.shortBullets.length} />
              <VariantChip entry={entry} variant="long" count={entry.longBullets.length} />
            </>
          ) : (
            <VariantChip entry={entry} variant="long" count={null} />
          )}
        </div>
      </div>
      {selected && <EntryEditor entry={entry} kind={kind} update={update} />}
    </li>
  );
}

function EntryEditor({ entry, kind, update }: { entry: Entry; kind: SectionKind; update: (fn: Mutator) => void }) {
  const labels = FIELD_LABELS[kind];
  const set = (patch: Partial<Entry>) =>
    update((d) => {
      const e = d.entries.find((x) => x.id === entry.id);
      if (e) Object.assign(e, patch);
    });
  const fields: [keyof Entry, string][] = [
    ['title', labels[0]],
    ['rightTop', labels[1]],
    ['subtitle', labels[2]],
    ['rightBottom', labels[3]],
  ];
  const bulletLabel = kind === 'skills' ? 'Skills' : 'Bullets';

  return (
    <div className="entry-editor">
      <div className="grid2">
        {fields
          .filter(([, label]) => label)
          .map(([key, label]) => (
            <label className="field" key={key}>
              <span>{label}</span>
              <input value={entry[key] as string} onChange={(e) => set({ [key]: e.target.value })} />
            </label>
          ))}
      </div>
      <label className="field">
        <span>
          <span className="chip chip-short">short</span> {bulletLabel} — one per line
        </span>
        <textarea
          rows={3}
          value={entry.shortBullets.join('\n')}
          onChange={(e) => set({ shortBullets: splitLines(e.target.value) })}
        />
      </label>
      <label className="field">
        <span>
          <span className="chip chip-long">long</span> {bulletLabel} — one per line
        </span>
        <textarea
          rows={5}
          value={entry.longBullets.join('\n')}
          onChange={(e) => set({ longBullets: splitLines(e.target.value) })}
        />
      </label>
      <div className="row">
        <button onClick={() => set({ shortBullets: [...entry.longBullets] })}>Copy long → short</button>
        <button
          onClick={() =>
            update((d) => {
              const copy = { ...structuredClone(entry), id: uid('e'), title: `${entry.title} (copy)` };
              d.entries.splice(d.entries.findIndex((x) => x.id === entry.id) + 1, 0, copy);
            })
          }
        >
          Duplicate
        </button>
        <button
          className="danger"
          onClick={() =>
            update((d) => {
              d.entries = d.entries.filter((x) => x.id !== entry.id);
              for (const j of d.jobs) for (const ps of j.page) ps.items = ps.items.filter((i) => i.entryId !== entry.id);
            })
          }
        >
          Delete
        </button>
      </div>
    </div>
  );
}

/** Keep blank lines while typing (so Enter works) but drop a trailing-only empty doc. */
function splitLines(v: string): string[] {
  return v === '' ? [] : v.split('\n');
}
