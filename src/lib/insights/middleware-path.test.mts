import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('only the insights ingest path is exempt from auth middleware', () => {
  const source = readFileSync(resolve('src/middleware.ts'), 'utf8');
  assert.match(source, /pathname === '\/api\/insights\/ingest'/);
  assert.equal(source.includes("pathname.startsWith('/api/insights')"), false);
});
