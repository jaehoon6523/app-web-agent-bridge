import vm from "node:vm";
import {readFile,mkdtemp,cp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {bundle} from "../build.mjs";
import {fixture} from "./fixture.mjs";
const results=[];
const scenarios=[];
const check=(ok,code)=>{if(!ok) throw Object.assign(new Error(code),{code})};
const test=async(id,fn,want)=>{
  let got="PASS";
  try {await fn()} catch(e){got=e.code??e.message;if(got!==want)console.error(id,got)}
  results.push({id,expected:want??"PASS",actual:got,pass:got===(want??"PASS")});
};
const template=new URL("../provider-template/",import.meta.url);
const sdkSource=await readFile(new URL("../page-sdk.js",import.meta.url),"utf8");
const registry=await readFile(new URL("../../extension/runtime/page-provider-registry.js",import.meta.url),"utf8")
  .catch(e=>{if(e.code!=="ENOENT")throw e;return null});
const helpers=await readFile(new URL("../../extension/runtime/response-text.js",import.meta.url),"utf8")
  .catch(e=>{if(e.code!=="ENOENT")throw e;return null});
function localRegistry(){
  const map=new Map();
  return {register(p){check(!map.has(p.provider),"DUPLICATE");map.set(p.provider,p);return p},
    resolve(url){return [...map.values()].find(p=>p.matches(url))??null}};
}
async function checkCommon({page,reg},spec,url,conversationId){
  check(page?.provider===spec.provider && page.assertContract()===true,"REGISTRATION_FAILED");
  check(page.identifyPage()?.provider===spec.provider && page.detectAuthentication()===null,"PAGE_IDENTITY");
  check(page.readConversationIdentity()?.conversationId===null,"ROOT_IDENTITY");
  const foreign="https://outside.invalid/unknown";
  check(!page.matches(foreign) && page.canonicalizeUrl(foreign)===null && page.conversationIdFromUrl(foreign)===null,"URL_REJECTION");
  check(page.matches(url)===true && reg.resolve(url)===page && page.canonicalizeUrl(url+"?trace=1")===url &&
    page.conversationIdFromUrl(url)===conversationId,"URL_MAPPING");
  check(page.detectGeneration()===false && page.cancelGeneration()===false,"GENERATION_TYPE");
  check(Array.isArray(page.readMessages()) && page.readMessages().length===0,"BASELINE");
  check(page.evidence() && page.resetEvidence()===undefined,"EVIDENCE");
  const fingerprint=await page.utf8Fingerprint("x");
  check(fingerprint.utf8Bytes===1 && /^[a-f0-9]{64}$/.test(fingerprint.sha256) &&
    await page.receivedDiff("x")===null,"UTILITY_RESULT");
}

async function builtins(){
  const {loadPage,casesFor,compareRoutes} = await import("./builtins.mjs");
  for(const spec of casesFor()){
    const id=spec.provider;
    const env=loadPage(spec);
    await test(id+" shared send",()=>exercise(spec,()=>loadPage(spec)));
    await test(id+" routes",()=>compareRoutes(env,spec));
    for(const key of env.methods)
      await test(id+" missing "+key,()=>loadPage(spec,p=>{delete p[key]}),"MISSING_"+key);
    for(const key of ["utf8Fingerprint","receivedDiff"])
      await test(id+" missing "+key,()=>loadPage(spec,(_,u)=>{delete u[key]}),"UTILITY_MISSING_"+key);
    await test(id+" wrong provider",()=>loadPage(spec,p=>p.provider="OTHER_WEB"),"PROVIDER_IDENTITY_MISMATCH");
    await test(id+" bad completion",()=>loadPage(spec,p=>p.assistantCompletion=false),"INVALID_assistantCompletion");
    await test(id+" absent SDK",()=>loadPage(spec,null,true),"SDK_REQUIRED");
  }
}
export async function validate(dir,makeFixture,mutate=()=>{}){
  const {spec,source}=await bundle(dir);
  function create(){
    const env=makeFixture(spec);
    const ctx=vm.createContext({URL,document:env.doc,TextEncoder,crypto:globalThis.crypto});
    vm.runInContext(sdkSource,ctx);
    if(registry)vm.runInContext(registry,ctx);else ctx.WebBridgePageProviders=localRegistry();
    if(helpers)vm.runInContext(helpers,ctx);
    else ctx.WebBridgeResponseText={utf8Fingerprint:async()=>({utf8Bytes:1,sha256:"0".repeat(64)}),receivedDiff:async()=>null};
    const tools={...ctx.WebBridgeResponseText};ctx.WebBridgeResponseText=tools;
    const reg=ctx.WebBridgePageProviders;
    // Intercept the actual builder before index.js invokes the SDK.
    Object.defineProperty(ctx,"buildProviderPage",{configurable:true,set(build){
      Object.defineProperty(ctx,"buildProviderPage",{configurable:true,value:(def,doc)=>{
        const page={...build(def,doc)};mutate(page,tools,def,env);env.declared=def;return page}});
    }});
    vm.runInContext(source,ctx,{timeout:2000});
    const page=reg.resolve(spec.rootUrl);
    check(page?.provider===spec.provider,"REGISTRATION_FAILED");
    return {...env,page,reg};
  }
  return exercise(spec,create);
}

async function exercise(spec,create){
  const env0=create();
  const {page,reg,doc,state,context,declared,expected:oracle}=env0;
  check(oracle?.conversationId && oracle.prompt && oracle.answer && typeof env0.documentKey==="function","FIXTURE_CONTRACT");
  const {conversationId,prompt,answer:expectedText}=oracle;
  const origin=new URL(spec.rootUrl).origin;
  const url=origin+spec.conversationPrefix+conversationId;
  await checkCommon(env0,spec,url,conversationId);
  for(const bad of [origin+".invalid/new",...(env0.invalidURLs ?? [origin+"/unrelated",origin+spec.conversationPrefix+"x/y"])])
    check(page.matches(bad)===false && page.canonicalizeUrl(bad)===null && page.conversationIdFromUrl(bad)===null,"URL_REJECTION");
  const foreign=create();
  foreign.doc.location.href="https://outside.invalid/unrelated";
  check(foreign.page.identifyPage()===null && foreign.page.inspectPageState().status!=="READY","FOREIGN_DOCUMENT");
  check(page.identifyPage()?.provider===spec.provider && page.detectAuthentication()===null &&
    page.inspectPageState()?.status==="READY" && page.detectComposer()?.empty===true &&
    page.mutationRoot() && page.findSendControl()?.state==="ENABLED","INITIAL_STATE");
  const send=page.submitPrompt(prompt,undefined,context);
  check(typeof send?.then==="function","ASYNC_REQUIRED");
  await send;
  check(state.clicks===1 && state.attempts===1 && state.guards>=2,"SUBMIT_GUARD");
  const observed=page.readConversationIdentity();
  check(doc.location.href===url && observed.provider===spec.provider && observed.conversationId===conversationId && observed.conversationUrl===url,"CONVERSATION");
  check(page.detectGeneration()===false,"GENERATION_SETTLED");
  env0.setGenerating(true);
  check(page.detectGeneration()===true,"GENERATION_ACTIVE");
  env0.setGenerating(false);
  const messages=page.readMessages();
  check(messages.length===2 && messages[1].text===expectedText && messages[0].role==="user" && messages[0].text===prompt &&
    messages[1].role==="assistant" && messages[0].id!==messages[1].id,"PAIR");
  const answer=messages[1];
  for(const [i,m] of messages.entries()){
    check((m.provider===undefined || m.provider===spec.provider) && (m.identity?.provider===undefined || m.identity.provider===spec.provider),"MESSAGE_PROVIDER");
    check(m.index===i && m.element?.isConnected && m.id && page.readMessages()[i].id===m.id,"MESSAGE_ID");
    if(page.identifyMessage){
      const identity=page.identifyMessage(m.container??m.element,m.id);
      check(identity?.id===m.id && (["DOCUMENT_LOCAL","PROVIDER_STABLE"].includes(identity.kind) && (declared.capabilities.messageIdentity!=="provider-stable"||identity.kind==="PROVIDER_STABLE")),"IDENTITY_STRATEGY");
    }
  }
  check(page.extractAssistantResponse(answer.element)===expectedText,"EXTRACTION");
  if(page.assistantCompletion)check(["GENERATION_ENDED","COMPLETED","ASSISTANT_TURN_COMPLETE","RESPONSE_SETTLED","PROVIDER_COMPLETION_STATUS"].includes(page.assistantCompletion(answer.element)),"COMPLETION");
  if(page.readResponseAccess){
    const key=env0.documentKey();
    const access=await page.readResponseAccess(answer,{requestId:"test",expected:{}});
    check(key!=null && env0.documentKey()===key,"DOCUMENT_CHANGED");
    const after=page.readConversationIdentity();
    check(after.provider===spec.provider && after.conversationId===conversationId && after.conversationUrl===url &&
      page.readMessages().some(m=>m.id===answer.id && m.element===answer.element && m.role==="assistant" && m.element.isConnected),"ACCESS_REBOUND");
    check(access?.text===expectedText && !!access.accessMethod?.trim() && doc.location.href===url,"ACCESS");
  }
  const history=create();
  history.doc.location.href=url;
  history.seedHistory();
  if(typeof env0.replaceDocument==="function" && declared.capabilities.messageIdentity==="document-scoped"){
    const prior=env0.documentKey();
    const url=doc.location.href;
    env0.replaceDocument();
    check(env0.documentKey()!==prior && doc.location.href===url,"DOCUMENT_FIXTURE");
    const reads=[];
    for(let i=0;i<2;i++){
      try { reads.push(page.readMessages().map(m=>m.id)); }
      catch(error){ reads.push(error.code==="DOCUMENT_REBIND_REQUIRED" ? null : false); }
    }
    check(reads.every(row=>row!==false),"DOCUMENT_READ_FAILED");
    check(JSON.stringify(reads[0])===JSON.stringify(reads[1]),"DOCUMENT_RETRY_UNSTABLE");
    if(env0.requireFreshLocalIds && reads[0]){
      check(reads[0].length===messages.length && reads[0].every(id=>id && !messages.some(m=>m.id===id)),"DOCUMENT_STALE_ID");
    }
  }
  const baseline=history.page.readMessages();
  check(baseline.some(m=>m.role==="assistant"),"HISTORY_FIXTURE");
  const old=new Set(baseline.map(m=>m.id));
  await history.page.submitPrompt(prompt,undefined,history.context);
  const fresh=history.page.readMessages().filter(m=>!old.has(m.id));
  check(history.state.clicks===1 && history.state.attempts===1 && fresh.length===2 && fresh[0].role==="user" && fresh[0].text===prompt &&
    fresh[1].role==="assistant" && fresh[1].text===expectedText,"STALE_PAIR");
  const trace={provider:spec.provider,conversationId:observed.conversationId,
    dispatch:{clicks:state.clicks,attempts:state.attempts,guards:state.guards},
    response:{messages:messages.length,extracted:true},history:{prior:old.size,fresh:fresh.length},blocked:[]};
  scenarios.push(trace);
  const failures=[];
  for(const mode of ["abort","lateAbort","duplicate","replacement","guard","attachment"]){
    if(mode==="attachment" && spec.capabilities.reviewAttachments)continue;
    const env=create(), ac=new AbortController();
    if(mode==="abort")ac.abort();
    if(mode==="duplicate")env.duplicateComposer();
    let inputs=0;
    const priorInput=env.state.onInput;
    env.state.onInput=()=>{
      inputs++;
      priorInput?.();
      if(mode==="lateAbort")ac.abort();
      if(mode==="replacement")env.input.isConnected=false;
    };
    if(mode==="guard")env.context.assertCanMutate=()=>{throw Error("changed")};
    if(mode==="attachment")env.context.attachment={};
    const expected={lateAbort:"ABORTED",abort:"ABORTED",duplicate:"UI_CONTRACT_CHANGED",replacement:"COMPOSER_OR_SEND_CONTROL_CHANGED",guard:"changed",attachment:"WEB_ATTACHMENT_PROVIDER_UNSUPPORTED"};
    let reason;
    try{await env.page.submitPrompt("blocked",ac.signal,env.context)}catch(e){reason=e.name==="AbortError"?"ABORTED":e.code??e.message}
    const pass=(mode!=="lateAbort" || ac.signal.aborted) && reason===expected[mode] && env.state.clicks===0
      && env.state.attempts===0 && (["lateAbort","replacement"].includes(mode) ? inputs>0 : inputs===0);
    trace.blocked.push({mode,reason,clicks:env.state.clicks,attempts:env.state.attempts,inputs,pass});
    if(!pass)failures.push("UNSAFE_"+mode);
  }
  check(!failures.length,failures[0]);
}
async function selfTest(){
  const dir=await mkdtemp(join(tmpdir(),"provider-sdk-"));
  try{
    await cp(template,dir,{recursive:true});
    await test("unfinished",()=>validate(dir,fixture),"TEMPLATE_INCOMPLETE");
    const load=name=>readFile(join(dir,name),"utf8");
    const spec=JSON.parse(await load("provider.spec.json"));
    spec.provider="DEMO_WEB";
    await writeFile(join(dir,"provider.spec.json"),JSON.stringify(spec));
    await test("empty selectors",()=>validate(dir,fixture),"TEMPLATE_INCOMPLETE");
    const page=await load("page-provider.js");
    await writeFile(join(dir,"page-provider.js"),page.replace(/const selectors = \{[^}]+\}/,
      'const selectors = {composer:"textarea",send:"button.send",stop:"button.stop",login:".login",messages:"[data-role]"}'));
    await test("walkthrough",()=>validate(dir,fixture));
    const mutations=[
      ["missing method",p=>delete p.readMessages,"MISSING_readMessages"],
      ["missing fingerprint",(_,u)=>delete u.utf8Fingerprint,"UTILITY_MISSING_utf8Fingerprint"],
      ["missing diff",(_,u)=>delete u.receivedDiff,"UTILITY_MISSING_receivedDiff"],
      ["wrong helper result",(_,u)=>u.utf8Fingerprint=async()=>({}),"UTILITY_RESULT"],
      ["bad return",p=>p.detectGeneration=()=>0,"GENERATION_TYPE"],
      ["noop",p=>p.submitPrompt=async()=>{},"SUBMIT_GUARD"],
      ["wrong provider",p=>p.provider="OTHER_WEB","PROVIDER_IDENTITY_MISMATCH"],
      ["declared attachment",(_,u,s)=>s.capabilities.reviewAttachments=true,"ATTACHMENT_MISMATCH"],
      ["required hook",(_,u,s)=>s.capabilities.assistantCompletion="required","COMPLETION_MISSING"],
      ["bad optional completion",p=>p.assistantCompletion=true,"INVALID_assistantCompletion"],
      ["malformed hook",p=>p.readResponseAccess=true,"INVALID_readResponseAccess"],
      ["bad identity",(_,u,s)=>s.capabilities.messageIdentity="provider-stable","IDENTITY_STRATEGY"],
      ["foreign document",p=>p.identifyPage=p.readConversationIdentity,"FOREIGN_DOCUMENT"],
      ["foreign URL",p=>p.matches=()=>true,"URL_REJECTION"]
    ];
    for(const [name,mutate,code] of mutations)await test(name,()=>validate(dir,fixture,mutate),code);
  } finally {await rm(dir,{recursive:true,force:true})}
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
if(!process.argv[2])await selfTest();
else if(process.argv[2]==="--builtins")await builtins();
else {
  const make=process.argv[3]?(await import(pathToFileURL(resolve(process.argv[3])).href)).fixture:fixture;
  await test("candidate",()=>validate(resolve(process.argv[2]),make));
}
const passed=results.filter(r=>r.pass).length;
console.log(JSON.stringify({registry:registry?"Bridge":"fixture",utilities:helpers?"Bridge":"fixture",passed,total:results.length,results,scenarios},null,2));
if(passed!==results.length)process.exitCode=1;

}
