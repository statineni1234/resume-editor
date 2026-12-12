import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function useDisclosure() {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(e: Event) {
      if (!anchor.current?.contains(e.target as Node)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      setOpen(false);
      anchor.current?.querySelector('button')?.focus();
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return { open, setOpen, anchor };
}

export function ActionMenu({ label, trigger, children }: { label: string; trigger: ReactNode; children: ReactNode }) {
  const { open, setOpen, anchor } = useDisclosure();
  const id = useId();
  return (
    <div className="popover-anchor actions" ref={anchor}>
      <button aria-expanded={open} aria-controls={open ? id : undefined} aria-label={label}
        title={label} onClick={() => setOpen(!open)}>
        {trigger}
      </button>
      {open && (
        <div id={id} className="popover action-list" role="group" aria-label={label}
          onClick={(event) => {
            if (!(event.target as Element).closest('button')) return;
            setOpen(false);
            anchor.current?.querySelector('button')?.focus();
          }}>
          {children}
        </div>
      )}
    </div>
  );
}
