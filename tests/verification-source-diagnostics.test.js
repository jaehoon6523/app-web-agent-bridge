import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {git, sourceManifest, assertSourceManifest, compareSourceManifests} from '../scripts/verification-source.mjs';

test('manifest diagnostics identify added, removed and changed paths with bounded output', () => {
  const expected = {sha256:'old',files:[{path:'a',sha256:'1'},{path:'b',sha256:'2'}]};
  const actual = {sha256:'new',files:[{path:'a',sha256:'3'},{path:'c',sha256:'4'}]};
  const result = compareSourceManifests(expected, actual, 2);
  assert.equal(result.differenceCount, 3);
  assert.equal(result.truncated, true);
  assert.deepEqual(result.differences.map(item => item.kind), ['CHANGED','REMOVED']);
  assert.equal(compareSourceManifests(expected, actual).differences[2].kind, 'ADDED');
});

test('manifest mismatch preserves error code and identifies the checkout boundary', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-manifest-diagnostic-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  git(root, ['init','-q']);
  fs.writeFileSync(path.join(root, 'example.txt'), 'before');
  const expected = sourceManifest(root);
  fs.writeFileSync(path.join(root, 'example.txt'), 'after');
  assert.throws(() => assertSourceManifest(root, expected, 'checkout-after-copy'), error => {
    assert.equal(error.message, 'SOURCE_MANIFEST_MISMATCH');
    assert.equal(error.diagnostic.boundary, 'checkout-after-copy');
    assert.equal(error.diagnostic.differences[0].path, 'example.txt');
    assert.equal(error.diagnostic.differences[0].kind, 'CHANGED');
    return true;
  });
});
