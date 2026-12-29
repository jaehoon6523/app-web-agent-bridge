import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {loadConfig} from '../../src/config.js';

const dir=path.dirname(fileURLToPath(import.meta.url)), c=loadConfig();
const sha=x=>createHash('sha256').update(x).digest('hex');
const state=JSON.parse(fs.readFileSync(path.join(dir,'H05-F02-live-state.json'),'utf8'));
const response=await fetch(new URL('/api/plain-sequential-query?runId='+state.crossRunId,c.baseUrl),{headers:{authorization:`Bearer ${c.dashboard.token}`},signal:AbortSignal.timeout(30000)});
if(!response.ok)throw Error(`HTTP ${response.status}`);
const run=(await response.json()).run, role=run.roles.CRITIC, review=role.promptReview;
if(!review?.expectedPath||!review?.observedPath)throw Error('No review paths');
const a=fs.readFileSync(review.expectedPath), b=fs.readFileSync(review.observedPath);
const aa=a.toString('utf8').split('\n'), bb=b.toString('utf8').split('\n');
let changed=0, escapedOnly=0, whitespaceOnly=0, other=0;
const differences=[];
const removedCodePoints={};
function edits(a,b){
  const n=a.length,m=b.length;
  if(n*m>2000000)return {limited:true};
  const t=Array.from({length:n+1},()=>new Uint16Array(m+1));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)t[i][j]=a[i]===b[j]?1+t[i+1][j+1]:Math.max(t[i+1][j],t[i][j+1]);
  const removed=[],added=[];let i=0,j=0;
  while(i<n||j<m){if(i<n&&j<m&&a[i]===b[j]){i++;j++;}
    else if(i<n&&(j===m||t[i+1][j]>=t[i][j+1]))removed.push(a[i++]);
    else added.push(b[j++]);}
  for(const x of removed)if(/[\\`*_{}\[\]()#+\-.!|>]/.test(x)){
    const k='U+'+x.codePointAt(0).toString(16).toUpperCase().padStart(4,'0');removedCodePoints[k]=(removedCodePoints[k]??0)+1;
  }
  const classify=s=>({whitespace:s.filter(x=>/\s/.test(x)).length,markdown:s.filter(x=>/[\\`*_{}\[\]()#+\-.!|>]/.test(x)).length,alphanumeric:s.filter(x=>/[\p{L}\p{N}]/u.test(x)).length,other:s.filter(x=>!/[\s\\`*_{}\[\]()#+\-.!|>\p{L}\p{N}]/u.test(x)).length});
  return {removed:classify(removed),added:classify(added)};
}
const unescape=s=>s.replace(/\\([\\`*_{}\[\]()#+\-.!|>])/g,'$1');
for(let i=0;i<Math.max(aa.length,bb.length);i++){
  const x=aa[i]??'', y=bb[i]??'';
  if(x===y)continue;
  changed++;
  differences.push({line:i+1,...edits(x,y)});
  if(unescape(x)===unescape(y))escapedOnly++;
  else if(x.replace(/\s/g,'')===y.replace(/\s/g,''))whitespaceOnly++;
  else other++;
}
const result={at:new Date().toISOString(),runId:state.crossRunId,status:run.status,criticState:role.state,criticTurnId:role.turnId,judgeState:run.roles.JUDGE.state,
  reviewStatus:review.status,reviewId:review.reviewId,source:review.source,expected:{path:review.expectedPath,bytes:a.length,sha256:sha(a),lines:aa.length},observed:{path:review.observedPath,bytes:b.length,sha256:sha(b),lines:bb.length},
  alignedLineComparison:{changed,escapedOnly,whitespaceOnly,other,removedCodePoints,differences},
  diagnosticEqualityIgnoringBackticks:a.toString('utf8').replace(/`/g,'')===b.toString('utf8').replace(/`/g,''),
  note:'Diagnostic comparison only. Removing Markdown characters does not authorize approval.',
  events:state.events.filter(e=>e.type.includes('CROSS')||e.type.includes('REBIN'))};
fs.writeFileSync(path.join(dir,'H05-F02-0138-prompt-review.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({status:result.status,changed,removedCodePoints}));
