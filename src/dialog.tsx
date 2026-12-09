import { useEffect, useRef, useState } from 'react';

/**
 * In-page replacements for confirm() and alert(), which sandboxed hosts (such as a Claude
 * artifact) silently refuse.
 */
type Pending = { message: string; confirm: boolean; resolve: (ok: boolean) => void };
let show: ((p: Pending) => void) | null = null;

export function ask(message: string): Promise<boolean> {
  return new Promise((resolve) => (show ? show({ message, confirm: true, resolve }) : resolve(false)));
}
export function notify(message: string): Promise<void> {
  return new Promise((resolve) => (show ? show({ message, confirm: false, resolve: () => resolve() }) : resolve()));
}

export function DialogHost() {
  const [p, setP] = useState<Pending | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    show = setP;
    return () => void (show = null);
  }, []);
  useEffect(() => {
    okRef.current?.focus();
  }, [p]);
  if (!p) return null;
  const done = (ok: boolean) => {
    setP(null);
    p.resolve(ok);
  };
  return (
    <div className="modal-back" onClick={() => done(false)}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-label={p.message}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && done(false)}
      >
        <p>{p.message}</p>
        <div className="row modal-actions">
          {p.confirm && <button onClick={() => done(false)}>Cancel</button>}
          <button ref={okRef} className="primary" onClick={() => done(true)}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
