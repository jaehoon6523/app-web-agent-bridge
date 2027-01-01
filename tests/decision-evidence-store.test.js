import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { installDecisionEvidenceStorage } from "../src/evidence/decision-evidence-store.js";

test("a retried capture ID returns the existing receipt and refuses changed response bytes",async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-evidence-test-"));
  const listeners=new Map(),receipts=[];
  const transport={on:(event,listener)=>listeners.set(event,listener),send:message=>{receipts.push(message);return true;}};
  let allowedRunId;
  installDecisionEvidenceStorage(transport,path.join(root,"data"),undefined,
    { allowPrepare: context => context?.runId === allowedRunId });
  const captureId="4100a57e-ef8a-4a80-a565-211b4f60364b";
  const record={captureId,runId:"plain_run_1",deliveryId:"plain_turn_1",documentId:"doc_1",capturedAt:1,
    phase:"COMPLETED",conversationId:"conversation_1",userMessageId:"user_1",assistantMessageId:"assistant_1",
    pageHtml:"<html></html>",extracted:"same response",bodyHtml:Array.from({length:194},(_,i)=>"<p>"+i+"</p>"),receivedDiff:{utf8Bytes:1,sha256:"a".repeat(64)}};
  const context={runId:record.runId,turnId:record.deliveryId,conversationId:record.conversationId,
    userMessageId:record.userMessageId,documentId:record.documentId,phase:record.phase};
  const transfer=async(value)=>{
    await listeners.get("message")({type:"extension.decision-evidence.prepare",requestId:captureId,payload:{context}});
    await listeners.get("message")({type:"extension.decision-evidence",requestId:captureId,payload:{index:0,final:true,chunk:JSON.stringify(value)}});
    return receipts.filter(item=>item.requestId===captureId).at(-1).payload;
  };
  try {
    const deferred=await transfer(record);
    assert.equal(deferred.status,"FAILED");
    assert.deepEqual(await fs.readdir(root),[]);
    assert.ok(receipts.some(item=>item.payload.code==="EVIDENCE_PRESERVATION_DEFERRED"));
    allowedRunId=record.runId;
    const first=await transfer(record);
    assert.equal(first.status,"PERSISTED");
    const retry=await transfer(record);
    assert.equal(retry.status,"PERSISTED");
    assert.equal(retry.persistedAt,first.persistedAt);
    assert.equal(retry.manifestSha256,first.manifestSha256);
    const conflict=await transfer({...record,extracted:"different response"});
    assert.equal(conflict.status,"FAILED");
    assert.equal(conflict.code,"EVIDENCE_CAPTURE_ID_CONFLICT");
    const captureDirs=[];
    for(const item of await fs.readdir(path.join(root,"data"),{withFileTypes:true})){
      if(item.isDirectory()) for(const child of await fs.readdir(path.join(root,"data",item.name))) if(child===captureId) {
        captureDirs.push(child);
        const dir=path.join(root,"data",item.name,child);
        assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,"body-fragments.json"),"utf8")),record.bodyHtml);
        assert.match(await fs.readFile(path.join(dir,"manifest.sha256"),"utf8"),/body-fragments\.json/);
      }
    }
    assert.equal(captureDirs.length,1);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
