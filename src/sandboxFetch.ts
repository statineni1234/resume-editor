/**
 * For the self-contained build (a Claude artifact), whose host only serves common file types and
 * whose sandbox blocks fetches to data: URLs:
 *  - the engine's data files ship with a `.wasm` suffix (a type the host serves); requests for them get it added
 *  - data: URLs (the package decompressor embeds its WebAssembly that way) are answered in memory
 * The same code runs on the page and, as text, at the top of the engine's worker.
 */
export function installSandboxFetch(base: string) {
  const g = globalThis as unknown as { fetch: typeof fetch; __sandboxFetch?: boolean };
  if (g.__sandboxFetch) return;
  g.__sandboxFetch = true;
  const original = g.fetch.bind(globalThis);
  g.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith('data:')) {
      const comma = url.indexOf(',');
      const meta = url.slice(5, comma);
      const body = url.slice(comma + 1);
      const bytes = meta.endsWith(';base64')
        ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
        : new TextEncoder().encode(decodeURIComponent(body));
      const type = meta.replace(/;base64$/, '') || 'text/plain';
      return Promise.resolve(new Response(bytes, { headers: { 'Content-Type': type } }));
    }
    if (url.startsWith(base) && !/\.(js|json|wasm)(\?|$)/.test(url)) {
      return original(url.replace(/(\?|$)/, '.wasm$1'), init);
    }
    return original(input, init);
  };
}

/** A classic-worker script that installs the same shim, then runs the real worker. */
export function workerWrapper(base: string, realWorkerUrl: string): string {
  return `(${installSandboxFetch.toString()})(${JSON.stringify(base)});\nimportScripts(${JSON.stringify(realWorkerUrl)});\n`;
}
