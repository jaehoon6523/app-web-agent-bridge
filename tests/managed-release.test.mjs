import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { EventEmitter } from "node:events";
import { stageProviderCatalog } from "./helpers/catalog-stage.mjs";
import { reloadExtension } from "../src/runtime/web/live-update.js";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(),"managed-release-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  stageProviderCatalog(cwd);
  const file = path => join(cwd,path);
  const sync = (...args) => execFileSync(process.execPath,["scripts/sync-provider-catalog.mjs",...args],
    {cwd,stdio:"pipe",windowsHide:true});
  const published = () => JSON.parse(readFileSync(file("scripts/managed-release.json"),"utf8"));
  sync("--write","--publish");
  return {cwd,file,sync,published};
}

test("publishing requires explicit intent and validation rejects stale and partial builds",t=>{
  const {file,sync,published} = fixture(t);
  const before = published();
  appendFileSync(file("extension/content.js"),"\n// staged\n");
  assert.throws(()=>sync("--check-published"),/differs/);
  sync("--write");
  assert.deepEqual(published(),before);
  assert.throws(()=>sync("--check-published"),/Unpublished/);
  sync("--write","--publish");
  sync("--check-published");
  assert.equal(published().version,before.version);
  assert.notEqual(published().buildId,before.buildId);
  sync("--write","--release=999.0.0");
  sync("--check-published");
  assert.equal(published().version,"999.0.0");
});

test("staging a new version cannot wake the running release watcher", t=>{
  const {sync,published,file}=fixture(t);
  const before=published();
  sync("--write","--release=999.0.1","--stage-only");
  assert.deepEqual(published(),before);
  assert.equal(JSON.parse(readFileSync(file("extension/manifest.json"))).version,"999.0.1");
  assert.throws(()=>sync("--check-published"),/Unpublished/);
  assert.throws(()=>sync("--write","--stage-only","--publish"),/Staging/);
  sync("--write","--publish");
  sync("--check-published");
  assert.equal(published().version,"999.0.1");
});

test("ordinary reconnect must also match the target build",async ()=>{
  let requestId;
  const bus = Object.assign(new EventEmitter(),{authenticated:true,send(message){requestId=message.requestId;}});
  const result = reloadExtension(bus,{bootId:"old"},"1.0",{expectedBuildId:"wanted"});
  bus.emit("message",{type:"extension.reload.result",requestId,payload:{status:"READY"}});
  bus.emit("message",{type:"extension.hello",payload:{version:"1.0",bootId:"new",buildId:"other"}});
  await assert.rejects(result,/different build/);
});

// Fork the real launcher and use a disposable IPC server. Only shorten the polling interval.
for (const scenario of ["busy","failed","boot","unconfirmed","exact","published"]) {
  test("managed same-version publication / "+scenario,t=>{
    const {cwd,file,published} = fixture(t);
    copyFileSync(new URL("../scripts/start-live.mjs",import.meta.url),file("scripts/start-live.mjs"));
    writeFileSync(file("src/server.js"),`
      const fs=require("node:fs"), target=JSON.parse(fs.readFileSync("scripts/managed-release.json"));
      const scenario=process.env.SCENARIO;
      let count=0;
      const restarted=fs.existsSync("restarted");
      setTimeout(()=>process.exit(2),8000).unref();
      process.on("message",m=>{
        if(m.type==="bridge.release"){
          const exact=scenario==="exact"||scenario==="published"||restarted;
          process.send({type:"bridge.release.status",serverProcessId:process.pid,runtimeReady:true,
            serverVersion:process.env.BRIDGE_MANAGED_RELEASE,extensionVersion:target.version,
            extensionBuildId:exact?target.buildId:"build-"+"0".repeat(64),
            extensionBootId:restarted?(scenario==="boot"?"wrong":"new"):"old"});
          if(scenario==="published"&&!restarted&&!fs.existsSync("updated")){
            fs.writeFileSync("updated","1");
            setTimeout(()=>{
              fs.appendFileSync("extension/content.js","// new release");
              require("node:child_process").execFileSync(process.execPath,["scripts/sync-provider-catalog.mjs","--write","--publish"]);
            },500);
          }else if(restarted||scenario==="exact"||scenario==="failed"&&count) setTimeout(()=>process.disconnect(),500);
        }
        if(m.type!=="bridge.update")return;
        if(scenario==="published") Object.assign(target,JSON.parse(fs.readFileSync("scripts/managed-release.json")));
        if(m.expectedParkedBuildId!==target.buildId||m.buildId!==target.buildId)process.exit(3);
        console.log("REQUEST",target.buildId);
        const reply={type:"bridge.update.result",version:m.version,buildId:m.buildId};
        count++;
        if(scenario==="busy"&&count===1)return process.send({...reply,status:"BUSY",reason:"WAIT"});
        if(scenario==="failed")return process.send({...reply,status:"FAILED",reason:"REFUSED"});
        fs.writeFileSync("restarted","1");
        process.send({...reply,status:"RELOADED",bootId:"new",parkedDeliveriesVerified:scenario!=="unconfirmed"},
          ()=>process.disconnect());
      });
    `);
    const source = readFileSync(file("scripts/start-live.mjs"),"utf8");
    writeFileSync(file("scripts/start-live.mjs"),source.replace("delay = 5000","delay = 30"));
    const output = execFileSync(process.execPath,["scripts/start-live.mjs"],{cwd,encoding:"utf8",
      timeout:20000,windowsHide:true,env:{...process.env,SCENARIO:scenario,BRIDGE_PRESERVE_PENDING_DELIVERIES:"1"}});
    assert.equal(output.split("REQUEST "+published().buildId).length-1,
      scenario==="busy"?2:scenario==="exact"?0:1,output);
    assert.equal(output.includes('"status":"VERIFIED"'),["exact","busy","published"].includes(scenario),output);
    if(scenario==="published") assert.equal(output.split('"status":"VERIFIED"').length-1,2,output);
    if(scenario==="boot")assert.match(output,/BOOT_MISMATCH/);
    if(scenario==="failed")assert.match(output,/RELOAD_ALREADY_ATTEMPTED/);
    if(scenario==="unconfirmed")assert.match(output,/RECONNECT_UNVERIFIED/);
  });
}
