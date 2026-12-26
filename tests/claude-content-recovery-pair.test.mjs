import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { createHash, webcrypto } from "node:crypto";

const read=file=>fs.readFileSync(new URL(`../extension/${file}`,import.meta.url),"utf8");
class FakeElement {
  constructor(text,attributes={},order=0){this.textContent=text;this.innerText=text;this.attributes=attributes;this.order=order;
    this.parentElement=null;this.isConnected=true;this.tagName="DIV";}
  getAttribute(name){return this.attributes[name]??null;}
  closest(selector){for(let node=this;node;node=node.parentElement){
    if(selector==='article'&&node.tagName==="ARTICLE")return node;
    if(selector==='[data-message-id]'&&node.getAttribute("data-message-id"))return node;
    if(selector==='[data-message-uuid]'&&node.getAttribute("data-message-uuid"))return node;
    if(selector==='pre,code,[hidden],[aria-hidden=true]'&&node.hidden)return node;
  }return null;}
  querySelector(){return null;}
  querySelectorAll(){return [];}
  matches(){return false;}
  contains(other){for(let node=other;node;node=node.parentElement)if(node===this)return true;return false;}
  compareDocumentPosition(other){return this.order<other.order?4:this.order>other.order?2:0;}
  getBoundingClientRect(){return {width:200,height:40};}
}
class FakeArticle extends FakeElement {constructor(text,order){super(text,{role:"article"},order);this.tagName="ARTICLE";}}

function loadContent({duplicateUser=false}={}){
  const expectedBody="Synthetic prompt bound to the seventh recovery attempt.";
  const userArticle=new FakeArticle(expectedBody,1),user=new FakeElement(expectedBody,{"data-testid":"user-message"},1);
  user.parentElement=userArticle;
  const assistantArticle=new FakeArticle("BRIDGE_OK_observed_response",2);
  const assistant=new FakeElement("BRIDGE_OK_observed_response",{"data-testid":"assistant-message"},2);
  assistant.parentElement=assistantArticle;
  const status=new FakeElement("Claude가 응답을 완료했습니다",{role:"status"},3);
  const nodes=new Map([
    ['[data-testid="user-message"]',duplicateUser?[user,new FakeElement(expectedBody,{"data-testid":"user-message"},4)]:[user]],
    ['[data-testid="human-message"]',[]],['[data-user-message-bubble="true"]',[]],
    ['[data-testid="assistant-message"]',[assistant]],['.font-claude-response',[]],
    ['[data-testid="chat-message-content"]',[]],['[data-testid="ai-message"]',[]],
    ['.font-claude-message',[]],['[data-message-author-role]',[]],['[role="status"]',[status]],
  ]);
  const document={title:"Synthetic recovery conversation",body:{innerText:""},documentElement:{outerHTML:""},
    querySelectorAll(selector){return nodes.get(selector)??[];},querySelector(){return null;}};
  let listener;
  const location={href:"https://claude.ai/chat/synthetic-conversation"};
  const context={URL,WeakMap,Map,Object,TypeError,console,crypto:{subtle:webcrypto.subtle,randomUUID:()=>"new-content-script-document"},
    HTMLElement:FakeElement,getComputedStyle:()=>({visibility:"visible",display:"block"}),document,location,
    window:null,chrome:{runtime:{getManifest:()=>({version:"test"}),onMessage:{addListener:fn=>{listener=fn;}}}},
    setTimeout,clearTimeout,DOMException,TextEncoder,Buffer,Date,Promise,MutationObserver:class{observe(){} disconnect(){}}};
  context.window=context;context.top=context;context.globalThis=context;
  const sources=["runtime/page-sdk.js","runtime/provider-definitions.js","runtime/page-provider-registry.js","runtime/response-text.js","runtime/assistant-response.js",
    "runtime/diagnostic-projection.js","runtime/providers/claude-page.js","content.js"];
  for(const source of sources)vm.runInNewContext(read(source),context,{filename:source});
  assert.equal(typeof listener,"function");
  return {listener,expectedBody,context};
}

test("actual Claude provider and content script rebind DOCUMENT_LOCAL using one exact prompt and adjacent completed response",async()=>{
  const {listener,expectedBody,context}=loadContent();
  const reply=await new Promise(resolve=>listener({type:"agent.provider-recovery-pair",payload:{expectedUrl:"https://claude.ai/chat/synthetic-conversation",
    expectedConversationId:"synthetic-conversation",expectedDocumentId:"new-content-script-document",expectedFrameId:0,
    userMessageId:"claude-dom:1",userMessageIdentity:{id:"claude-dom:1",kind:"DOCUMENT_LOCAL",provider:"CLAUDE_WEB",
      contentScriptInstanceId:"previous-content-script-document",matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"},
    expectedUserBodySha256:sha256(expectedBody),expectedUserBodyUtf8Bytes:Buffer.byteLength(expectedBody),
    allowDocumentLocalRebind:true}}, {}, resolve));
  const provider=context.WebBridgePageProviders.provider("CLAUDE_WEB");
  assert.equal(reply.ok,true,JSON.stringify({reply,messages:provider.readMessages().map(({id,role,text,identity})=>({id,role,text,identity})),
    generation:provider.detectGeneration(),completion:provider.assistantCompletion(provider.readMessages()[1]?.element)}));
  assert.notEqual(reply.userMessageIdentity.contentScriptInstanceId,"previous-content-script-document");
  assert.equal(reply.userMessageIdentity.contentScriptInstanceId,"new-content-script-document");
  assert.equal(reply.identityVerifiedBy,"REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT");
  assert.equal(reply.association,"DIRECT_DOM_ORDER");
  assert.equal(reply.messageCount,2);
});

test("actual content script rejects a reused DOCUMENT_LOCAL ID when the prompt is not unique",async()=>{
  const {listener,expectedBody}=loadContent({duplicateUser:true});
  const reply=await new Promise(resolve=>listener({type:"agent.provider-recovery-pair",payload:{expectedUrl:"https://claude.ai/chat/synthetic-conversation",
    expectedConversationId:"synthetic-conversation",expectedDocumentId:"new-content-script-document",expectedFrameId:0,
    userMessageId:"claude-dom:1",userMessageIdentity:{id:"claude-dom:1",kind:"DOCUMENT_LOCAL",provider:"CLAUDE_WEB",
      contentScriptInstanceId:"previous-content-script-document",matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"},
    expectedUserBodySha256:sha256(expectedBody),expectedUserBodyUtf8Bytes:Buffer.byteLength(expectedBody),
    allowDocumentLocalRebind:true}}, {}, resolve));
  assert.equal(reply.ok,false);
  assert.equal(reply.code,"DELIVERY_RECOVERY_UNCONFIRMED");
});

function sha256(value){return createHash("sha256").update(value).digest("hex");}
