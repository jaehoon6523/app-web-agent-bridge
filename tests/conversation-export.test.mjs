import test from 'node:test';
import assert from 'node:assert/strict';
import {exportDocuments,splitText,zipDocuments} from '../public/conversation-export.js';

test('split at valid UTF-8 boundaries, including non-BMP characters, without loss',()=>{
  for(const text of ['가'.repeat(33333)+'😊끝','a'.repeat(100000),'x'.repeat(81000)+'\n'+'가'.repeat(80000)]){
    const chunks=[...splitText(new TextEncoder().encode(text))];
    assert.ok(chunks.every(c=>c.length>0&&c.length<=100000));
    assert.equal(chunks.map(c=>new TextDecoder('utf8',{fatal:true}).decode(c)).join(''),text);
  }
});

test('combine small records within projects only, retain empty runs and reject wrong IDs',async()=>{
  const rows=['A/x','B/x','A/x',''].map((project,i)=>({project,runId:String(i)}));
  const read=runId=>({runId,messages:[],events:[]});
  const files=await exportDocuments(rows,read);
  assert.equal(files.length,3);
  assert.equal(new Set(files.map(f=>f.name)).size,3);
  assert.match(new TextDecoder().decode(files[0].bytes),/==== 0 ====[\s\S]*==== 2 ====/);
  assert.ok(zipDocuments(files).size>0);
  await assert.rejects(exportDocuments(rows,()=>read('wrong')),/EXPORT_ID_MISMATCH/);
});
