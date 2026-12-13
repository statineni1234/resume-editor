import { useEffect, useMemo, useRef, useState } from 'react';
import { parseFitLog, type FontFlavor } from './latex';
import { getCompile, peekCompile, putCompile } from './pdfCache';

/**
 * Two ways to turn LaTeX into a PDF:
 *  - "browser": TeX Live compiled to WebAssembly (Siglum), runs on the page itself. Works on
 *    GitHub Pages with no install. Downloads the engine once (cached by the browser afterwards).
 *  - "server": native pdflatex behind `npm start` / `npm run server` / the desktop app. ~5-10x faster.
 * "auto" uses the server when one answers, otherwise the browser.
 */
export type EngineChoice = 'auto' | 'browser' | 'server';

const KEY = 'resume-editor:compiler';
export interface CompilerSettings {
  choice: EngineChoice;
  serverUrl: string;
}
export function loadSettings(): CompilerSettings {
  try {
    return { choice: 'auto', serverUrl: '', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { choice: 'auto', serverUrl: '' };
  }
}
export function saveSettings(s: CompilerSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage may be unavailable */
  }
}

export interface CompileOutput {
  pdf: Blob;
  pages: number;
  scale: number | null;
  overflow: boolean;
  ms: number;
  cached: boolean;
  engine: 'browser' | 'server';
}

export class LatexError extends Error {
  constructor(
    message: string,
    public log: string,
  ) {
    super(message);
  }
}

// ---------- native server ----------

export async function serverHealth(url: string): Promise<string | null> {
  try {
    const r = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return null;
    const j = (await r.json()) as { ok: boolean; engine: string };
    return j.ok ? j.engine : null;
  } catch {
    return null;
  }
}

async function compileOnServer(url: string, tex: string, signal: AbortSignal): Promise<CompileOutput> {
  const t = performance.now();
  const r = await fetch(`${url}/api/compile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tex }),
    signal,
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}`, log: '' }));
    throw new LatexError(j.error, j.log ?? '');
  }
  const h = (k: string) => r.headers.get(k) ?? '';
  return {
    pdf: await r.blob(),
    pages: Number(h('X-Pages')),
    scale: h('X-Scale') ? Number(h('X-Scale')) : null,
    overflow: h('X-Overflow') === 'true',
    ms: Math.round(performance.now() - t),
    cached: h('X-Cached') === 'true',
    engine: 'server',
  };
}

// ---------- in-browser WebAssembly ----------

type Siglum = import('@siglum/engine').SiglumCompiler;

/**
 * Where the engine's files live. Normally Siglum's public service; a build for a sandbox that
 * can't reach other sites (a Claude artifact) ships them beside the page instead:
 * `VITE_SIGLUM_LOCAL=<folder> npm run build`, then copy the runtime into dist/<folder>
 * (scripts/fetch-siglum-runtime.sh).
 */
const LOCAL_RUNTIME = import.meta.env.VITE_SIGLUM_LOCAL as string | undefined;
export const IS_STATIC_BUILD = !!LOCAL_RUNTIME;
/** The artifact build renames the engine's data files and needs a fetch shim; the mobile build doesn't. */
const NEEDS_SHIM = import.meta.env.VITE_SIGLUM_SHIM !== '0';
/**
 * The iOS / Android app (Capacitor): the same WebAssembly engine, shipped inside the app, so it
 * compiles on the device with no network. Built by `npm run build:mobile`.
 */
export const IS_MOBILE_APP = import.meta.env.VITE_MOBILE === '1';
function localRuntime(folder: string) {
  const base = new URL(folder.replace(/\/?$/, '/'), location.href).href.replace(/\/$/, '');
  return {
    bundlesUrl: `${base}/bundles`,
    wasmUrl: `${base}/wasm/busytex.wasm`,
    jsUrl: `${base}/wasm/busytex.js`,
    // Package archives are fetched from <ctanProxyUrl>/api/texlive/<name>.
    ctanProxyUrl: base,
    xzwasmUrl: `${base}/xzwasm.js`,
  };
}
let browserCompiler: Promise<Siglum> | null = null;
let browserQueue: Promise<unknown> = Promise.resolve();

export type BrowserEngineState = 'cold' | 'loading' | 'ready' | 'failed';
let browserState: BrowserEngineState = 'cold';
const stateListeners = new Set<(s: BrowserEngineState) => void>();
function setBrowserState(s: BrowserEngineState) {
  browserState = s;
  stateListeners.forEach((l) => l(s));
}
export function useBrowserEngineState(): BrowserEngineState {
  const [s, set] = useState(browserState);
  useEffect(() => {
    stateListeners.add(set);
    return () => void stateListeners.delete(set);
  }, []);
  return s;
}

/** Start downloading and warming the engine (call early so the first compile is quick). */
export function warmBrowserEngine(): Promise<Siglum> {
  if (!browserCompiler) {
    setBrowserState('loading');
    browserCompiler = (async () => {
      const [{ SiglumCompiler, resolveRuntime }, { default: workerUrl }] = await Promise.all([
        import('@siglum/engine'),
        import('@siglum/engine/worker?url'),
      ]);
      let runtime, worker = workerUrl;
      if (LOCAL_RUNTIME) {
        runtime = localRuntime(LOCAL_RUNTIME);
        if (NEEDS_SHIM) {
          const { installSandboxFetch, workerWrapper } = await import('./sandboxFetch');
          installSandboxFetch(runtime.ctanProxyUrl);
          const code = workerWrapper(runtime.ctanProxyUrl, new URL(workerUrl, location.href).href);
          worker = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        }
      } else {
        runtime = await resolveRuntime();
      }
      const c = new SiglumCompiler({ ...runtime, workerUrl: worker });
      await c.init();
      return c;
    })().then(
      (c) => {
        setBrowserState('ready');
        return c;
      },
      (e) => {
        browserCompiler = null;
        setBrowserState('failed');
        throw e;
      },
    );
  }
  return browserCompiler;
}

async function compileInBrowser(tex: string, signal: AbortSignal): Promise<CompileOutput> {
  const t = performance.now();
  // One compile at a time; a request superseded while waiting is skipped.
  const run = browserQueue.then(async () => {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    const c = await warmBrowserEngine();
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    // Not the engine's own PDF cache: it keeps no log, so pages, size and overflow would be lost.
    // src/pdfCache.ts keeps both.
    const r = await c.compile(tex, { engine: 'pdflatex', useCache: false });
    if (!r.success) throw new LatexError(r.error, r.log ?? '');
    const fit = parseFitLog(r.log ?? '');
    const out = {
      pdf: new Blob([r.pdf], { type: 'application/pdf' }),
      pages: fit.pages ?? 1,
      scale: fit.scale,
      overflow: fit.overflow,
      engine: 'browser' as const,
    };
    return out;
  });
  browserQueue = run.catch(() => {});
  const out = await run;
  return { ...out, ms: Math.round(performance.now() - t), cached: false };
}

// ---------- hook ----------

export type CompileState =
  | { state: 'idle' }
  | { state: 'compiling'; last?: CompileOutput }
  | { state: 'done'; result: CompileOutput }
  | { state: 'error'; message: string; log: string; last?: CompileOutput };

/** Which engine "auto" resolves to, re-checked when settings change. */
export function useResolvedEngine(settings: CompilerSettings): { engine: 'browser' | 'server' | null; serverVersion: string | null } {
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let live = true;
    setChecked(false);
    // A static host (GitHub Pages) has no compile server of its own: don't probe it.
    const staticHost = !settings.serverUrl && (IS_STATIC_BUILD || /\.github\.io$/.test(location.hostname));
    if (settings.choice === 'browser' || (settings.choice === 'auto' && staticHost)) {
      setServerVersion(null);
      setChecked(true);
      return;
    }
    void serverHealth(settings.serverUrl).then((v) => {
      if (!live) return;
      setServerVersion(v);
      setChecked(true);
    });
    return () => {
      live = false;
    };
  }, [settings.choice, settings.serverUrl]);
  if (!checked) return { engine: null, serverVersion };
  if (settings.choice === 'browser') return { engine: 'browser', serverVersion };
  if (settings.choice === 'server') return { engine: 'server', serverVersion };
  return { engine: serverVersion ? 'server' : 'browser', serverVersion };
}

export function fontFor(engine: 'browser' | 'server'): FontFlavor {
  return engine === 'server' ? 'charter' : 'xcharter';
}

/** Compile whenever `tex` changes (debounced); an edit aborts the compile it supersedes. */
export function useLatexCompile(engine: 'browser' | 'server' | null, serverUrl: string, tex: string | null, delay = 400) {
  const request = useMemo(() => ({ engine, serverUrl, tex }), [engine, serverUrl, tex]);
  const [completed, setCompleted] = useState<{ request: typeof request; state: CompileState }>();
  const [attempt, retry] = useState(0);
  const last = useRef<CompileOutput | undefined>(undefined);

  // A result compiled before (this visit) shows at once: no debounce, no "Compiling" flash.
  const memHit = engine && tex !== null ? peekCompile(engine, tex) : undefined;

  useEffect(() => {
    if (!engine || tex === null) return;
    const setSt = (state: CompileState) => setCompleted({ request, state });
    const ctrl = new AbortController();
    if (memHit) {
      last.current = { ...memHit, ms: 0, cached: true };
      setSt({ state: 'done', result: last.current });
      return () => ctrl.abort();
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = performance.now();
    // Look in the device's storage right away (reopening the app), and only wait out the typing
    // pause before a real compile.
    void getCompile(engine, tex).then((stored) => {
      if (ctrl.signal.aborted) return;
      if (stored) {
        last.current = { ...stored, ms: 0, cached: true };
        setSt({ state: 'done', result: last.current });
        return;
      }
      timer = setTimeout(compile, Math.max(0, delay - (performance.now() - started)));
    });
    async function compile() {
      setSt({ state: 'compiling', last: last.current });
      try {
        const r = engine === 'server' ? await compileOnServer(serverUrl, tex!, ctrl.signal) : await compileInBrowser(tex!, ctrl.signal);
        void putCompile(tex!, { pdf: r.pdf, pages: r.pages, scale: r.scale, overflow: r.overflow, engine: r.engine });
        if (ctrl.signal.aborted) return;
        last.current = r;
        setSt({ state: 'done', result: last.current });
      } catch (e) {
        if ((e as Error).name === 'AbortError' || ctrl.signal.aborted) return;
        setSt({
          state: 'error',
          message:
            e instanceof LatexError
              ? e.message
              : engine === 'browser' && IS_MOBILE_APP
                ? `The on-device LaTeX engine failed to start: ${(e as Error).message}`
                : engine === 'browser'
                ? "Couldn't load the in-browser LaTeX engine — this page may not be allowed to reach the internet. Use Copy LaTeX, or open the GitHub Pages or desktop version."
                : `Compile server unreachable: ${(e as Error).message}`,
          log: e instanceof LatexError ? e.log : '',
          last: last.current,
        });
      }
    }
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [request, delay, attempt]);

  // Invalidate synchronously, including the debounce interval before the effect runs.
  const state: CompileState = completed?.request === request
    ? completed.state
    : memHit
      ? { state: 'done', result: { ...memHit, ms: 0, cached: true } }
      : { state: 'compiling', last: last.current };
  return { state, retry: () => retry(n => n + 1) };
}
