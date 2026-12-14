import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { ownedSpawn } from "../../scripts/e2e/platform/process.mjs";

const adapter = new URL("../../src/diagnostics/outcome/bridge-adapter.js",import.meta.url);
const source = `
  import { writeSync } from "node:fs";
  import { createBridgeObserver } from ${JSON.stringify(adapter.href)};
  const [mode, operation] = process.argv.slice(1);
  const observer=createBridgeObserver({mode,output:line=>writeSync(1,line+"\\n")});
  await observer.observe("synthetic",async()=>{
    observer.event("BEFORE_CRASH",{},"WARN");
    if (operation==="close") return;
    process.send("ready");
    await new Promise(()=>setInterval(()=>{},1000));
  });
`;

async function invoke(mode,operation) {
  const child=ownedSpawn(["--input-type=module","--eval",source,mode,operation],{ipc:true});
  const closed=once(child,"close");
  // A failure on spawn is handled by the active wait, even before close.
  void closed.catch(()=>{});
  let stdout="", stderr="";
  child.stdout.setEncoding("utf8").on("data",chunk=>{ stdout+=chunk; });
  child.stderr.setEncoding("utf8").on("data",chunk=>{ stderr+=chunk; });
  try {
    if (operation==="kill") {
      const waiter=new AbortController();
      try {
        const ready=once(child,"message",{signal:waiter.signal});
        const deadline=AbortSignal.timeout(10000);
        const timeout=once(deadline,"abort",{signal:waiter.signal}).then(()=>assert.fail("Child did not reach the crash boundary"));
        const [message]=await Promise.race([ready,closed.then(()=>assert.fail(stderr||"Child closed before the crash boundary")),timeout]);
        assert.equal(message,"ready");
        assert.equal(child.kill("SIGKILL"),true);
      } finally { waiter.abort(); }
    }
    const [code,signal]=await closed;
    return {stdout,code,signal,stderr};
  } finally {
    if (child.exitCode===null && child.signalCode===null) child.kill("SIGKILL");
    await closed.catch(()=>{});
  }
}

test("with no journal DEBUG reached stdout before forced exit while RELEASE lost buffered lines", async t=>{
  for (const mode of ["DEBUG","RELEASE"]) {
    const normal=await invoke(mode,"close");
    assert.equal(normal.code,0,normal.stderr);
    assert.match(normal.stdout,/BEFORE_CRASH/);
    assert.match(normal.stdout,/journal_status=NOT_CONFIGURED/);
    const crashed=await invoke(mode,"kill");
    assert.equal(crashed.signal,"SIGKILL");
    assert.doesNotMatch(crashed.stdout,/BridgeRun종료/);
    if (mode==="DEBUG") assert.match(crashed.stdout,/BEFORE_CRASH/);
    else assert.equal(crashed.stdout,"");
    t.diagnostic(JSON.stringify({mode,signal:crashed.signal,normal:normal.stdout,crashed:crashed.stdout}));
  }
});
