import { ask } from './dialog';
import { useDisclosure } from './ActionMenu';
import type { DiskStatus, useDiskSync } from './persist';

type Sync = ReturnType<typeof useDiskSync>;

/** Toolbar button showing where your work is saved, with a popover to change it. */
export function DiskButton({ sync }: { sync: Sync }) {
  const { open, setOpen, anchor } = useDisclosure();
  const s = sync.status;

  if (s.kind === 'blocked' || sync.cacheError) {
    return (
      <div className="popover-anchor" ref={anchor}>
        <button className="disk disk-warn" onClick={() => setOpen(!open)} aria-expanded={open}>
          {sync.cacheError || (s.kind === 'blocked' && s.conflict ? 'Save conflict' : 'Save failed')}
        </button>
        {open && <div className="popover" role="alert">
          <p>{sync.cacheError || (s.kind === 'blocked' && s.error)}. Export a copy to keep your changes.</p>
          <div className="row">
            <button onClick={sync.exportCopy}>Export this copy</button>
            {sync.cacheError ? <button onClick={async () => {
              if (await ask('Reload the latest copy and discard changes in this tab?')) location.reload();
            }}>Reload</button> : s.kind === 'blocked' && s.conflict ? <>
              <button onClick={async () => {
                if (await ask('Replace this tab’s work, including unsaved drafts, with the saved document?')) sync.retry('load');
              }}>Load saved copy</button>
              <button className="danger" onClick={async () => {
                if (await ask('Overwrite the saved document with this tab’s work?')) sync.retry('replace');
              }}>Keep this copy</button>
            </> : <button onClick={() => sync.retry()}>Try again</button>}
            {sync.isFile && <button onClick={sync.forgetFile}>Disconnect file</button>}
          </div>
        </div>}
      </div>
    );
  }

  if (s.kind === 'file-reconnect') {
    // Browsers ask again for file access on each visit: one click, no picker.
    return (
      <button className="disk disk-warn" onClick={() => void sync.reconnect()} title="The browser needs your OK to keep saving to this file">
        <span className="dot dot-warn" /> Reconnect {s.name}
      </button>
    );
  }

  const { dot, label } = describe(s);
  return (
    <div className="popover-anchor" ref={anchor}>
      <button className="disk" onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Where your work is saved">
        <span className={`dot ${dot}`} /> {label}
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Saving">
          <div className="card-title">Where your work is saved</div>
          {s.kind === 'server' && (
            <>
              <p>
                Every change is saved to <b>resume.json</b> on this computer by the app, with a backup for each of the last 30 days.
                No export needed.
              </p>
              <p className="hint">Docker: kept in the <code>resume-data</code> volume. Desktop app: in the app's own data folder.</p>
            </>
          )}
          {s.kind === 'file' && (
            <>
              <p>
                Every change is saved to <b>{s.name}</b> on your computer. Next time, open this page and click <b>Reconnect</b> once.
                On another computer, use <b>Open save file</b> and pick it.
              </p>
              <div className="row">
                <button onClick={() => void sync.forgetFile().then(() => setOpen(false))}>Stop saving to this file</button>
              </div>
            </>
          )}
          {s.kind === 'browser' && import.meta.env.VITE_MOBILE === '1' && (
            <p>
              Every change is saved inside the app on this device. Deleting the app erases it: use <b>File → Export JSON</b> to keep a copy
              (it opens the share sheet, so you can save it to Files, Drive or email).
            </p>
          )}
          {s.kind === 'browser' && import.meta.env.VITE_MOBILE !== '1' && (
            <>
              <p>
                Right now your work is only saved <b>inside this browser</b>. Clearing browsing data would erase it.
              </p>
              {s.canUseFile ? (
                <>
                  <p>Save to a file on your computer instead, and every change is written to it automatically:</p>
                  <div className="row">
                    <button className="primary" onClick={() => void sync.createFile().then(() => setOpen(false))}>
                      Create save file…
                    </button>
                    <button onClick={() => void sync.openFile().then(() => setOpen(false))}>Open save file…</button>
                  </div>
                </>
              ) : (
                <p className="hint">
                  Saving to a file needs Chrome or Edge. Otherwise, run the Docker or desktop version, which saves to disk on its own.
                </p>
              )}
            </>
          )}
          {'error' in s && s.state === 'error' && (
            <p className="status-err">
              Last save failed: {s.error}. <button onClick={() => sync.retry()}>Try again</button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function describe(s: DiskStatus): { dot: string; label: string } {
  switch (s.kind) {
    case 'checking':
      return { dot: 'dot-local', label: 'Checking storage…' };
    case 'browser':
      return { dot: 'dot-local', label: import.meta.env.VITE_MOBILE === '1' ? 'Saved on this device' : 'Saved in browser only' };
    case 'server':
    case 'file': {
      const where = s.kind === 'server' ? 'to disk' : `to ${s.name}`;
      if (s.state === 'error') return { dot: 'dot-error', label: 'Save failed' };
      if (s.state === 'saving') return { dot: 'dot-saving', label: `Saving ${where}…` };
      return { dot: 'dot-saved', label: `Saved ${where}` };
    }
    default:
      return { dot: 'dot-local', label: '' };
  }
}
