import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";

const source = readFileSync(new URL("../extension/runtime/response-text.js",import.meta.url),"utf8");
const key = provider => "bridge.responseBody."+provider;
const gate = () => {
  let release;
  const promise = new Promise(resolve=>{release=resolve;});
  return {promise,release};
};

function fixture({get, set}={}) {
  const data = {}, calls = [];
  let listener;
  const providers = ["FIRST_WEB","SECOND_WEB"];
  const runtime = {id:"extension",getURL:path=>"ext://"+path,onMessage:{addListener(fn){listener=fn;}}};
  const storage = {
    async get(name) {
      calls.push(["get",name]);
      const snapshot = structuredClone(data[name]);
      if (get) await get(name, data);
      return {[name]:snapshot};
    },
    async set(patch) {
      calls.push(["set",Object.keys(patch)[0]]);
      if (set) await set(patch, data);
      Object.assign(data,structuredClone(patch));
    },
  };
  const context = vm.createContext({crypto:globalThis.crypto,TextEncoder,setTimeout,clearTimeout});
  vm.runInContext(source,context);
  context.WebBridgeResponseText.installResponseWriter({runtime,storage:{local:storage}},target=>{
    const name = target.provider ?? providers.find(p=>target.conversationUrl==="https://"+p.toLowerCase()+".test/");
    return providers.includes(name) ? {provider:name} : null;
  });
  const send = (provider, attempt, extra={})=>new Promise(resolve=>{
    const url = "https://"+provider.toLowerCase()+".test/";
    listener({type:"response.failure",provider,attempt,stage:"ASSOCIATION",code:"TIMEOUT",...extra},
      {id:"extension",url:extra.type==="response.approve"?"ext://popup.html":url,frameId:0,tab:{id:1}},resolve);
  });
  const attempts = provider=>(data[key(provider)]?.recoveryAttempts ?? []).map(r=>r.requestId);
  return {data,calls,send,attempts};
}

test("a timed-out read releases its provider lane and a late read cannot write",{timeout:4000},async()=>{
  const late=gate(), started=gate();
  let first=true;
  const f=fixture({get:async name=>{
    if(name===key("FIRST_WEB")&&first){first=false;started.release();await late.promise;}
  }});
  const old=f.send("FIRST_WEB","stalled");
  await started.promise;
  const next=f.send("FIRST_WEB","next");
  assert.equal((await f.send("SECOND_WEB","independent")).ok,true);
  assert.deepEqual(f.attempts("SECOND_WEB"),["independent"]);
  assert.equal((await old).ok,false);
  assert.equal((await next).ok,true);
  late.release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(f.attempts("FIRST_WEB"),["next"]);
  assert.equal(f.calls.filter(([verb,name])=>verb==="set"&&name===key("FIRST_WEB")).length,1);
});

test("a delayed write retains its provider lane until it settles, preventing a stale overwrite",{timeout:4000},async()=>{
  const late=gate(), started=gate();
  let first=true;
  const f=fixture({set:async patch=>{
    if(key("FIRST_WEB") in patch&&first){first=false;started.release();await late.promise;}
  }});
  const old=f.send("FIRST_WEB","old");
  await started.promise;
  const next=f.send("FIRST_WEB","new");
  assert.equal((await f.send("SECOND_WEB","independent")).ok,true);
  assert.equal((await old).ok,false);
  assert.equal(f.calls.filter(([verb,name])=>verb==="set"&&name===key("FIRST_WEB")).length,1);
  assert.deepEqual(f.attempts("FIRST_WEB"),[]);
  late.release();
  assert.equal((await next).ok,true);
  assert.deepEqual(f.attempts("FIRST_WEB"),["old","new"]);
});

test("a permanently pending write bounds queued replies and expired requests never run later",{timeout:5000},async()=>{
  const late=gate(), started=gate();
  let first=true;
  const f=fixture({set:async patch=>{
    if(key("FIRST_WEB") in patch&&first){first=false;started.release();await late.promise;}
  }});
  const old=f.send("FIRST_WEB","old");
  await started.promise;
  const queued=f.send("FIRST_WEB","expired");
  assert.equal((await f.send("SECOND_WEB","independent")).ok,true);
  assert.equal((await old).ok,false);
  assert.equal((await queued).ok,false);
  assert.equal(f.calls.filter(([verb,name])=>verb==="get"&&name===key("FIRST_WEB")).length,1);
  late.release();
  assert.equal((await f.send("FIRST_WEB","recovered")).ok,true);
  assert.deepEqual(f.attempts("FIRST_WEB"),["old","recovered"]);
});

test("failed writes release their lane and normal same-provider requests remain serialized",async()=>{
  let first=true;
  const f=fixture({set:async patch=>{
    if(key("FIRST_WEB") in patch&&first){first=false;throw new Error("write rejected");}
  }});
  const result=await Promise.all(["failed","one","two"].map(attempt=>f.send("FIRST_WEB",attempt)));
  assert.deepEqual(result.map(r=>r.ok),[false,true,true]);
  assert.deepEqual(f.attempts("FIRST_WEB"),["one","two"]);
});

test("an issued write reports UNCONFIRMED until storage settles, while a later verified write is PERSISTED",{timeout:4000},async()=>{
  const late=gate(), started=gate();
  let first=true;
  const f=fixture({set:async patch=>{
    if(key("FIRST_WEB") in patch&&first){first=false;started.release();await late.promise;}
  }});
  const original=f.send("FIRST_WEB","possibly-committed");
  await started.promise;
  const result=await original;
  assert.equal(result.ok,false);
  assert.equal(result.status,"UNCONFIRMED");
  late.release();
  const next=await f.send("FIRST_WEB","confirmed");
  assert.equal(next.status,"PERSISTED");
  assert.equal(next.ok,true);
  assert.deepEqual(f.attempts("FIRST_WEB"),["possibly-committed","confirmed"]);
});

test("a late read is a confirmed failure because no write was issued",{timeout:4000},async()=>{
  const late=gate(),started=gate();
  const f=fixture({get:async name=>{if(name===key("FIRST_WEB")){started.release();await late.promise;}}});
  const first=f.send("FIRST_WEB","timed-out");
  await started.promise;
  const result=await first;
  assert.equal(result.status,"FAILED");
  assert.equal(result.ok,false);
  late.release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.calls.filter(([verb])=>verb==="set").length,0);
});

test("queued expiry and explicit write rejection report FAILED without mislabeling the outstanding write",{timeout:5000},async()=>{
  const late=gate(),started=gate();
  let first=true;
  const f=fixture({set:async patch=>{
    if(key("FIRST_WEB") in patch&&first){first=false;started.release();await late.promise;throw new Error("rejected");}
    if(key("SECOND_WEB") in patch) throw new Error("rejected");
  }});
  const writing=f.send("FIRST_WEB","unconfirmed");
  await started.promise;
  const queued=f.send("FIRST_WEB","never-started");
  const failed=await f.send("SECOND_WEB","rejected");
  assert.equal(failed.status,"FAILED");
  assert.equal((await writing).status,"UNCONFIRMED");
  assert.equal((await queued).status,"FAILED");
  late.release();
  assert.equal((await f.send("FIRST_WEB","recovered")).status,"PERSISTED");
  assert.deepEqual(f.attempts("FIRST_WEB"),["recovered"]);
});
