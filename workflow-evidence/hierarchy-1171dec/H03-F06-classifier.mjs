import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = await fs.mkdtemp(path.join(os.tmpdir(),'todo-classifier-'));
try {
  await fs.writeFile(path.join(dir,'package.json'), '{"type":"module"}');
  for (const name of ['canonical-json.js','plain-todo-ledger.js']) {
    const bytes = execFileSync('git',['show',`1171dec:src/domain/${name}`]);
    await fs.writeFile(path.join(dir,name),bytes);
  }
  const {classifyLiveTodoApproval:classify} = await import(pathToFileURL(path.join(dir,'plain-todo-ledger.js')));
  const todo = {todoId:'T1',title:'Export report'};
  const cases = [
    ['T1 Export report is complete.','APPROVED'],
    ['T1 Export report is not complete.','NEEDS_WORK'],
    ['T2 Other task is complete.','INSUFFICIENT'],
    ['T1 Export report is complete. T1 Export report needs work.','INSUFFICIENT'],
    ['T1 Export report will be complete after the fix.','APPROVED'],
  ];
  for (const [answer,expected] of cases) assert.equal(classify(answer,todo),expected);
  console.log(JSON.stringify({scope:'fixed classifier, synthetic English answers',cases:cases.length,
    conditionalFutureClassified:'APPROVED',decisionWhenBothApproved:'RESOLVED'},null,2));
} finally { await fs.rm(dir,{recursive:true,force:true}); }
