#!/usr/bin/env node
// Prints one version's section of packages/cli/CHANGELOG.md, for the GitHub release.
//   node scripts/release-notes.js 0.3.0
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The text under "## <version>", up to the next "## ", or null when there is none. */
export function notesFor(changelog, version) {
  const parts = changelog.split(/^## /m).slice(1);
  const hit = parts.find(p => p.split(/\s/, 1)[0] === version);
  return hit ? hit.slice(hit.indexOf('\n') + 1).trim() || null : null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const version = process.argv[2];
  const notes = notesFor(readFileSync(new URL('../packages/cli/CHANGELOG.md', import.meta.url), 'utf8'), version);
  if (!notes) { console.error(`packages/cli/CHANGELOG.md has no "## ${version}" section. Add one before releasing.`); process.exitCode = 1; }
  else console.log(notes);
}
