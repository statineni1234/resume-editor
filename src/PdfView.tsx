import { useEffect, useRef, useState } from 'react';

type PdfJs = typeof import('pdfjs-dist');
let pdfjs: Promise<PdfJs> | null = null;
export function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjs) {
    pdfjs = Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
  }
  return pdfjs;
}

/**
 * Draws every page of a PDF onto canvases. Used instead of an <iframe> so the PDF shows the same
 * way in every browser, including ones (and sandboxes) without a built-in PDF viewer.
 */
export function PdfView({ data, zoom = 1 }: { data: Blob; zoom?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    // Fit width comes from the pane (the parent), so zooming in doesn't feed back into it.
    const pane = el.parentElement ?? el;
    const ro = new ResizeObserver(() => setWidth(Math.min(pane.clientWidth - 32, 880)));
    ro.observe(pane);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!el || !width) return;
    let cancelled = false;
    (async () => {
      try {
        const lib = await loadPdfJs();
        const task = lib.getDocument({ data: new Uint8Array(await data.arrayBuffer()) });
        const doc = await task.promise;
        const canvases: HTMLCanvasElement[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const cssScale = (width * zoom) / base.width;
          const dpr = window.devicePixelRatio || 1;
          const vp = page.getViewport({ scale: cssScale * dpr });
          const c = document.createElement('canvas');
          c.width = Math.floor(vp.width);
          c.height = Math.floor(vp.height);
          c.style.width = `${Math.floor(base.width * cssScale)}px`;
          c.className = 'pdf-page';
          await page.render({ canvas: c, viewport: vp }).promise;
          canvases.push(c);
        }
        if (cancelled) return;
        // Swap in all pages at once so the view never flickers to empty between compiles.
        el.replaceChildren(...canvases);
        setError(null);
        void task.destroy();
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data, width, zoom]);

  return (
    <>
      {error && <div className="tex-error">Could not display the PDF: {error}</div>}
      <div ref={host} className="pdf-pages" aria-label="PDF preview" />
    </>
  );
}
