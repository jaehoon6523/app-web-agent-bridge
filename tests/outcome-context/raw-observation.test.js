import test,{before} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { savedBrowserReceipt,validateRaw } from "./raw.js";
const root=fileURLToPath(new URL("../../",import.meta.url));
let evidenceRoot;
let rawDirectory;
const producerFiles=["tests/outcome-context/plain.test.js","tests/outcome-context/defects.test.js",
  "tests/outcome-context/core.test.js","tests/outcome-context/recovery.test.js"];
const producerModes={P03:["OFF","DEBUG","RELEASE"],P07:["OFF","DEBUG","RELEASE"],P01:["OFF","DEBUG","RELEASE"],P02:["OFF","DEBUG","RELEASE"],
  P04:["OFF","DEBUG","RELEASE"],P05:["OFF","DEBUG","RELEASE"],D01:["DEBUG","RELEASE"],
  C13:["DEBUG","RELEASE"],C14:["DEBUG","RELEASE"],R03:["OFF","DEBUG","RELEASE"]};
const producerIds=Object.keys(producerModes);
before(async t=>{
  evidenceRoot=fs.mkdtempSync(path.join(os.tmpdir(),"bridge-raw-observation-"));
  rawDirectory=path.join(evidenceRoot,"outcome-raw");
  t.after(()=>fs.rmSync(evidenceRoot,{recursive:true,force:true}));
  // A fresh directory is stronger evidence than deleting selected old outputs.
  fs.mkdirSync(rawDirectory);
  assert.deepEqual(fs.readdirSync(rawDirectory),[]);
  const args=["--experimental-sqlite","--test","--experimental-test-isolation=none",...producerFiles];
  const env={...process.env,BRIDGE_OUTCOME_RAW_DIR:rawDirectory};
  for(const name of ["NODE_TEST_CONTEXT","BRIDGE_TEST_RECEIPT","BRIDGE_TEST_RECEIPT_FD","BRIDGE_TEST_FILE",
    "BRIDGE_PRIVATE_RECOVERY_DIAGNOSTICS","BRIDGE_PRIVATE_RECOVERY_TEST_LOG","BRIDGE_TEST_RUN_ID","BRIDGE_TEST_SOURCE_SHA"])
    delete env[name];
  const child=spawn(process.execPath,args,{cwd:root,env,windowsHide:true,stdio:["ignore","pipe","pipe"]});
  let stdout="",stderr="";
  child.stdout.setEncoding("utf8").on("data",chunk=>{stdout+=chunk;});
  child.stderr.setEncoding("utf8").on("data",chunk=>{stderr+=chunk;});
  const {code,signal}=await new Promise((resolve,reject)=>{
    child.once("error",reject);
    child.once("close",(exitCode,exitSignal)=>resolve({code:exitCode,signal:exitSignal}));
  });
  assert.equal(signal,null,"Outcome raw producer process must close normally.\n"+stderr);
  assert.equal(code,0,"Outcome raw producer scenarios must pass.\n"+stdout+stderr);
  const expected=producerIds.flatMap(id=>producerModes[id].map(mode=>id+"-"+mode+".json"));
  const missing=expected
    .filter(name=>!fs.existsSync(path.join(rawDirectory,name)));
  assert.deepEqual(missing,[],"Actual scenarios must freshly produce every raw-observation input.");
  t.diagnostic(JSON.stringify({producerFiles,producerExitCode:code,rawDirectory,producedIds:producerIds,
    producedFiles:expected.length,producerStdoutBytes:Buffer.byteLength(stdout),producerStderrBytes:Buffer.byteLength(stderr)}));
});
for (const mode of ["OFF","DEBUG","RELEASE"]) {
  test("Judge receipt follows the saved response and owner in "+mode,()=>{
    const load=id=>JSON.parse(fs.readFileSync(path.join(rawDirectory,id+"-"+mode+".json"),"utf8"));
    const target=raw=>raw.calls.find(c=>c.name==="submit" && c.role==="JUDGE");
    const present=load("P03"), missing=load("P07");
    const submit=target(present);
    const saved=present.ledger.turns.find(t=>t.receipt==="RESPONSE_SAVED" && t.role==="JUDGE");
    assert.equal(savedBrowserReceipt(present.ledger,submit),true);
    assert.equal(savedBrowserReceipt(missing.ledger,target(missing)),false);
    const ledger=present.ledger;
    const absent=missing.ledger.turns.find(t=>t.receipt==="RESPONSE_SAVED");
    assert.notEqual(absent.turnId,saved.turnId);
    assert.equal(savedBrowserReceipt({...missing.ledger,turns:[saved]},target(missing)),null);
    assert.equal(savedBrowserReceipt({...ledger,turns:[absent]},submit),null);
    assert.equal(savedBrowserReceipt({...ledger,turns:[{...saved,browserDeliveryId:absent.turnId}]},submit),null);
    assert.equal(savedBrowserReceipt(ledger,{...submit,turnId:undefined}),null);
    assert.equal(savedBrowserReceipt(ledger,{...submit,conversation:undefined}),null);
    assert.equal(savedBrowserReceipt({...ledger,turns:[...ledger.turns].reverse()},submit),true);
    for (const changed of [{runId:"other"},{role:"CRITIC"},{turn:submit.turn+1},{session:"other"},
      {conversation:"other"},{browserTurn:submit.turn+1},{browserTurn:null},{runId:undefined}]) {
      const wrong={...saved,...changed};
      assert.equal(savedBrowserReceipt({...ledger,turns:[wrong]},submit),null);
    }
    assert.equal(savedBrowserReceipt({...ledger,turns:[saved,saved]},submit),null);
    assert.equal(savedBrowserReceipt({...ledger,runId:"other"},submit),null);
    assert.equal(savedBrowserReceipt({...ledger,turns:ledger.turns.filter(t=>t!==saved)},submit),null);
  });
}

function reject(id,name,change){
  test(id+" rejects "+name,()=>{
    const raw=JSON.parse(fs.readFileSync(path.join(rawDirectory,id+"-RELEASE.json"),"utf8"));
    validateRaw(raw);change(raw);assert.throws(()=>validateRaw(raw),assert.AssertionError);
  });
}
for(const id of ["P02","P05"])reject(id,"summary only",r=>r.lines=r.lines.slice(-1));
reject("P01","extra warning",r=>r.journal.splice(1,0,{...r.journal[0],level:"WARN"}));
reject("D01","grandchild",r=>{
  const root=r.journal.at(-1);
  root.values.cause_step_id=r.journal.find(e=>e.event==="지문생성실패").stepId;
});
reject("D01","info",r=>r.lines.unshift(r.lines[0].replace("ERROR","INFO")));
reject("D01","lost error",r=>r.lines.shift());
reject("D01","duplicate summary",r=>r.lines.push(r.lines.at(-1)));
reject("C13","foreign parent",r=>r.journal.find(e=>e.parentStepId).parentStepId="foreign");
reject("C13","duplicate seq",r=>r.journal.at(-1).seq=1);
reject("C14","secret",r=>r.lines[0]+=" SYNTHETIC_SECRET");
reject("C14","newline",r=>r.lines[0]+="\n");
for(const id of ["P04","R03"])reject(id,"ack",r=>r.calls.push({name:"ack"}));
