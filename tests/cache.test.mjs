import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

test('activation removes only old Weepers versions before claiming clients', async () => {
  const events = {}, calls = [];
  const source = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const current = source.match(/const CACHE_NAME = '([^']+)'/)[1];
  vm.runInNewContext(source, {
    self: {addEventListener: (type, fn) => events[type] = fn,
           clients: {claim: async () => calls.push('claim')}},
    caches: {keys: async () => ['other', 'weepers-v0.1', 'weepers-vendor', current],
             delete: async key => calls.push(key)}
  });
  let done;
  events.activate({waitUntil: p => { done = p; }});
  await done;
  assert.deepEqual(calls, ['weepers-v0.1', 'claim']);
});
