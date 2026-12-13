import { useId, useRef, useState } from 'react';
import { MONTHS, endsBeforeStart, formatRange, parseRange, type DateRange, type YearMonth } from './dates';

const THIS_YEAR = new Date().getFullYear();
/** Newest first, with a few future years for expected graduation dates. */
const YEARS = Array.from({ length: THIS_YEAR + 6 - 1960 + 1 }, (_, i) => THIS_YEAR + 6 - i);

/**
 * Start and end month/year dropdowns with a "Present" switch. Reads and writes the entry's date text,
 * always in one style ("Jan 2023 – Present"). Text that isn't a date range can still be typed by hand.
 */
export function DateRangeInput({ label, value, onChange, presentLabel = 'Present' }: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  presentLabel?: string;
}) {
  const id = useId();
  const parsed = parseRange(value);
  // Free text the pickers can't show (e.g. "Expected spring term") stays editable as text.
  const [custom, setCustom] = useState(() => parsed === null);
  // The pickers keep their own start and end while you edit: a lone "Dec 2024" in the text can't say
  // whether it's a start (end not picked yet) or an end (a graduation date). Re-read the text only when
  // it changes from outside (Cancel, Undo, another entry).
  const [range, setRange] = useState<DateRange>(() => parsed ?? { start: null, end: null });
  const emitted = useRef(value);
  if (value !== emitted.current) {
    emitted.current = value;
    setRange(parsed ?? { start: null, end: null });
  }
  const set = (r: DateRange) => {
    setRange(r);
    emitted.current = formatRange(r);
    onChange(emitted.current);
  };
  const present = range.end === 'present';
  const backwards = endsBeforeStart(range);

  if (custom) {
    return (
      <div className="field date-range">
        <label htmlFor={`${id}-text`}>{label}</label>
        <div className="row">
          <input id={`${id}-text`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="e.g. Jan 2023 – Present" />
          <button
            type="button"
            className="link"
            onClick={() => {
              // Keep what can be read; drop what can't.
              if (parseRange(value) === null) onChange('');
              setCustom(false);
            }}
          >
            Use pickers
          </button>
        </div>
      </div>
    );
  }

  return (
    <fieldset className="field date-range">
      <legend>{label}</legend>
      <div className="date-grid">
        <span className="date-caption">Start</span>
        <MonthYear caption="Start" value={range.start} onChange={(start) => set({ ...range, start })} />
        <span />
        <span className="date-caption">End</span>
        {present ? (
          <span className="date-present-value">{presentLabel}</span>
        ) : (
          <MonthYear caption="End" value={range.end === 'present' ? null : range.end} onChange={(end) => set({ ...range, end })} />
        )}
        <label className={`present-toggle ${present ? 'on' : ''}`} title="Still here (ongoing)">
          <input
            type="checkbox"
            checked={present}
            onChange={(e) => set({ ...range, end: e.target.checked ? 'present' : null })}
          />
          {presentLabel}
        </label>
      </div>
      <div className="date-foot">
        {backwards ? <span className="status-err">End is before start.</span> : <span className="hint">{formatRange(range) || 'No dates'}</span>}
        <button type="button" className="link" onClick={() => setCustom(true)}>
          Type instead
        </button>
      </div>
    </fieldset>
  );
}

function MonthYear({ caption, value, onChange }: {
  caption: string;
  value: YearMonth | null;
  onChange: (v: YearMonth | null) => void;
}) {
  return (
      <div className="month-year-selects">
        <select
          aria-label={`${caption} month`}
          value={value?.month ?? ''}
          // A month needs a year: picking one first fills in this year.
          onChange={(e) => {
            const month = e.target.value ? Number(e.target.value) : null;
            onChange(value ? { ...value, month } : month ? { year: THIS_YEAR, month } : null);
          }}
        >
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <select
          aria-label={`${caption} year`}
          value={value?.year ?? ''}
          onChange={(e) => onChange(e.target.value ? { year: Number(e.target.value), month: value?.month ?? null } : null)}
        >
          <option value="">Year</option>
          {YEARS.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
  );
}

