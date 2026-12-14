import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function readRows(path) {
  const rows = readFileSync(path, 'utf8').trim().split(/\r?\n/u).map(line => JSON.parse(line));
  const index = new Map(rows.map(row => [row.id, row]));
  assert.equal(index.size, rows.length, 'duplicate IDs');
  return index;
}
const golden = readRows(new URL('./golden.jsonl', import.meta.url));
const ids = Object.entries({P:8,A:6,R:3,D:3,C:14}).flatMap(([p,n]) =>
  Array.from({length:n}, (_,i) => p + String(i+1).padStart(2,'0')));
assert.deepEqual([...golden.keys()].sort(), ids.sort());
for (const [id,{scenario,expect:e}] of golden) {
  assert.ok(scenario.trim() && e.ordered.length, id);
  assert.ok(e.ordered.every(t => /^[IWE]:[A-Z0-9_]+$/u.test(t)), id);
  assert.ok(['SUCCESS','PARTIAL','PENDING','FAIL'].includes(e.state), id);
  assert.ok(Number.isSafeInteger(e.open) && e.open >= 0 && (e.state !== 'PENDING' || e.open > 0), id);
  assert.ok(['ONE','DETAIL','FILTER','STREAM'].includes(e.release), id);
  assert.equal(e.level, e.state === 'SUCCESS' ? 'INFO' :
    e.state === 'FAIL' && e.ordered.some(t=>t.startsWith('E:')) && e.kind !== 'DOMAIN' ? 'ERROR' : 'WARN', id);
  assert.equal(e.state === 'FAIL', ['FILTER','STREAM'].includes(e.release), id);
  if (e.release === 'ONE') assert.ok(e.ordered.every(t=>t.startsWith('I:')),id);
}
function compare(id, actual) {
  const {ordered, ...expected} = golden.get(id).expect;
  for (const [key,value] of Object.entries({...expected,apply:0,summaryCount:1})) {
    assert.deepEqual(actual[key], value, id+' '+key);
  }
  assert.ok(Array.isArray(actual.events),id);
  let pos = 0;
  for (const token of actual.events) {
    assert.match(token,/^[IWE]:[A-Z0-9_]+$/u);
    if (token === ordered[pos]) pos++;
  }
  assert.equal(pos,ordered.length,id+' missing or out of order '+ordered[pos]);
  assert.deepEqual(actual.events.filter(t=>t.startsWith('E:')),ordered.filter(t=>t.startsWith('E:')),id+' errors');
  if (expected.release === 'ONE') assert.equal(actual.releaseLines,1,id);
  if (expected.release === 'FILTER') assert.equal(actual.releaseInfoDebug,0,id);
  if (expected.release === 'DETAIL') assert.equal(actual.missingDetail,0,id);
}
if (process.argv[2] === '--self-test') {
  const sample = { ...golden.get('D01').expect, events:['I:DIFF','I:COLLECTED','E:FINGERPRINT','E:SAVE','E:JUDGE'],
    apply:0,summaryCount:1,releaseInfoDebug:0 };
  compare('D01',sample);
  for (const bad of [{ack:1},{events:sample.events.slice(1)},{events:sample.events.toReversed()},
    {events:[...sample.events,'E:OTHER']},{summaryCount:2},{releaseInfoDebug:1},{releaseLines:5}]) {
    assert.throws(()=>compare('D01',{...sample,...bad}),assert.AssertionError);
  }
  console.log('Comparator self-test only: 7 mutations rejected');
} else if (process.argv[2]) {
  const actual = readRows(process.argv[2]);
  assert.deepEqual([...actual.keys()].sort(),ids);
  for (const [id,row] of actual) compare(id,row);
  console.log('Matched normalized observations:',actual.size);
} else {
  console.log('Validated fixture structure only:',golden.size);
}
