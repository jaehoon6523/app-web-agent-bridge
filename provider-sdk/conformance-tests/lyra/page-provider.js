// LYRA Web Page implementation (Coordinator fallback, L0; not an independent-agent result).
globalThis.buildProviderPage = function buildProviderPage(spec, doc) {
  const selectors={app:'main[data-lyra-app]',history:'section[data-lyra-history]',messages:'article[data-lyra-message]',body:'[data-lyra-body]',composer:'textarea[aria-label="Write to Lyra"][data-lyra-input]',send:'button[data-lyra-action="submit"]',stop:'button[data-lyra-action="stop"]',login:'section[data-lyra-login-required]'};
  const fail=code=>{throw Object.assign(new Error(code),{code});};
  function visible(node){if(!node?.isConnected||node.hidden)return false;const style=doc.defaultView?.getComputedStyle?.(node);return(!style||style.display!=='none'&&style.visibility!=='hidden')&&(!node.getClientRects||node.getClientRects().length>0);}
  function all(key){return Array.from(doc.querySelectorAll(selectors[key])).filter(visible);}
  function one(key){const list=all(key);if(list.length>1)fail('UI_CONTRACT_CHANGED');return list[0]??null;}
  const {canonicalizeUrl,conversationIdFromUrl}=globalThis.ProviderSDK.createConversationRoute(
    spec.rootUrl,spec.conversationPrefix,spec.idGrammar);
  function readConversationIdentity(){const url=canonicalizeUrl(doc.location.href);return{provider:spec.provider,conversationUrl:url,conversationId:conversationIdFromUrl(url),title:doc.title??null};}
  function identifyPage(){return canonicalizeUrl(doc.location.href)?readConversationIdentity():null;}
  function detectAuthentication(){const login=one('login');return login?'SESSION_AUTH_REQUIRED':null;}
  function detectComposer(){const element=one('composer');return{present:!!element,empty:element?element.value==='':null,element};}
  function findSendControl(){const element=one('send');if(!element)return{state:'UNKNOWN'};const disabled=element.disabled||element.getAttribute('aria-disabled')==='true';
    if(disabled && detectComposer().empty===true && !detectGeneration())return {state:'CONFIRMED_EMPTY_COMPOSER'};
    return {state:disabled?'DISABLED':'ENABLED'};}
  function roleOf(element){const role=element?.getAttribute('data-speaker');return role==='human'?'user':role==='lyra'?'assistant':null;}
  function readMessages(){return all('messages').map((element,index)=>{const role=roleOf(element);if(!role)fail('UI_CONTRACT_CHANGED');const body=element.querySelector(selectors.body);if(!body)fail('UI_CONTRACT_CHANGED');const identity=identifyMessage(element);if(!identity)fail('UI_CONTRACT_CHANGED');return{id:identity.id,identity,provider:spec.provider,role,text:body.innerText??body.textContent??'',index,element,container:element};});}
  function identifyMessage(container,selectedId=null){if(!container?.isConnected)return null;const key=container.getAttribute('data-message-key');if(typeof key!=='string'||!key||selectedId!=null&&selectedId!==key)return null;const peers=all('messages').filter(e=>e.getAttribute('data-message-key')===key);if(peers.length!==1)return null;return{id:key,kind:'PROVIDER_STABLE',source:'LYRA data-message-key (conversation-scoped)'};}
  function detectGeneration(){return !!one('stop');}
  function guard(signal,context){if(signal?.aborted)fail('ABORTED');context.assertCanMutate();if(!canonicalizeUrl(doc.location.href)||detectAuthentication()||detectGeneration())fail('PAGE_NOT_READY');}
  async function submitPrompt(text,signal,context){if(context.attachment!=null)fail('WEB_ATTACHMENT_PROVIDER_UNSUPPORTED');guard(signal,context);const before=detectComposer();if(typeof text!=='string'||!text.trim()||!before.present||!before.empty)fail('COMPOSER_UNAVAILABLE');const baseline=readMessages().map(m=>m.id);before.element.value=text;before.element.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));await Promise.resolve();guard(signal,context);const button=one('send');const after=detectComposer();const observed=readMessages().map(m=>m.id);if(before.element!==after.element||before.element.value!==text||!button||findSendControl().state!=='ENABLED'||observed.length!==baseline.length||baseline.some((id,i)=>observed[i]!==id))fail('COMPOSER_OR_SEND_CONTROL_CHANGED');context.observe?.('SEND_ATTEMPTED');button.click();}
  function assistantCompletion(element){if(roleOf(element)!=='assistant')return null;const status=element.getAttribute('data-status');return status==='complete'?'ASSISTANT_TURN_COMPLETE':null;}
  return{provider:spec.provider,rootUrl:spec.rootUrl,supportsReviewAttachments:false,matches:value=>canonicalizeUrl(value)!==null,canonicalizeUrl,conversationIdFromUrl,
    assertContract(){if(Object.values(selectors).some(x=>typeof x!=='string'||!x))fail('TEMPLATE_INCOMPLETE');return true;},identifyPage,readConversationIdentity,detectAuthentication,detectComposer,findSendControl,
    submitPrompt,readMessages,identifyMessage,detectGeneration,cancelGeneration(){const stop=one('stop');if(!stop||stop.disabled)return false;stop.click();return true;},
    extractAssistantResponse(element){if(roleOf(element)!=='assistant')return'';const body=element.querySelector(selectors.body);return body?.innerText??body?.textContent??'';},assistantCompletion,
    inspectPageState(){const auth=detectAuthentication(),app=one('app'),composer=detectComposer();return{status:auth??(!canonicalizeUrl(doc.location.href)||!app||!composer.present?'UI_CONTRACT_CHANGED':'READY'),composerPresent:composer.present,composerEmpty:composer.empty,attachmentsPresent:false,attachmentCount:0,generating:detectGeneration()};},
    evidence(){return{};},resetEvidence(){},mutationRoot(){return one('app');}};
};
