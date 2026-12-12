#!/usr/bin/env node
// Usage: node server/index.mjs [--port 8080] [--static dist] [--data ./data]   (RESUME_HOST env: listen address, default 127.0.0.1)
// Your work is saved to <data>/resume.json (DATA_DIR env var or --data; default ./data), with daily backups.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startServer, createCompiler, createStore } from './server.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const here = dirname(fileURLToPath(import.meta.url));
const port = Number(opt('port', process.env.PORT ?? 8080));
const staticDir = opt('static', join(here, '..', 'dist'));
const compiler = createCompiler({ engine: process.env.LATEX_ENGINE ?? 'pdflatex' });

const dataDir = opt('data', process.env.DATA_DIR ?? join(process.cwd(), 'data'));
// RESUME_HOST=0.0.0.0 makes it reachable from other devices (the Docker image sets it inside the container).
const server = await startServer({ port, host: process.env.RESUME_HOST ?? '127.0.0.1', staticDir, compiler, store: createStore(dataDir) });
const engine = await compiler.isAvailable();
console.log(`Resume Playground on http://localhost:${server.address().port}`);
console.log(`Saving your work to ${join(dataDir, 'resume.json')}`);
console.log(engine ? `LaTeX: ${engine}` : 'LaTeX: pdflatex not found — PDF compiling is off (install TeX Live)');
