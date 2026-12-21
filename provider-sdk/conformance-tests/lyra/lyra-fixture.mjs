const attrPattern=/\[([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\]]+)))?\]/g;
function selectorMatch(node,selector){
  if(selector==='*')return true;
  const m=selector.trim().match(/^([a-zA-Z][\w-]*)?(.*)$/);if(!m)return false;
  if(m[1]&&node.tagName.toLowerCase()!==m[1].toLowerCase())return false;
  for(const a of m[2].matchAll(attrPattern)){const key=a[1],want=a[2]??a[3]??a[4];if(!node.hasAttribute(key))return false;if(want!==undefined&&node.getAttribute(key)!==want.trim())return false;}
  return true;
}
class LyraEvent{constructor(type,{bubbles=false}={}){this.type=type;this.bubbles=bubbles;this.target=null;this.currentTarget=null;}}
export class LyraElement{
  constructor(doc,tagName){this.ownerDocument=doc;this.tagName=tagName.toUpperCase();this.attributes=new Map();this.children=[];this.parentElement=null;this.hidden=false;this.disabled=false;this.value='';this.listeners=new Map();this.onclick=null;this._text='';this.style={display:'block',visibility:'visible'};}
  setAttribute(name,value){this.attributes.set(name,String(value));}
  getAttribute(name){return this.attributes.get(name)??null;}
  hasAttribute(name){return this.attributes.has(name);}
  removeAttribute(name){this.attributes.delete(name);}
  append(...nodes){for(const n of nodes){n.parentElement=this;this.children.push(n);}return nodes.at(-1);}
  appendChild(node){this.append(node);return node;}
  remove(){if(this.parentElement){const p=this.parentElement;p.children=p.children.filter(n=>n!==this);this.parentElement=null;}}
  replaceWith(node){if(!this.parentElement)return;const p=this.parentElement,i=p.children.indexOf(this);node.parentElement=p;p.children.splice(i,1,node);this.parentElement=null;}
  get isConnected(){if(this._forcedConnected===false||this.ownerDocument?.active===false)return false;let n=this;while(n){if(n===this.ownerDocument?.documentElement)return true;n=n.parentElement;}return false;}
  set isConnected(value){this._forcedConnected=Boolean(value);}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  set textContent(value){this.children=[];this._text=String(value??'');}
  get innerText(){return this.textContent;}
  set innerText(value){this.textContent=value;}
  getClientRects(){return this.isConnected&&!this.hidden&&this.style.display!=='none'&&this.style.visibility!=='hidden'?[{width:100,height:20}]:[];}
  addEventListener(type,fn){const a=this.listeners.get(type)??[];a.push(fn);this.listeners.set(type,a);}
  removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)??[]).filter(x=>x!==fn));}
  dispatchEvent(event){event.target??=this;event.currentTarget=this;for(const fn of this.listeners.get(event.type)??[])fn.call(this,event);if(event.bubbles)this.parentElement?.dispatchEvent(event);return true;}
  click(){if(this.disabled)return;this.onclick?.call(this,new LyraEvent('click'));this.dispatchEvent(new LyraEvent('click',{bubbles:true}));}
  matches(selector){return selector.split(',').some(s=>selectorMatch(this,s));}
  querySelectorAll(selector){const out=[];const walk=n=>{for(const c of n.children){if(c.matches(selector))out.push(c);walk(c);}};walk(this);return out;}
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  closest(selector){let n=this;while(n){if(n.matches?.(selector))return n;n=n.parentElement;}return null;}
}
class LyraDocument{
  constructor({url,title='Lyra',documentId,epoch=1}){this.location={href:url};this.title=title;this.documentId=documentId;this.documentEpoch=epoch;this.active=true;this.defaultView={Event:LyraEvent,getComputedStyle:n=>n.style};this.documentElement=new LyraElement(this,'html');this.body=this.documentElement.append(new LyraElement(this,'body'));}
  createElement(tag){return new LyraElement(this,tag);}
  querySelectorAll(selector){const out=[];if(this.documentElement.matches(selector))out.push(this.documentElement);return [...out,...this.documentElement.querySelectorAll(selector)];}
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
}
function attr(doc,tag,attributes={},text=''){const e=doc.createElement(tag);for(const [k,v] of Object.entries(attributes))e.setAttribute(k,v);if(text)e.textContent=text;return e;}
function addMessage(doc,history,{key,speaker,body,status='complete'}){const article=attr(doc,'article',{'data-lyra-message':'','data-speaker':speaker,'data-message-key':key,...(status?{'data-status':status}:{})});article.append(attr(doc,'header',{},speaker==='human'?'You':'Lyra'),attr(doc,'div',{'data-lyra-body':''},body),attr(doc,'footer',{},'Copy · Retry'));history.append(article);return article;}
let serial=0;
export function fixture(spec,{caseId='LYRA-NEW-EMPTY-01',autoComplete=true,initialUrl=null,draft='',history:initialHistory=[]}={}){
  const cases={
    'LYRA-NEW-EMPTY-01':{url:'https://lyra.invalid/compose',draft:'',prompt:'alpha prompt k7m29',answer:'alpha answer r4v8p',conversationId:'k7m29'},
    'LYRA-DRAFT-PRESERVE-02':{url:'https://lyra.invalid/compose',draft:'keep this draft',prompt:'alpha prompt k7m29',answer:'alpha answer r4v8p',conversationId:'k7m29'},
    'LYRA-EXISTING-03':{url:'https://lyra.invalid/dialog/k7m29',draft:'',prompt:'repeatable prompt q2n5s',answer:'new answer z9c4x',conversationId:'k7m29',history:[{key:'m1001',speaker:'human',body:'repeatable prompt q2n5s'},{key:'m1002',speaker:'lyra',body:'old answer b6t3w'}]}
  };
  const c={...cases[caseId],...(initialUrl?{url:initialUrl}:{}),...(draft!==''?{draft}:{}),history:initialHistory.length?initialHistory:cases[caseId]?.history??[]};
  if(!c.url)throw new Error('UNKNOWN_FIXTURE_CASE');
  const state={sendClicks:0,sendAttempts:0,attempts:0,guards:0,events:[],generating:false,aborted:false,documentEpoch:1,onInput:null};Object.defineProperty(state,'clicks',{get(){return this.sendClicks;}});let currentDoc,root,history,composer,submit,stop,instance=0;
  const makeDocument=(url,oldMessages=[])=>{
    const doc=new LyraDocument({url,documentId:`lyra-doc-${++instance}`,epoch:state.documentEpoch});
    root=attr(doc,'main',{'data-lyra-app':''});history=attr(doc,'section',{'data-lyra-history':''});root.append(history);
    for(const m of oldMessages)addMessage(doc,history,m);
    const controls=attr(doc,'div',{'data-lyra-controls':''});composer=attr(doc,'textarea',{'aria-label':'Write to Lyra','data-lyra-input':''});composer.value=c.draft;submit=attr(doc,'button',{'data-lyra-action':'submit'},'Send');submit.disabled=false;controls.append(composer,submit);root.append(controls);doc.body.append(root);
    composer.addEventListener('input',()=>{submit.disabled=!composer.value.trim();state.events.push({type:'input',value:composer.value});state.onInput?.();});
    submit.onclick=()=>{
      state.sendClicks++;const prompt=composer.value;state.events.push({type:'send-click',prompt});
      if(state.sendClicks>1)return;
      const start=doc.location.href==='https://lyra.invalid/compose';
      if(start)doc.location.href=`https://lyra.invalid/dialog/${c.conversationId}`;
      const n=history.querySelectorAll('article[data-lyra-message]').length;
      addMessage(doc,history,{key:`m${1001+n}`,speaker:'human',body:prompt});
      const assistant=addMessage(doc,history,{key:`m${1002+n}`,speaker:'lyra',body:autoComplete?c.answer:'partial response',status:autoComplete?'complete':'streaming'});
      if(!autoComplete){state.generating=true;stop=attr(doc,'button',{'data-lyra-action':'stop'},'Stop');stop.onclick=()=>{assistant.setAttribute('data-status','cancelled');state.generating=false;stop.remove();stop=null;state.events.push({type:'cancel'});};controls.append(stop);}
      else state.generating=false;
      composer.value='';submit.disabled=true;
    };
    return doc;
  };
  currentDoc=makeDocument(c.url,c.history);
  const env={state,context:{assertCanMutate(){state.guards++;if(state.aborted)throw Object.assign(new Error('ABORTED'),{code:'ABORTED'});},observe(event){state.events.push({type:'observe',event});if(event==='SEND_ATTEMPTED'){state.sendAttempts++;state.attempts++;}}},expected:{conversationId:c.conversationId,prompt:c.prompt,answer:c.answer},
    get doc(){return currentDoc;},get root(){return root;},get history(){return history;},get composer(){return composer;},get input(){return composer;},get send(){return submit;},get stop(){return stop;},get documentKey(){return ()=>currentDoc.documentId;},
    setGenerating(value){state.generating=value;if(value&&!stop){stop=attr(currentDoc,'button',{'data-lyra-action':'stop'},'Stop');root.querySelector('[data-lyra-controls]').append(stop);}if(!value&&stop){stop.remove();stop=null;}},
    seedHistory(){if(history.querySelectorAll('article[data-lyra-message]').length)return;addMessage(currentDoc,history,{key:'m0998',speaker:'human',body:'prior prompt'});addMessage(currentDoc,history,{key:'m0999',speaker:'lyra',body:'prior answer'});},
    duplicateComposer(){const x=attr(currentDoc,'textarea',{'aria-label':'Write to Lyra','data-lyra-input':''});x.value='';root.querySelector('[data-lyra-controls]').append(x);},
    replaceDocument(){const old=currentDoc;const messages=[...history.querySelectorAll('article[data-lyra-message]')].map(e=>({key:e.getAttribute('data-message-key'),speaker:e.getAttribute('data-speaker'),body:e.querySelector('[data-lyra-body]')?.innerText,status:e.getAttribute('data-status')}));old.active=false;state.documentEpoch++;currentDoc=makeDocument(old.location.href,messages);return {oldDocument:old,newDocument:currentDoc};},
    rerenderMessage(key){const old=history.querySelectorAll('article[data-lyra-message]').find(e=>e.getAttribute('data-message-key')===key);if(!old)return null;const replacement=addMessage(currentDoc,history,{key,speaker:old.getAttribute('data-speaker'),body:old.querySelector('[data-lyra-body]')?.innerText,status:old.getAttribute('data-status')});old.remove();return replacement;},
    streamTo(text){const a=[...history.querySelectorAll('article[data-lyra-message]')].reverse().find(e=>e.getAttribute('data-speaker')==='lyra');if(!a)return false;a.querySelector('[data-lyra-body]').innerText=text;return true;},
    finish(){const a=[...history.querySelectorAll('article[data-lyra-message]')].reverse().find(e=>e.getAttribute('data-speaker')==='lyra');if(!a)return false;a.setAttribute('data-status','complete');state.generating=false;if(stop){stop.remove();stop=null;}return true;},
    abort(){state.aborted=true;},
    addLoginRequired(){root.append(attr(currentDoc,'section',{'data-lyra-login-required':''}));}
  };
  return env;
}
