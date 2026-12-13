import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fontFor, useBrowserEngineState, useLatexCompile } from './compile';
import type { FontFlavor } from './latex';
import { download } from './store';
import { PdfView } from './PdfView';
import { AtsView } from './AtsView';
import type { Keyword } from './keywords';
import type { ResumeDoc } from './types';

export type View = 'preview' | 'pdf' | 'ats';

interface Props {
  engine: 'browser' | 'server' | null;
  serverUrl: string;
  makeTex: (font: FontFlavor) => string;
  fileBase: string;
  view: View;
  onView: (v: View) => void;
  previewLabel: string;
  preview: ReactNode;
  /** Offer the ATS check view (resume tab). */
  ats?: { doc: ResumeDoc; keywords: Keyword[] };
}

/** Right-hand pane: instant HTML preview (editable) or the real LaTeX PDF, compiled in the background. */
export function Output({ engine, serverUrl, makeTex, fileBase, view: requested, onView, previewLabel, preview, ats }: Props) {
  const view: View = requested === 'ats' && !ats ? 'pdf' : requested;
  const tex = useMemo(() => (engine ? makeTex(fontFor(engine)) : null), [engine, makeTex]);
  // What to hand to other LaTeX installs: the classic Charter metrics ship with every TeX Live.
  const copyTex = useMemo(() => tex ?? makeTex('charter'), [tex, makeTex]);
  const [copied, setCopied] = useState(false);
  const [zoom, setZoom] = useZoom();
  const pane = useRef<HTMLElement>(null);
  // Ctrl/Cmd + scroll wheel over the page zooms the page (not the whole app).
  useEffect(() => {
    const el = pane.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => stepZoom(z, e.deltaY < 0 ? 1 : -1));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setZoom]);
  // Inside a Claude artifact, a .tex file can't be saved (only common types), so offer Copy instead.
  const embedded = !!(window as unknown as { claude?: unknown }).claude;
  // The in-browser engine is heavier: while the PDF isn't on screen, wait for a longer pause in typing.
  const st = useLatexCompile(engine, serverUrl, tex, engine === 'browser' && view === 'preview' ? 1500 : 400);
  const browserState = useBrowserEngineState();
  const result = st.state === 'done' ? st.result : st.state === 'compiling' || st.state === 'error' ? st.last : undefined;

  let status: ReactNode;
  if (!engine) status = 'Looking for a LaTeX compiler…';
  else if (st.state === 'compiling')
    status =
      engine === 'browser' && browserState === 'loading' ? 'Loading the in-browser LaTeX engine (first time only)…' : 'Compiling LaTeX…';
  else if (st.state === 'error')
    status = <span className="status-err">{st.log ? 'LaTeX error — see below' : st.message}</span>;
  else if (st.state === 'done')
    status = (
      <>
        {st.result.pages} page{st.result.pages === 1 ? '' : 's'}
        {st.result.scale !== null && <> · size {Math.round(st.result.scale * 100)}%</>}
        {' · '}
        {st.result.cached ? 'cached' : `${(st.result.ms / 1000).toFixed(st.result.ms < 1000 ? 2 : 1)}s`}
        {st.result.overflow && <span className="status-err"> · doesn't fit — switch some entries to short</span>}
      </>
    );
  else status = 'Waiting…';

  return (
    <main className="canvas-wrap" ref={pane}>
      <div className="out-bar no-print">
        <div className="toolbar-group" role="tablist">
          <button className={`seg ${view === 'preview' ? 'seg-on' : ''}`} onClick={() => onView('preview')}>
            {previewLabel}
          </button>
          <button className={`seg ${view === 'pdf' ? 'seg-on' : ''}`} onClick={() => onView('pdf')}>
            PDF
          </button>
          {ats && (
            <button
              className={`seg ${view === 'ats' ? 'seg-on' : ''}`}
              onClick={() => onView('ats')}
              title="See your resume the way an applicant tracking system reads it"
            >
              ATS check
            </button>
          )}
        </div>
        <span className={`engine-pill engine-${engine ?? 'none'}`} title={engine === 'server' ? 'Native pdflatex on the compile server' : 'TeX Live running in this browser (WebAssembly)'}>
          {engine === 'server' ? 'pdflatex · server' : engine === 'browser' ? 'pdflatex · in browser' : '…'}
        </span>
        {view !== 'ats' && (
        <div className="zoom" role="group" aria-label="Zoom">
          <button onClick={() => setZoom((z) => stepZoom(z, -1))} disabled={zoom <= ZOOMS[0]} title="Zoom out (Ctrl + scroll)">
            −
          </button>
          <button className="zoom-level" onClick={() => setZoom(1)} title="Reset zoom to 100%">
            {Math.round(zoom * 100)}%
          </button>
          <button onClick={() => setZoom((z) => stepZoom(z, 1))} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} title="Zoom in (Ctrl + scroll)">
            +
          </button>
        </div>
        )}
        <span className="out-status">
          {st.state === 'compiling' && <span className="spinner" />}
          {status}
        </span>
        <div className="toolbar-group right">
          <button className="primary" disabled={!result} onClick={() => result && void download(`${fileBase}.pdf`, result.pdf, 'application/pdf')}>
            Download PDF
          </button>
          <button
            disabled={!copyTex}
            title="Copy the LaTeX source, to paste into any LaTeX editor"
            onClick={async () => {
              if (!copyTex) return;
              try {
                await navigator.clipboard.writeText(copyTex);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                /* clipboard refused */
              }
            }}
          >
            {copied ? 'Copied' : 'Copy LaTeX'}
          </button>
          {!embedded && (
            <button disabled={!copyTex} onClick={() => copyTex && void download(`${fileBase}.tex`, copyTex, 'application/x-tex')}>
              .tex
            </button>
          )}
        </div>
      </div>

      {view === 'preview' ? (
        <div className="zoom-box" style={{ zoom }}>
          {preview}
        </div>
      ) : (
        <div className="pdf-wrap">
          {st.state === 'error' && (
            <div className="tex-error">
              <b>{st.message}</b>
              {st.log && <pre>{st.log}</pre>}
            </div>
          )}
          {result ? (
            view === 'ats' && ats ? (
              <AtsView pdf={result.pdf} doc={ats.doc} keywords={ats.keywords} />
            ) : (
              <PdfView data={result.pdf} zoom={zoom} />
            )
          ) : (
            st.state !== 'error' && <div className="empty">{status}</div>
          )}
        </div>
      )}
    </main>
  );
}

/** View zoom for the page (separate from the resume's text size). */
const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const ZOOM_KEY = 'resume-editor:zoom';

function stepZoom(z: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOMS.find((v) => v > z + 0.001) ?? ZOOMS[ZOOMS.length - 1];
  return [...ZOOMS].reverse().find((v) => v < z - 0.001) ?? ZOOMS[0];
}

function useZoom() {
  const [zoom, setZoom] = useState(() => {
    const z = Number(localStorage.getItem(ZOOM_KEY));
    return z >= ZOOMS[0] && z <= ZOOMS[ZOOMS.length - 1] ? z : 1;
  });
  useEffect(() => localStorage.setItem(ZOOM_KEY, String(zoom)), [zoom]);
  return [zoom, setZoom] as const;
}
