// The pages stay quick to load: each preloads every module it imports (one round
// trip instead of a chain) and stays within a size budget. No server needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = new URL('../public/', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), 'utf8');
const PAGES = ['index.html', 'recorder.html', 'health.html',
  ...['worker', 'contractor', 'customer', 'supervisor'].map((role) => `${role}/index.html`)];
const BUDGET_KB = 62; // as sent, everything a first visit fetches; 13 KB of it is the heading font

const imports = (file) => [...read(file).matchAll(/^\s*import\s+(?:[^'"]*?from\s+)?['"](\.[^'"]+)['"]/gm)]
  .map((m) => path.posix.join(path.posix.dirname(file), m[1]));
const linked = (html, pattern) => [...html.matchAll(pattern)].map((m) => m[1].replace(/^\//, ''));

function needs(entry) {
  const seen = new Set();
  const walk = (file) => {
    for (const next of imports(file)) {
      if (!seen.has(next)) { seen.add(next); walk(next); }
    }
  };
  walk(entry);
  seen.delete(entry);
  return [...seen].sort();
}

for (const page of PAGES) {
  test(`${page} preloads its modules and is within ${BUDGET_KB} KB`, () => {
    const html = read(page);
    const [entry] = linked(html, /<script type="module" src="([^"]+)"/g);
    assert.deepEqual(linked(html, /<link rel="modulepreload" href="([^"]+)"/g), needs(entry));
    const files = [page, entry, ...needs(entry), ...linked(html, /<link rel="stylesheet" href="([^"]+)"/g)];
    if (html.includes('href="/text/en.json"')) files.push('text/en.json');
    // A font file is already compressed, so it counts at its full size.
    const fonts = linked(html, /<link rel="preload" href="([^"]+)" as="font"/g);
    const bytes = files.reduce((sum, f) => sum + zlib.gzipSync(read(f)).length, 0)
      + fonts.reduce((sum, f) => sum + fs.statSync(new URL(f, root)).size, 0);
    const kb = bytes / 1024;
    assert.ok(kb < BUDGET_KB, `${page} is ${kb.toFixed(1)} KB`);
  });
}
