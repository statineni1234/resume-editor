import { useMemo, type ReactNode } from 'react';
import { fontFor, useBrowserEngineState, useLatexCompile } from './compile';
import type { FontFlavor } from './latex';
import { download } from './store';
import { PdfView } from './PdfView';

export type View = 'preview' | 'pdf';

interface Props {
  engine: 'browser' | 'server' | null;
  serverUrl: string;
  makeTex: (font: FontFlavor) => string;
  fileBase: string;
  view: View;
  onView: (v: View) => void;
  previewLabel: string;
  preview: ReactNode;
}

/** Right-hand pane: instant HTML preview (editable) or the real LaTeX PDF, compiled in the background. */
export function Output({ engine, serverUrl, makeTex, fileBase, view, onView, previewLabel, preview }: Props) {
  const tex = useMemo(() => (engine ? makeTex(fontFor(engine)) : null), [engine, makeTex]);
  // The in-browser engine is heavier: while the PDF isn't on screen, wait for a longer pause in typing.
  const st = useLatexCompile(engine, serverUrl, tex, engine === 'browser' && view !== 'pdf' ? 1500 : 400);
  const browserState = useBrowserEngineState();
  const result = st.state === 'done' ? st.result : st.state === 'compiling' || st.state === 'error' ? st.last : undefined;

  let status: ReactNode;
  if (!engine) status = 'Looking for a LaTeX compiler…';
  else if (st.state === 'compiling')
    status =
      engine === 'browser' && browserState === 'loading' ? 'Loading the in-browser LaTeX engine (first time only)…' : 'Compiling LaTeX…';
  else if (st.state === 'error') status = <span className="status-err">LaTeX error — see below</span>;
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
    <main className="canvas-wrap">
      <div className="out-bar no-print">
        <div className="toolbar-group" role="tablist">
          <button className={`seg ${view === 'preview' ? 'seg-on' : ''}`} onClick={() => onView('preview')}>
            {previewLabel}
          </button>
          <button className={`seg ${view === 'pdf' ? 'seg-on' : ''}`} onClick={() => onView('pdf')}>
            PDF
          </button>
        </div>
        <span className={`engine-pill engine-${engine ?? 'none'}`} title={engine === 'server' ? 'Native pdflatex on the compile server' : 'TeX Live running in this browser (WebAssembly)'}>
          {engine === 'server' ? 'pdflatex · server' : engine === 'browser' ? 'pdflatex · in browser' : '…'}
        </span>
        <span className="out-status">
          {st.state === 'compiling' && <span className="spinner" />}
          {status}
        </span>
        <div className="toolbar-group right">
          <button className="primary" disabled={!result} onClick={() => result && download(`${fileBase}.pdf`, result.pdf, 'application/pdf')}>
            Download PDF
          </button>
          <button disabled={!tex} onClick={() => tex && download(`${fileBase}.tex`, tex, 'application/x-tex')}>
            .tex
          </button>
        </div>
      </div>

      {view === 'preview' ? (
        preview
      ) : (
        <div className="pdf-wrap">
          {st.state === 'error' && (
            <div className="tex-error">
              <b>{st.message}</b>
              {st.log && <pre>{st.log}</pre>}
            </div>
          )}
          {result ? (
            <PdfView data={result.pdf} />
          ) : (
            st.state !== 'error' && <div className="empty">{status}</div>
          )}
        </div>
      )}
    </main>
  );
}
