import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {existingNightlyRuns} from '../scripts/nightly-existing.mjs';

function fixture(t, runs) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'nightly-existing-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  for (const [name,run] of Object.entries(runs)) {
    fs.mkdirSync(path.join(root,name));
    fs.writeFileSync(path.join(root,name,'run.json'),JSON.stringify(run));
  }
  return flow => existingNightlyRuns(root,flow).sort();
}

test('F10 evidence and role text mentioning F11 do not reserve F11', t => {
  const find = fixture(t,{'plain-query-a':{question:'H03-F10 cross review',evidence:'H03-F11',
    roles:{CRITIC:{text:'H03-F11'},JUDGE:{response:'H03-F12'}}}});
  assert.deepEqual(find('H03-F11'),[]);
  assert.deepEqual(find('H03-F12'),[]);
  assert.deepEqual(find('H03-F10'),['plain-query-a']);
});
test('the exact Query opening still blocks duplicates, not longer or embedded tokens', t => {
  const find = fixture(t,{'plain-query-a':{question:'H03-F11 cross review'},
    'plain-query-b':{question:'H03-F110 cross review'},'plain-query-c':{question:'compare H03-F11'}});
  assert.deepEqual(find('H03-F11'),['plain-query-a']);
});
test('Worker input paths identify the owner on Windows and POSIX', t => {
  const find = fixture(t,{'plain-worker-a':{objective:'Copy from C:\\nightly\\H03-F11\\review-input.txt. Do not edit.'},
    'plain-worker-b':{objective:'Copy from /tmp/nightly/H03-F11/review-input.txt'},
    'plain-worker-c':{objective:'Copy from /tmp/nightly/H03-F10/review-input.txt. See H03-F11.'}});
  assert.deepEqual(find('H03-F11'),['plain-worker-a','plain-worker-b']);
});
