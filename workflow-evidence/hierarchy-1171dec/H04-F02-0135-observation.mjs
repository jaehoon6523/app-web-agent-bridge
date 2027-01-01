// Offline only. Run from the repository root. No live prompts or browser access.
import {execFileSync} from "node:child_process";
import vm from "node:vm";
import assert from "node:assert/strict";
const read = file => execFileSync("git", ["show", "2c9692d:" + file], {encoding:"utf8"});
const manifest = JSON.parse(read("extension/manifest.json"));
assert.equal(manifest.version, "0.2.135");
const files = manifest.content_scripts[0].js.map(file => [file, read("extension/" + file)
  .replace("return await waitForAssistantResponse({", "stats.wait++; return await waitForAssistantResponse({")
  .replace("const receipt = await captureDecision({", "stats.capture++; const receipt = await captureDecision({")]);
const source = read("tests/content-lifecycle.test.js");
const fixture = source.slice(source.indexOf("function contentWorld"), source.indexOf("\n}",source.indexOf("async function rootTurn"))+2)
  .replace("vm.createContext({ URL", "vm.createContext({ stats, URL")
  .replace("readMessages: () => clicks ?", "readMessages: () => clicks && ++stats.pairs ?");
assert.ok(fixture.includes("role: 'assistant'"));
for (const exact of [true,false]) {
  const stats = {pairs:0,copy:0,wait:0,capture:0};
  const rootTurn = new Function("vm","manifest","scripts","assert","stats",fixture+"\nreturn rootTurn")(vm,manifest,files,assert,stats);
  const prompt="use `x`", leaf=textContent=>({nodeType:3,textContent});
  const inlineBody={textContent:"use x",innerText:"use x",childNodes:[leaf("use "),
    {nodeType:1,tagName:"CODE",textContent:"x",childNodes:[leaf("x")]}]};
  const result=await rootTurn({plainText:true,prompt,inlineBody,queryCopy:async (message,context)=>{
    stats.copy++;
    assert.equal(message.payload.userMessageId,"user");
    const fp=await context.WebBridgeResponseText.utf8Fingerprint(exact ? prompt : "use \\`x\\`");
    return {status:"CAPTURED",userMessageId:"user",...fp};
  }});
  console.log({exact,...stats,ok:result.ok,code:result.code});
  assert.ok(stats.pairs>0);
  assert.equal(stats.copy,1);
  assert.equal(result.ok,exact);
  assert.equal(stats.wait,Number(exact));
  assert.equal(stats.capture,Number(exact));
  if (!exact) {
    assert.equal(result.code,"PLAIN_PROMPT_MISMATCH");
  }
}
