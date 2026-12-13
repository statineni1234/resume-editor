import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore, startServer } from '../server/server.mjs';

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'resume-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('simultaneous writes against one revision save exactly one change and preserve its predecessor', async t => {
  const dir = await temporary(t);
  const server = await startServer({ host: '127.0.0.1', port: 0, store: createStore(dir) });
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/api/doc';
  function save(role, condition) {
    return fetch(url, {
      method: 'PUT', headers: { 'X-Resume-Editor': '1', ...condition },
      body: JSON.stringify({ savedAt: Date.now(), doc: { role } }),
    });
  }
  const first = await save('original', { 'If-None-Match': '*' });
  assert.equal(first.status, 204);
  const tag = (await fetch(url)).headers.get('ETag');
  assert.ok(tag);
  assert.equal(first.headers.get('ETag'), tag);
  const results = await Promise.all(['left', 'right'].map(role => save(role, { 'If-Match': tag })));
  assert.deepEqual(results.map(r => r.status).sort(), [204, 412]);
  assert.equal((await save('stale', { 'If-None-Match': '*' })).status, 412);
  assert.equal((await save('no revision', {})).status, 428);
  const current = await (await fetch(url)).json();
  assert.equal(current.doc.role, results[0].ok ? 'left' : 'right');
  const backups = join(dir, 'backups');
  const old = (await readdir(backups)).find(name => name.startsWith('version-'));
  assert.equal(JSON.parse(await readFile(join(backups, old))).doc.role, 'original');
});

test('unreadable existing documents cannot be treated as new saves', async t => {
  const dir = await temporary(t);
  const file = join(dir, 'resume.json');
  const store = createStore(dir);
  for (const raw of ['null', '', '{']) {
    await writeFile(file, raw);
    await assert.rejects(store.write({ savedAt: 1, doc: {} }, null));
    assert.equal(await readFile(file, 'utf8'), raw);
  }
});

test('the store accepts retries after a temporary filesystem error', async t => {
  const parent = await temporary(t);
  const dir = join(parent, 'data');
  await writeFile(dir, 'unavailable');
  const store = createStore(dir);
  const body = { savedAt: 1, doc: {} };
  await assert.rejects(store.write(body, null));
  await rename(dir, dir + '.old');
  assert.equal(await store.write(body, null), true);
  assert.deepEqual(await store.read(), body);
});
