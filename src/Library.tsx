import { ChevronDown, ChevronRight, CircleUserRound, GripVertical, Pin, Search, Trash2 } from 'lucide-react';
import { dateField, sortNewestFirst } from './dates';
import { DateRangeInput } from './DateRangeInput';
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { DragData } from './App';
import { deleteEntries, move, removePlacement, setVariant } from './placement';
import { entryText } from './keywords';
import { preferences, newEntry, uid, type Mutator, type Update } from './store';
import { ask } from './dialog';
import { BASE_JOB_ID, FIELD_LABELS, KIND_LABELS, activeJob, type Entry, type ResumeDoc, type Section, type SectionKind, type Variant } from './types';

interface Props {
  onDraftCount: (count: number) => void;
  doc: ResumeDoc;
  update: Update;
  selectedEntryId: string | null;
  onSelectEntry: (id: string | null) => void;
  dragging: DragData | null;
  /** Entry id -> how well it matches the target job (0..1), when a job description is set. */
  scores: Map<string, number> | null;
}

type EntryDraft = Partial<Pick<Entry, 'title' | 'rightTop' | 'subtitle' | 'rightBottom' | 'shortBullets' | 'longBullets'>>;
/** Unsaved edits per entry. They survive closing the editor, and only reach the resume on Save. */
const Drafts = createContext<{
  drafts: Record<string, EntryDraft>;
  setDraft: (id: string, d: EntryDraft | null) => void;
}>({ drafts: {}, setDraft: () => {} });

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function Library({ doc, onDraftCount, update, selectedEntryId, onSelectEntry, dragging, scores }: Props) {
  const [drafts, setDrafts] = useState<Record<string, EntryDraft>>({});
  const [query, setQuery] = useState('');
  const [headerDirty, setHeaderDirty] = useState(false);
  const job = activeJob(doc);
  const key = (id: string) => JSON.stringify([job.id, id]);
  const activeDrafts = Object.fromEntries(doc.entries.filter(e => drafts[key(e.id)]).map(e => [e.id, drafts[key(e.id)]]));
  // Keep drafts for undo, but do not count entries that are no longer in the document.
  const count = Object.keys(drafts).filter(k => {
    const [jobId, entryId] = JSON.parse(k);
    return doc.jobs.some(j => j.id === jobId) && doc.entries.some(e => e.id === entryId);
  }).length + Number(headerDirty);
  useEffect(() => onDraftCount(count), [count, onDraftCount]);
  useEffect(() => {
    if (selectedEntryId) setQuery('');
  }, [selectedEntryId]);
  const [folded, setFolded] = useFolded();
  const toggleFold = (id: string) =>
    setFolded((f) => {
      const next = new Set(f);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const setDraft = (id: string, d: EntryDraft | null) =>
    setDrafts((all) => {
      const next = { ...all };
      if (d && Object.keys(d).length) next[key(id)] = d;
      else delete next[key(id)];
      return next;
    });
  const { setNodeRef, isOver } = useDroppable({ id: 'library', data: { type: 'library' } satisfies DragData });
  const removing = dragging?.type === 'page-item' || dragging?.type === 'page-section';
  const [newKind, setNewKind] = useState<SectionKind>('experience');
  const [newTitle, setNewTitle] = useState('');

  const placed = new Map<string, Variant>();
  for (const ps of job.page) for (const it of ps.items) placed.set(it.entryId, it.variant);

  return (
    <Drafts.Provider value={{ drafts: activeDrafts, setDraft }}>
    <div ref={setNodeRef} className={`library no-print ${removing ? 'library-remove' : ''} ${isOver ? 'library-over' : ''}`}>
      {removing && <div className="remove-hint">Drop here to remove from page</div>}

      <HeaderEditor doc={doc} update={update} onDirty={setHeaderDirty} />
      <div className="fold-all">
        <h2>Library</h2>
        <button className="link" onClick={() => setFolded(new Set(doc.sections.map((x) => x.id)))}>
          Fold all
        </button>
        <button className="link" onClick={() => setFolded(new Set())}>
          Expand all
        </button>
      </div>

      <label className="library-search">
        <Search />
        <input type="search" placeholder="Search entries, skills and bullets" aria-label="Search library"
          value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <p className="hint">Choose Short or Long to add or update an entry.</p>
      {query.trim() && !doc.entries.some(e => entryText(e).toLowerCase().includes(query.trim().toLowerCase())) && (
        <div className="empty">No matching entries. <button className="link" onClick={() => setQuery('')}>Clear search</button></div>
      )}

      {query && !doc.entries.some(e => entryText(e).toLowerCase().includes(query.trim().toLowerCase())) &&
        <p className="hint">No entries match your search.</p>}
      {doc.sections.map((s) => (
        <LibrarySection
          key={s.id}
          section={s}
          query={query.trim().toLowerCase()}
          doc={doc}
          update={update}
          placed={placed}
          selectedEntryId={selectedEntryId}
          onSelectEntry={onSelectEntry}
          scores={scores}
          folded={folded.has(s.id)}
          onToggleFold={() => toggleFold(s.id)}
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
    </Drafts.Provider>
  );
}

/** Name & contact: edits are a draft until Save. */
function HeaderEditor({ doc, update, onDirty }: { onDirty: (dirty: boolean) => void; doc: ResumeDoc; update: (fn: Mutator) => void }) {
  const [draft, setDraft] = useState<{ name: string; contacts: string } | null>(null);
  const saved = { name: doc.header.name, contacts: doc.header.contacts.join('\n') };
  const shown = draft ?? saved;
  const dirty = !!draft && !sameValue(draft, saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const edit = (patch: Partial<typeof saved>) => setDraft({ ...shown, ...patch });
  const save = () => {
    if (!draft) return;
    update((d) => {
      d.header.name = draft.name;
      d.header.contacts = draft.contacts.split('\n').filter((l) => l.trim());
    });
    setDraft(null);
  };

  return (
    <details className="card header-editor">
      <summary>
        <CircleUserRound /> Name &amp; contact {dirty && <span className="unsaved">unsaved</span>}
      </summary>
      <form
        data-native-undo
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        onKeyDown={(e) => saveShortcut(e, save)}
      >
        <label className="field">
          <span>Name</span>
          <input value={shown.name} onChange={(e) => edit({ name: e.target.value })} />
        </label>
        <label className="field">
          <span>Contact items (one per line)</span>
          <textarea rows={3} value={shown.contacts} onChange={(e) => edit({ contacts: e.target.value })} />
        </label>
        <SaveBar dirty={dirty} onCancel={() => setDraft(null)} />
      </form>
    </details>
  );
}

/** Ctrl/Cmd+S (or Ctrl/Cmd+Enter) saves the form being edited. */
function saveShortcut(e: React.KeyboardEvent, save: () => void) {
  if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) {
    e.preventDefault();
    save();
  }
}

function SaveBar({ dirty, onCancel }: { dirty: boolean; onCancel: () => void }) {
  return (
    <div className={`save-bar ${dirty ? 'save-bar-dirty' : ''}`}>
      <span className="hint">{dirty ? 'Unsaved changes' : 'No changes'}</span>
      <button type="button" onClick={onCancel} disabled={!dirty}>
        Cancel
      </button>
      <button type="submit" className="primary" disabled={!dirty} title="Save (Ctrl+S)">
        Save
      </button>
    </div>
  );
}

function LibrarySection(props: {
  query: string;
  section: Section;
  doc: ResumeDoc;
  update: Update;
  placed: Map<string, Variant>;
  selectedEntryId: string | null;
  onSelectEntry: (id: string | null) => void;
  scores: Map<string, number> | null;
  folded: boolean;
  onToggleFold: () => void;
}) {
  const { section, doc, update, placed, selectedEntryId, onSelectEntry, scores, onToggleFold } = props;
  const maxScore = scores ? Math.max(0.0001, ...scores.values()) : 1;
  // Newest first (ongoing roles on top), for sections with dates.
  const entries = sortNewestFirst(doc.entries.filter((e) => e.sectionId === section.id), section.kind);
  const visible = entries.filter(e => entryText(e).toLowerCase().includes(props.query));
  const job = activeJob(doc);
  const onPage = job.page.some((p) => p.sectionId === section.id);
  // A section opens by itself when one of its entries is being edited (e.g. clicked on the page).
  const folded = !props.query && props.folded && !entries.some((e) => e.id === selectedEntryId);
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `libsec|${section.id}`,
    data: { type: 'lib-section', sectionId: section.id } satisfies DragData,
  });

  if (props.query && !visible.length) return null;
  return (
    <section className={`card lib-section ${folded ? 'lib-section-folded' : ''}`}>
      <div className="lib-section-head">
        <button
          className="fold"
          onClick={onToggleFold}
          aria-expanded={!folded}
          title={folded ? 'Expand section' : 'Fold section'}
          aria-label={folded ? `Expand ${section.title}` : `Fold ${section.title}`}
        >
          {folded ? <ChevronRight /> : <ChevronDown />}
        </button>
        <div ref={setNodeRef} {...attributes} {...listeners} className={`section-handle ${isDragging ? 'dragging' : ''}`} title="Drag section onto the page">
          <GripVertical />
        </div>
        <input
          className="section-title-input"
          aria-label="Section title"
          value={section.title}
          onChange={(e) =>
            update((d) => {
              const s = d.sections.find((x) => x.id === section.id);
              if (s) s.title = e.target.value;
            }, `section:${section.id}`)
          }
        />
        <span className="kind" title={KIND_LABELS[section.kind]}>{visible.length}</span>
        {onPage && <span className="on-page-dot" title="On the page" />}
      </div>

      {!folded && (
      <>
      <ul className="entry-list">
        {visible.map((e) => (
          <LibraryEntry
            key={e.id}
            entry={e}
            doc={doc}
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
              for (const en of visible) {
                if (!activeJob(d).page.some((p) => p.items.some((i) => i.entryId === en.id))) {
                  target.items.push({ id: uid('pi'), entryId: en.id, variant: 'long' });
                }
              }
            })
          }
        >
          {props.query ? `Add all ${visible.length} matches` : 'Add all'}
        </button>
        <button
          className="danger"
          aria-label={`Delete ${section.title} section`}
          title="Delete section everywhere"
          onClick={async () => {
            if (!(await ask(`Delete "${section.title}" and its ${entries.length} entries across all resumes?`))) return;
            update((d) => {
              d.sections = d.sections.filter((s) => s.id !== section.id);
              deleteEntries(d, entries.map(e => e.id));
              for (const j of d.jobs) j.page = j.page.filter((p) => p.sectionId !== section.id);
            });
          }}
        >
          <Trash2 />
        </button>
      </div>
      </>
      )}
    </section>
  );
}

function VariantChip({ entry, variant, count, update, placedAs }: { placedAs?: Variant; update: Props["update"]; entry: Entry; variant: Variant; count: number | null }) {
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
      aria-pressed={placedAs === variant}
      onClick={() => update(d => setVariant(d, entry.id, variant))}
      title={`Use the ${variant} version on this resume`}
    >
      {count === null ? (placedAs ? 'On page' : 'Add') : <>{variant} <span>{count}</span></>}
    </button>
  );
}

function LibraryEntry(props: {
  doc: ResumeDoc;
  entry: Entry;
  kind: SectionKind;
  placedAs: Variant | undefined;
  /** Relevance to the target job relative to the best entry, 0..1; null when no job description. */
  match: number | null;
  selected: boolean;
  onSelect: () => void;
  update: (fn: Mutator) => void;
}) {
  const { entry, kind, placedAs, match, selected, onSelect, update, doc } = props;
  const job = activeJob(doc);
  const pinned = job.pins?.includes(entry.id);
  const uses = doc.jobs.filter(j => j.page.some(ps => ps.items.some(i => i.entryId === entry.id))).length;
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected]);
  const hasBullets = kind !== 'education' || entry.shortBullets.length + entry.longBullets.length > 0;
  const hasDraft = !!useContext(Drafts).drafts[entry.id];

  return (
    <li ref={ref} className={`entry ${selected ? 'entry-selected' : ''}`}>
      <div className="entry-row">
        <button className="entry-name" onClick={onSelect} aria-expanded={selected} title={`Edit ${entry.title || 'Untitled'}`}>
          <span className="entry-title">{entry.title || 'Untitled'}</span>
          {entry.subtitle && <span className="entry-sub">{entry.subtitle}</span>}
          {hasDraft && <span className="unsaved">unsaved</span>}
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
        {placedAs && <button className="link pin" aria-label={pinned ? 'Unpin' : 'Pin'} aria-pressed={!!pinned} title="Keep this version during auto-tailoring"
          onClick={() => update(d => {
            const j = activeJob(d);
            j.pins = pinned ? j.pins?.filter(id => id !== entry.id) : [...(j.pins ?? []), entry.id];
          })}>
          <Pin fill={pinned ? 'currentColor' : 'none'} />
        </button>}
        <div className="chips">
          {hasBullets ? (
            <>
              <VariantChip placedAs={placedAs} update={update} entry={entry} variant="short" count={entry.shortBullets.length} />
              <VariantChip placedAs={placedAs} update={update} entry={entry} variant="long" count={entry.longBullets.length} />
            </>
          ) : (
            <VariantChip placedAs={placedAs} update={update} entry={entry} variant="long" count={null} />
          )}
        </div>
      </div>
      {selected && <EntryEditor entry={entry} kind={kind} update={update} job={job} uses={uses} />}
    </li>
  );
}

function EntryEditor({ entry, kind, update, job, uses }: { job: ResumeDoc["jobs"][number]; uses: number; entry: Entry; kind: SectionKind; update: (fn: Mutator) => void }) {
  const labels = FIELD_LABELS[kind];
  const tailored = job.id !== BASE_JOB_ID;
  const section = job.page.find(ps => ps.sectionId === entry.sectionId);
  const placed = section?.items.find(i => i.entryId === entry.id);
  const { drafts, setDraft } = useContext(Drafts);
  const draft = drafts[entry.id] ?? {};
  const shown: Entry = { ...entry, ...draft };
  // Edits go to the draft; a field edited back to its saved value stops counting as a change.
  const set = (patch: EntryDraft) => {
    const next: EntryDraft = { ...draft, ...patch };
    for (const k of Object.keys(next) as (keyof EntryDraft)[]) if (sameValue(next[k], entry[k])) delete next[k];
    setDraft(entry.id, next);
  };
  const dirty = Object.keys(draft).length > 0;
  const save = () => {
    if (!dirty) return;
    update((d) => {
      const e = d.entries.find((x) => x.id === entry.id);
      if (!e) return;
      const dest = tailored ? ((activeJob(d).overrides ??= {})[entry.id] = { ...shown }) : e;
      Object.assign(dest, draft, {
        shortBullets: trimLines(shown.shortBullets),
        longBullets: trimLines(shown.longBullets),
      });
    });
    setDraft(entry.id, null);
  };
  const fields: [keyof EntryDraft, string][] = [
    ['title', labels[0]],
    ['rightTop', labels[1]],
    ['subtitle', labels[2]],
    ['rightBottom', labels[3]],
  ];
  const bulletLabel = kind === 'skills' ? 'Skills' : 'Bullets';
  const dates = dateField(kind);

  return (
    <form
      className="entry-editor"
      data-native-undo
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => saveShortcut(e, save)}
    >
      <p className="hint">{tailored ? 'Save changes for this job only.' : 'Editing the shared library.'} Used in {uses} resume{uses === 1 ? '' : 's'}.</p>
      {tailored && job.overrides?.[entry.id] &&
        <button type="button" disabled={dirty} onClick={() => update(d => {
          delete activeJob(d).overrides![entry.id];
        })}>Use shared wording</button>}
      <div className="grid2">
        {fields
          .filter(([key, label]) => label && key !== dates)
          .map(([key, label]) => (
            <label className="field" key={key}>
              <span>{label}</span>
              <input value={shown[key] as string} onChange={(e) => set({ [key]: e.target.value })} />
            </label>
          ))}
      </div>
      {dates && (
        <DateRangeInput
          key={entry.id}
          label={kind === 'education' ? 'Dates (or just the graduation date)' : 'Dates'}
          value={shown[dates]}
          onChange={(text) => set({ [dates]: text })}
        />
      )}
      <label className="field">
        <span>
          <span className="chip chip-short">short</span> {bulletLabel} — one per line
        </span>
        <textarea
          rows={3}
          value={shown.shortBullets.join('\n')}
          onChange={(e) => set({ shortBullets: splitLines(e.target.value) })}
        />
      </label>
      <label className="field">
        <span>
          <span className="chip chip-long">long</span> {bulletLabel} — one per line
        </span>
        <textarea
          rows={5}
          value={shown.longBullets.join('\n')}
          onChange={(e) => set({ longBullets: splitLines(e.target.value) })}
        />
      </label>
      <SaveBar dirty={dirty} onCancel={() => setDraft(entry.id, null)} />
      <div className="row">
        <button type="button" onClick={() => set({ shortBullets: [...shown.longBullets] })}>Copy long → short</button>
        <button
          type="button"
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
          type="button"
          className="danger"
          onClick={async () => {
            if (!await ask(`Delete "${entry.title}" from the library and all ${uses} resumes using it?`)) return;
            setDraft(entry.id, null);
            update(d => deleteEntries(d, [entry.id]));
          }}
        >
          Delete everywhere
        </button>
      </div>
      {placed && <div className="row">
        {[-1, 1].map(delta => <button key={delta} type="button" onClick={() => update(d => {
          const ps = activeJob(d).page.find(s => s.id === section!.id);
          if (ps) move(ps.items, placed.id, delta);
        })}>{delta < 0 ? 'Move up' : 'Move down'}</button>)}
        <button type="button" onClick={() => update(d => removePlacement(activeJob(d), entry.id))}>Remove from resume</button>
      </div>}
    </form>
  );
}

function trimLines(lines: string[]): string[] {
  return lines.map((l) => l.trim()).filter(Boolean);
}

/** Keep blank lines while typing (so Enter works) but drop a trailing-only empty doc. */
function splitLines(v: string): string[] {
  return v === '' ? [] : v.split('\n');
}

/** Which library sections are folded (a view setting, kept in this browser). */
function useFolded() {
  const KEY = 'resume-editor:folded';
  const [folded, setFolded] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(preferences.getItem(KEY) ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  useEffect(() => preferences.setItem(KEY, JSON.stringify([...folded])), [folded]);
  return [folded, setFolded] as const;
}
