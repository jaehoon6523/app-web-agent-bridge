import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const ctx = {};
vm.runInNewContext(readFileSync(new URL("../extension/runtime/diagnostic-projection.js",import.meta.url),"utf8"),ctx);
const {projectedError} = ctx.WebBridgeDiagnosticProjection;
function project(evidence) {
  return JSON.parse(JSON.stringify(projectedError({code:"COMPOSER_OR_SEND_CONTROL_CHANGED",evidence})));
}
test("projectedError keeps all supported dispatch checks",()=>{
  const failedChecks=["COMPOSER_REPLACED","COMPOSER_TEXT_CHANGED","SEND_CONTROL_REPLACED","SEND_CONTROL_DISABLED"];
  assert.deepEqual(project({stage:"SEND_CONTROL",failedChecks}).details,{stage:"SEND_CONTROL",failedChecks});
});
test("projection excludes arbitrary array strings and raw draft fields",()=>{
  const result=project({failedChecks:["user@example.org","COMPOSER_REPLACED","UNKNOWN_UPPERCASE"],draft:"private text"});
  assert.deepEqual(result.details,{failedChecks:["COMPOSER_REPLACED"]});
});
test("projection ignores array accessors and nested objects",()=>{
  const failures=[{text:"private"},"SEND_CONTROL_DISABLED"];
  Object.defineProperty(failures,"0",{get(){throw new Error("Do not evaluate");}});
  assert.deepEqual(project({failedChecks:failures}).details,{failedChecks:["SEND_CONTROL_DISABLED"]});
});
test("other object-array diagnostics still reject strings",()=>{
  assert.deepEqual(project({samples:["private",{width:10}]}).details,{samples:[null,{width:10}]});
});
test("failure arrays are bounded",()=>{
  assert.equal(project({failedChecks:Array(100).fill("COMPOSER_REPLACED")}).details.failedChecks.length,32);
});

test("response timeout projects bounded message counts without response text",()=>{
  const result=project({stage:"RESPONSE_COMPLETION",responseObservation:{
    observedMessageCount:3,observedUserMessageCount:1,observedAssistantMessageCount:1,
    observedAssistantNonemptyCount:1,associatedAssistantCount:0,associationStatus:"UNKNOWN",generating:false,
    conversationUrlKind:"CONVERSATION",pageStatus:"CLAUDE_ERROR_PAGE",composerPresent:true,composerEmpty:true,attachmentsPresent:false,
    assistantSelectorNodeCount:0,assistantSemanticNodeCount:0,messageAuthorRoleNodeCount:2,assistantLikeTestIdNodeCount:1,
    chatMessageTestIdNodeCount:2,messageTestIdNodeCount:2,messageIdentityNodeCount:1,alertNodeCount:1,
    rawText:"private response",
  }});
  assert.deepEqual(result.details,{stage:"RESPONSE_COMPLETION",responseObservation:{
    observedMessageCount:3,observedUserMessageCount:1,observedAssistantMessageCount:1,
    observedAssistantNonemptyCount:1,associatedAssistantCount:0,associationStatus:"UNKNOWN",generating:false,
    conversationUrlKind:"CONVERSATION",pageStatus:"CLAUDE_ERROR_PAGE",composerPresent:true,composerEmpty:true,attachmentsPresent:false,
    assistantSelectorNodeCount:0,assistantSemanticNodeCount:0,messageAuthorRoleNodeCount:2,assistantLikeTestIdNodeCount:1,
    chatMessageTestIdNodeCount:2,messageTestIdNodeCount:2,messageIdentityNodeCount:1,alertNodeCount:1,
  }});
});
