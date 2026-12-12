// LaTeX compile server + static file host. No dependencies beyond Node and a TeX Live install.
//
// Speed tricks:
//  1. The unchanging preamble (everything above STATIC_MARKER) is precompiled once into a format
//     file with mylatexformat; each compile then skips loading packages (~2.5x faster).
//  2. Single pdflatex pass in batch mode: the documents have no references, so one pass is enough.
//  3. Fit-to-pages runs inside TeX (\rfit in src/latex.ts), so it is one compile, not one per guess.
//  4. Compiles are cached by content hash.
//  5. Superseded requests are dropped from the queue when the browser aborts them.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, stat, rename, readdir, unlink, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isIP } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';

const STATIC_MARKER = '% ==== END STATIC PREAMBLE ====';
const MAX_BODY = 2 * 1024 * 1024;
const TIMEOUT_MS = 20000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

// A document is untrusted input. TeX Live's defaults let it read any file (openin_any=a) and run some
// programs (shell_escape=p): instead, it may only read its own folder and the TeX installation
// (no absolute paths, no ..), and never run a program.
// TEXMFOUTPUT is removed: in paranoid mode it names the one place absolute paths may point to.
function texEnv(extra = {}) {
  const env = { ...process.env, openin_any: 'p', openout_any: 'p', shell_escape: 'f', ...extra };
  delete env.TEXMFOUTPUT;
  return env;
}

function run(cmd, args, cwd) {
  return new Promise((res) => {
    execFile(cmd, args, { cwd, timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024, env: texEnv() }, (err, stdout) =>
      res({ ok: !err, out: String(stdout ?? ''), missing: err?.code === 'ENOENT' }),
    );
  });
}

export function createCompiler({ engine = 'pdflatex', workDir = join(tmpdir(), 'resume-latex') } = {}) {
  const formats = new Map(); // preamble hash -> Promise<format name | null>
  const pdfCache = new Map(); // tex hash -> { pdf, pages }
  let queue = Promise.resolve();
  let available = null;

  async function isAvailable() {
    if (available === null) {
      const r = await run(engine, ['--version']);
      available = r.ok ? r.out.split('\n')[0] : false;
    }
    return available;
  }

  function remember(map, key, value, max = 64) {
    map.delete(key);
    map.set(key, value);
    if (map.size > max) map.delete(map.keys().next().value);
  }

  async function ensureFormat(texSrc) {
    const i = texSrc.indexOf(STATIC_MARKER);
    if (i < 0) return null;
    const pre = texSrc.slice(0, i);
    const key = sha(engine + pre);
    if (!formats.has(key)) {
      formats.set(
        key,
        (async () => {
          const dir = join(workDir, 'fmt');
          await mkdir(dir, { recursive: true });
          const name = `pre-${key}`;
          if (existsSync(join(dir, `${name}.fmt`))) return { dir, name };
          await writeFile(join(dir, `${name}.tex`), `${pre}\\csname endofdump\\endcsname\n\\begin{document}\\end{document}\n`);
          const t = Date.now();
          const r = await run(engine, ['-ini', '-interaction=batchmode', `-jobname=${name}`, `&${engine}`, 'mylatexformat.ltx', `${name}.tex`], dir);
          const ok = r.ok && existsSync(join(dir, `${name}.fmt`));
          console.log(`[latex] ${ok ? 'built' : 'could not build'} preamble format ${name} in ${Date.now() - t}ms`);
          return ok ? { dir, name } : null;
        })(),
      );
    }
    return formats.get(key);
  }

  /** One pdflatex run. Returns { pdf, pages } or throws with the relevant log lines. */
  async function compileOnce(texSrc) {
    const key = sha(texSrc);
    const hit = pdfCache.get(key);
    if (hit) return { ...hit, cached: true };

    const fmt = await ensureFormat(texSrc);
    const dir = join(workDir, 'jobs');
    await mkdir(dir, { recursive: true });
    let src = texSrc;
    const args = ['-no-shell-escape', '-interaction=batchmode', '-halt-on-error', '-jobname=out'];
    if (fmt) {
      // The format already contains the preamble; mylatexformat skips it up to \endofdump.
      src = `%&${fmt.name}\n` + texSrc.replace(STATIC_MARKER, '\\csname endofdump\\endcsname');
      args.push(`-fmt=${fmt.name}`);
    }
    await writeFile(join(dir, 'main.tex'), src);
    const env = fmt ? { TEXFORMATS: `${fmt.dir}:` } : {};
    const r = await new Promise((res) =>
      execFile(engine, [...args, 'main.tex'], { cwd: dir, timeout: TIMEOUT_MS, env: texEnv(env) }, (err) =>
        res({ ok: !err }),
      ),
    );
    const log = await readFile(join(dir, 'out.log'), 'utf8').catch(() => '');
    const m = log.match(/Output written on out\.pdf \((\d+) pages?/);
    if (!r.ok || !m) {
      const err = new Error('LaTeX error');
      err.log = extractErrors(log);
      throw err;
    }
    const scale = log.match(/RFIT-SCALE=([0-9.]+)/);
    const result = {
      pdf: await readFile(join(dir, 'out.pdf')),
      pages: Number(m[1]),
      scale: scale ? Number(scale[1]) : null,
      overflow: log.includes('RFIT-OVERFLOW'),
    };
    remember(pdfCache, key, result);
    return { ...result, cached: false };
  }

  /** Serialize compiles: pdflatex is CPU-bound and shares a work directory. */
  function enqueue(fn) {
    const p = queue.then(fn, fn);
    queue = p.catch(() => {});
    return p;
  }

  return { isAvailable, compileOnce, enqueue, engine };
}

function extractErrors(log) {
  const lines = log.split('\n');
  const out = [];
  lines.forEach((l, i) => {
    if (l.startsWith('!')) out.push(...lines.slice(i, i + 3));
  });
  return out.join('\n').slice(0, 4000) || log.slice(-2000);
}


// ---- Saved work (the app's library, jobs and letters) on this machine's disk ----
// Only the app's own page may read or write it: no CORS headers (other sites can't read the reply),
// a custom header on writes (other sites can't send one without a preflight we never approve),
// and the Host must be an address, not a domain name (blocks DNS-rebinding tricks).
const BACKUPS_KEPT = 30;

function sameMachineHost(req) {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  const allowed = (process.env.RESUME_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean);
  // Loopback only: another device on the network must not read or replace your resume.
  return host === 'localhost' || /^127(\.\d+){3}$/.test(host) || host === '::1' || allowed.includes(host);
}

const revision = body => '"' + createHash('sha256').update(JSON.stringify(body)).digest('hex') + '"';

export function createStore(dataDir) {
  const file = join(dataDir, 'resume.json');
  const backups = join(dataDir, 'backups');
  let chain = Promise.resolve();
  return {
    dir: dataDir,
    async read() {
      const raw = await readFile(file, 'utf8').catch((e) => (e.code === 'ENOENT' ? null : Promise.reject(e)));
      if (raw === null) return null;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Invalid saved document');
      return saved;
    },
    write(body, expected) {
      // Writes run one at a time; each goes to a temp file first, so a crash never leaves half a file.
      chain = chain.catch(() => {}).then(async () => {
        const previous = await this.read();
        if ((previous ? revision(previous) : null) !== expected) return false;
        await mkdir(backups, { recursive: true });
        const tmp = `${file}.tmp`;
        await writeFile(tmp, JSON.stringify(body, null, 2));
        if (previous) {
          const name = `version-${Date.now()}-${sha(JSON.stringify(previous))}.json`;
          await copyFile(file, join(backups, name));
          const versions = (await readdir(backups)).filter(f => /^version-\d+-[a-f0-9]+\.json$/.test(f)).sort();
          await Promise.all(versions.slice(0, -BACKUPS_KEPT).map(f => unlink(join(backups, f))));
        }
        await rename(tmp, file);
        // One backup per day, the last BACKUPS_KEPT days.
        const today = join(backups, `resume-${new Date().toISOString().slice(0, 10)}.json`);
        await copyFile(file, today);
        const old = (await readdir(backups)).filter((f) => /^resume-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -BACKUPS_KEPT);
        await Promise.all(old.map((f) => unlink(join(backups, f))));
        return true;
      });
      return chain;
    },
  };
}

// Other sites must not be able to read compile results (a document can contain any text, so the
// PDF is effectively a way to read files): only these origins get CORS headers. Same-origin pages
// (the app served by this server) need none. Add more with RESUME_ALLOWED_ORIGINS=a,b.
const ALLOWED_ORIGINS = new Set([
  'https://statineni1234.github.io', // the GitHub Pages site
  'capacitor://localhost', // the iOS app
  'https://localhost', // the Android app
  ...(process.env.RESUME_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
]);

function cors(req, res) {
  const origin = req.headers.origin;
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'X-Pages, X-Scale, X-Compile-Ms, X-Cached, X-Overflow');
  // Lets the GitHub Pages site (https) talk to a compile server on this machine (Chrome's Private Network Access).
  if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

// DNS rebinding: a page on evil.example can point that name at 127.0.0.1 and so look same-origin
// with this server. Rebinding needs a domain name, so the API answers only to loopback names, IP
// addresses (a phone reaching RESUME_HOST=0.0.0.0 by IP) and RESUME_ALLOWED_HOSTS.
function trustedHost(req) {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return sameMachineHost(req) || isIP(host) !== 0;
}

function sameOrigin(req) {
  try {
    const o = new URL(req.headers.origin);
    return o.protocol === 'http:' && o.host === req.headers.host && trustedHost(req);
  } catch {
    return false;
  }
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new Error('Request too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function startServer({ port = 8080, host = '127.0.0.1', staticDir, compiler = createCompiler(), store = null } = {}) {
  const root = staticDir ? resolve(staticDir) : null;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    try {
      if (url.pathname === '/api/doc') {
        res.setHeader('Cache-Control', 'no-store');
        if (!store || !sameMachineHost(req)) return res.writeHead(404).end();
        if (req.method === 'GET') {
          const saved = await store.read();
          if (!saved) return res.writeHead(404).end();
          res.writeHead(200, { 'Content-Type': 'application/json', ETag: revision(saved) });
          return res.end(JSON.stringify(saved));
        }
        if (req.method === 'PUT' && req.headers['x-resume-editor'] === '1') {
          const body = JSON.parse(await readBody(req));
          if (typeof body?.savedAt !== 'number' || !body.doc || typeof body.doc !== 'object') throw new Error('Bad document');
          const expected = req.headers['if-none-match'] === '*' ? null : req.headers['if-match'];
          if (expected === undefined) return res.writeHead(428).end();
          if (!(await store.write(body, expected))) return res.writeHead(412).end();
          return res.writeHead(204, { ETag: revision(body) }).end();
        }
        return res.writeHead(405).end();
      }

      if (url.pathname.startsWith('/api/')) {
        if (!trustedHost(req)) return res.writeHead(421).end();
        cors(req, res);
        if (req.method === 'OPTIONS') return res.writeHead(204).end();

        if (url.pathname === '/api/health') {
          const v = await compiler.isAvailable();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: !!v, engine: v || null, storage: !!store }));
        }

        if (url.pathname === '/api/compile' && req.method === 'POST') {
          // Refuse cross-site compiles outright, rather than compiling and only hiding the result.
          if (req.headers.origin && !ALLOWED_ORIGINS.has(req.headers.origin) && !sameOrigin(req)) return res.writeHead(403).end();
          const { tex } = JSON.parse(await readBody(req));
          if (typeof tex !== 'string') throw new Error('Missing tex');
          let closed = false;
          res.on('close', () => (closed = true));
          const t = Date.now();
          try {
            const r = await compiler.enqueue(() =>
              closed ? Promise.reject(Object.assign(new Error('aborted'), { aborted: true })) : compiler.compileOnce(tex),
            );
            res.writeHead(200, {
              'Content-Type': 'application/pdf',
              'X-Pages': String(r.pages),
              'X-Scale': String(r.scale ?? ''),
              'X-Overflow': String(!!r.overflow),
              'X-Cached': String(!!r.cached),
              'X-Compile-Ms': String(Date.now() - t),
            });
            return res.end(r.pdf);
          } catch (e) {
            if (e.aborted) return res.destroy();
            res.writeHead(422, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: e.message, log: e.log ?? '' }));
          }
        }
        res.writeHead(404).end();
        return;
      }

      if (!root) return res.writeHead(404).end();
      // Static files (the built web app).
      let file = normalize(join(root, decodeURIComponent(url.pathname)));
      if (file !== root && !file.startsWith(root + sep)) return res.writeHead(403).end();
      const st = await stat(file).catch(() => null);
      if (!st) file = join(root, 'index.html');
      else if (st.isDirectory()) file = join(file, 'index.html');
      // A folder without index.html, or an unreadable file: plain 404, no file system path in the reply.
      const data = await readFile(file).catch(() => null);
      if (!data) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(data);
    } catch (e) {
      if (!res.headersSent) res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
  });

  return new Promise((res, rej) => {
    server.once('error', rej);
    server.listen(port, host, () => { server.off('error', rej); res(server); });
  });
}
