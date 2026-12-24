import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notesFor } from '../release-notes.js';

const read = f => readFileSync(new URL(`../../packages/cli/${f}`, import.meta.url), 'utf8');

test('release notes: one version only, never a near match', () => {
  const log = '# Log\n\n## 0.3.10\n\nten\n\n## 0.3.1 (Dec 2026)\n\none\n\n## 0.3.0\n';
  assert.equal(notesFor(log, '0.3.1'), 'one');
  assert.equal(notesFor(log, '0.3.10'), 'ten');
  assert.equal(notesFor(log, '0.3.0'), null);
  assert.equal(notesFor(log, '9.9.9'), null);
});

test('the current CLI version has release notes, so merging it can release', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.ok(notesFor(read('CHANGELOG.md'), version), `add "## ${version}" to packages/cli/CHANGELOG.md`);
});
