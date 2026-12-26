globalThis.buildProviderPage = function build(spec, doc) {
  const selectors={composer:'div[data-nova-editor][contenteditable="true"]',send:'button[data-nova-action="submit"]',stop:'button[data-nova-action="halt"]',login:'section[data-nova-state="login"]',messages:'article[data-nova-message]'};
  function fail(code){throw Object.assign(new Error(code),{code});}
  function visible(n){return !!n && n.isConnected && !n.hidden && n.getClientRects().length>0;}
  function all(k){return Array.from(doc.querySelectorAll(selectors[k])).filter(visible);}
  function one(k){const a=all(k);if(a.length>1)fail('UI_CONTRACT_CHANGED');return a[0]??null;}
  const origin='https://nova.invalid', prefix='/thread/';
  function canonicalizeUrl(v){if(typeof v!=='string')return null;let u;try{u=new URL(v)}catch{return null}if(u.origin!==origin||u.username||u.password)return null;if(u.pathname==='/new')return origin+'/new';if(!u.pathname.startsWith(prefix))return null;const id=u.pathname.slice(prefix.length);return /^[a-z][a-z0-9]{2,15}$/.test(id)?origin+prefix+id:null;}
  function conversationIdFromUrl(v){const c=canonicalizeUrl(v);return c&&c!==origin+'/new'?c.slice((origin+prefix).length):null;}
  function readConversationIdentity(){const url=canonicalizeUrl(doc.location.href);return {provider:spec.provider,conversationUrl:url,conversationId:conversationIdFromUrl(url),title:doc.title};}
  let sequence=0;const ids=new WeakMap();function identifyMessage(n){if(!ids.has(n))ids.set(n,'document-'+(++sequence));return {id:ids.get(n),kind:'DOCUMENT_LOCAL',source:'document WeakMap'};}
  function detectAuthentication(){return one('login')?'SESSION_AUTH_REQUIRED':null;}
  function detectComposer(){const element=one('composer');return {present:!!element,empty:element?element.textContent==='':null,element};}
  function findSendControl(){const b=one('send');return !b?{state:'UNKNOWN'}:{state:b.disabled||b.getAttribute('aria-disabled')==='true'?'DISABLED':'ENABLED'};}
  function body(row){const b=row.querySelector('div[data-nova-body]');if(!b)fail('UI_CONTRACT_CHANGED');return b.innerText??b.textContent??'';}
  function readMessages(){return all('messages').map((element,index)=>{const r=element.getAttribute('data-speaker');const role=r==='human'?'user':r==='bot'?'assistant':null;if(!role)fail('UI_CONTRACT_CHANGED');const identity=identifyMessage(element);return {id:identity.id,identity,role,text:body(element),index,element,container:element};});}
  function detectGeneration(){return !!one('stop');}
  function guard(signal,ctx){if(signal?.aborted)fail('ABORTED');ctx.assertCanMutate();if(!canonicalizeUrl(doc.location.href)||detectAuthentication()||detectGeneration())fail('PAGE_NOT_READY');}
  async function submitPrompt(text,signal,ctx){if(ctx.attachment)fail('WEB_ATTACHMENT_PROVIDER_UNSUPPORTED');guard(signal,ctx);const c=detectComposer();if(!text.trim()||!c.element||!c.empty)fail('COMPOSER_UNAVAILABLE');c.element.textContent=text;c.element.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));await Promise.resolve();guard(signal,ctx);const b=one('send');if(c.element!==one('composer')||c.element.textContent!==text||!b||findSendControl().state!=='ENABLED')fail('COMPOSER_OR_SEND_CONTROL_CHANGED');ctx.observe?.('SEND_ATTEMPTED');b.click();}
  return {provider:spec.provider,rootUrl:spec.rootUrl,supportsReviewAttachments:false,matches:v=>canonicalizeUrl(v)!==null,canonicalizeUrl,conversationIdFromUrl,assertContract(){return true;},identifyPage:()=>canonicalizeUrl(doc.location.href)?readConversationIdentity():null,readConversationIdentity,detectAuthentication,detectComposer,findSendControl,submitPrompt,readMessages,identifyMessage,detectGeneration,cancelGeneration(){const b=one('stop');if(!b||b.disabled)return false;b.click();return true;},extractAssistantResponse:body,inspectPageState(){const composer=detectComposer(),auth=detectAuthentication();return {status:auth??(composer.present&&canonicalizeUrl(doc.location.href)?'READY':'UI_CONTRACT_CHANGED'),composerPresent:composer.present,composerEmpty:composer.empty,generating:detectGeneration()};},evidence:()=>({}),resetEvidence(){},mutationRoot:()=>one('root')??doc.querySelector('main[data-nova-shell]')};
};
