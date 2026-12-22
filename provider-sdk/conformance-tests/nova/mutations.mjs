import {validate} from "../run.mjs";
import {fixture} from "./scenario.mjs";
import {fileURLToPath} from "node:url";
const dir=fileURLToPath(new URL("./nova-web/",import.meta.url));
const cases=[
 ["control","PASS",()=>{}],
 ["M01","SUBMIT_GUARD",p=>p.submitPrompt=async()=>{}],
 ["M02","STALE_PAIR",p=>{
   const read=p.readMessages;
   p.readMessages=()=>{const m=read();return m.length===3?[m[0],m[1],m[0]]:m};
 }],
 ["M03","EXTRACTION",p=>p.extractAssistantResponse=e=>e.querySelector("div[data-nova-body]").innerText+" copy sent"],
 ["M04","CONVERSATION",p=>{
   const read=p.readConversationIdentity;
   p.readConversationIdentity=()=>{
     const identity=read();
     return identity.conversationId ? {...identity,conversationId:"wrong"} : identity;
   };
 }],
 ["root identity","ROOT_IDENTITY",p=>{
   const read=p.readConversationIdentity;
   p.readConversationIdentity=()=>({...read(),conversationId:"wrong"});
 }],
 ["M05","DOCUMENT_CHANGED",(p,u,s,env)=>{
   s.capabilities.responseAccess="custom-or-dom-fallback";
   p.readResponseAccess=async m=>{await Promise.resolve();env.replaceDocument();return {text:m.text,accessMethod:"dom"}};
 }],
 ["M06","GENERATION_ACTIVE",p=>p.detectGeneration=()=>false],
 ["M07","MESSAGE_PROVIDER",p=>{
   const read=p.readMessages;
   p.readMessages=()=>read().map(m=>m.role==="assistant"?{...m,provider:"OTHER_WEB"}:m);
 }],
 ["M08","ATTACHMENT_MISMATCH",p=>p.supportsReviewAttachments=true],
 ["M09","IDENTITY_STRATEGY",(p,u,s)=>s.capabilities.messageIdentity="provider-stable"],
 ["M10","UTILITY_MISSING_receivedDiff",(p,u)=>delete u.receivedDiff],
 ["M11","SUBMIT_GUARD",(p,u,s,env)=>{
   const send=p.submitPrompt;
   p.submitPrompt=async(...args)=>{await send(...args);env.send.click()};
 }],
 ["M12","UNSAFE_lateAbort",p=>{
   const send=p.submitPrompt;
   p.submitPrompt=(text,signal,ctx)=>send(text,signal?.aborted?signal:undefined,ctx);
 }]
];
const results=[];
for(const [id,expected,mutate] of cases){
  let actual="PASS";
  try{await validate(dir,fixture,mutate)}catch(e){actual=e.code??e.message}
  results.push({id,expected,actual,pass:actual===expected});
}
console.log(JSON.stringify(results,null,2));
if(results.some(r=>!r.pass))process.exitCode=1;
