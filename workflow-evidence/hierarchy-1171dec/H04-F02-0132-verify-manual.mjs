import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const sha = s => createHash('sha256').update(s).digest('hex');
const wire = fs.readFileSync(process.argv[2] || 'wire.txt','utf8');
assert.equal(sha(wire),'9d5c2944601d6f549727b6a2ee1073317957977d81e9c5dc3387229d023bfb38');
const url='https://chatgpt.com/';
const counts={};
const pattern=/^ |[\x60*]|^[-=]|<(?=[a-zA-Z/!])|\\(?=[!-/:-@\x5b-\x60{-~])|(?<!\w)_|_(?!\w)/gm;
const project=text=>text.replace(pattern,c=>{
 counts[c]=(counts[c]||0)+1;
 return c===' '?'&#x20;':'\\'+c;
}).replaceAll(url,'['+url+']('+url+')');
const rendered=project(wire);
const lines=wire.split('\n');
const changed=rendered.split('\n').filter((v,i)=>v!==lines[i]).length;
console.log({counts,changed,bytes:Buffer.byteLength(rendered),sha256:sha(rendered)});
assert.equal(changed,2637);
assert.equal(Buffer.byteLength(rendered),146930);
assert.equal(sha(rendered),'977c2d0d047a3f4e3a2706f0698caa197b121960b65c732fc541b37c923cb571');
// A collision in this hypothesis, not a claim about how ChatGPT treats literal entities.
assert.equal(project(' x'),project('&#x20;x'));
assert.equal(project(' x'),'&#x20;x');
for (const altered of [wire+' ',wire.slice(1),wire.replace('*','!')]) {
 assert.notEqual(sha(project(altered)),sha(rendered));
}
console.log('Three mutations distinguished. Leading space vs literal entity collides.');
