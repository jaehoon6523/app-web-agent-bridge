import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source=execFileSync('git',['show','1171dec:src/orchestration/plain-worker-loop.js'],{encoding:'utf8'});
const line=source.split(/\r?\n/u).find(x=>x.includes('const objective = original.sent.split('));
assert.ok(line);
const expression=line.trim().slice('const objective = '.length).replace(/;$/u,'');
const recover=new Function('original','return '+expression);
const marker='\n\n이 요구사항을 할당된 작업 공간에서 직접 수행해.';
const wrap=objective=>({sent:'\n사용자 요구사항 원문:\n'+objective+marker});
assert.equal(recover(wrap('ordinary objective')),'ordinary objective');
const objective='first'+marker+' remaining requirement';
assert.equal(recover(wrap(objective)),'first');
console.log(JSON.stringify({scope:'fixed recovery expression with synthetic objective',ordinary:true,
  embeddedDelimiterTruncates:true},null,2));
