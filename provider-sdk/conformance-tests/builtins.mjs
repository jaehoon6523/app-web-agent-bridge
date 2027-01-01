import {approved} from "../../src/domain/approved-web-providers.js";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {webConversationProvider} from "../../src/runtime/web/provider-registry.js";
import {defaultWebTargetProviderRegistry} from "../../extension/runtime/provider-target.js";

const read=name=>readFileSync(new URL("../../extension/"+name,import.meta.url),"utf8");
const groups=JSON.parse(read("manifest.json")).content_scripts;
import {manifestDOM,samples} from "./manifest-dom.mjs";
export function casesFor(){
  return samples.map(sample=>{
    const {root:rootUrl,prefix,extra}=sample;
    const {provider,capabilities}=approved.find(entry=>entry.rootUrl===rootUrl);
    const origin=new URL(rootUrl).origin;
    return {provider,rootUrl,origin,prefix,extra,id:"item",url:origin+prefix+"item",sample,capabilities,
      conversationPrefix:prefix};
  });
}

export function loadPage(spec,mutate,omitSDK=false){
  const env=manifestDOM(spec);
  const ctx=vm.createContext({...env.globals,URL,TextEncoder,crypto:globalThis.crypto,
    DOMException,setTimeout,clearTimeout});
  const groupsForPage=groups.filter(group=>group.matches.includes(spec.origin+"/*"));
  assert.equal(groupsForPage.length,1,"Expected one manifest group for "+spec.provider);
  for(const file of groupsForPage[0].js){
    if(file==="runtime/assistant-response.js")break;
    if(file.startsWith("runtime/providers/")){
      const sdk=ctx.ProviderSDK;
      if(omitSDK && approved.find(item=>item.provider===spec.provider).scripts.includes(file)){
        ctx.ProviderSDK=undefined;
        assert.throws(()=>vm.runInContext(read(file),ctx),/register/);
        assert.equal(ctx.WebBridgePageProviders.provider(spec.provider),null);
        throw Object.assign(new Error("SDK_REQUIRED"),{code:"SDK_REQUIRED"});
      }
      if(mutate)ctx.ProviderSDK={...sdk,register(def,page,utils,reg){
        if(def.provider!==spec.provider)return sdk.register(def,page,utils,reg);
        const candidate={...page},tools={...utils};
        mutate(candidate,tools);
        return sdk.register(def,candidate,tools,reg);
      }};
      try {vm.runInContext(read(file),ctx,{filename:file})}
      finally {ctx.ProviderSDK=sdk}
    }else vm.runInContext(read(file),ctx,{filename:file});
  }
  const reg=ctx.WebBridgePageProviders;
  return {...env,declared:spec,location:env.doc.location,page:reg.provider(spec.provider),reg,methods:ctx.ProviderSDK.methods};
}

export function compareRoutes({page,location},spec){
  const {provider,origin,prefix,url,rootUrl,extra}=spec;
  const server=webConversationProvider(provider);
  const target=defaultWebTargetProviderRegistry.provider(provider);
  const invalid=[null,{},origin+".invalid"+prefix+"x",origin+":8443"+prefix+"x",
    origin.replace("//","//user@")+prefix+"x",url+"%2Fbar",url+"%ZZ",url.replace("https:","http:")];
  for(const value of [rootUrl,url,url+"/",url+"?q=x#fragment",origin+prefix,origin+"/",
    ...extra.map(p=>origin+p),...invalid]){
    const pair=[page.canonicalizeUrl(value),page.conversationIdFromUrl(value)];
    for(const layer of [server,target])
      assert.deepEqual(pair,[layer.canonicalize(value),layer.conversationIdFromUrl(value)],String(value));
    if(invalid.includes(value))assert.deepEqual(pair,[null,null]);
    if(typeof value==="string"){
      location.href=value;
      const read=page.readConversationIdentity();
      assert.deepEqual([read.conversationUrl,read.conversationId],pair);
    }
  }
}
