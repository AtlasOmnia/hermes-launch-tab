import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// The Hermes desktop "install from GitHub" path loads desktop/plugin.js; it must be the built bundle, byte for byte.
test('desktop/plugin.js is the committed build of dist/plugin.js and the only file in desktop/',()=>{
  assert.deepEqual(readdirSync(new URL('../desktop/',import.meta.url)),['plugin.js']);
  assert.ok(readFileSync(new URL('../desktop/plugin.js',import.meta.url)).equals(readFileSync(new URL('../dist/plugin.js',import.meta.url))));
});
