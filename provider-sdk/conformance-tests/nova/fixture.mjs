function node({tag="div",attrs={},text="",value,disabled=false}={}) {
  const n={tag,attrs:{...attrs},textContent:text,innerText:text,value,disabled,hidden:false,isConnected:true,parent:null,children:[],listeners:{},
    getClientRects(){return this.isConnected?[{width:1,height:1}]:[];},
    getAttribute(name){return this.attrs[name]??null;},
    setAttribute(name,v){this.attrs[name]=String(v);},
    append(child){child.parent=this;this.children.push(child);return child;},
    dispatchEvent(event){for(const f of this.listeners[event.type]??[])f(event);return true;},
    addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);},
    click(){this.onclick?.();},
    querySelector(selector){return this.querySelectorAll(selector)[0]??null;},
    querySelectorAll(selector){const out=[];const walk=x=>{for(const c of x.children){if(matches(c,selector))out.push(c);walk(c)}};walk(this);return out;}};
  return n;
}
function matches(n,s){
  if(s==='main[data-nova-shell]')return n.tag==='main'&&'data-nova-shell'in n.attrs;
  if(s==='div[data-nova-editor][contenteditable="true"]')return n.tag==='div'&&'data-nova-editor'in n.attrs&&n.attrs.contenteditable==='true';
  if(s==='button[data-nova-action="submit"]')return n.tag==='button'&&n.attrs['data-nova-action']==='submit';
  if(s==='button[data-nova-action="halt"]')return n.tag==='button'&&n.attrs['data-nova-action']==='halt';
  if(s==='section[data-nova-state="login"]')return n.tag==='section'&&n.attrs['data-nova-state']==='login';
  if(s==='article[data-nova-message]')return n.tag==='article'&&'data-nova-message'in n.attrs;
  if(s==='div[data-nova-body]')return n.tag==='div'&&'data-nova-body'in n.attrs;
  return false;
}
function appendMessage(main,role,text){const row=main.append(node({tag:'article',attrs:{'data-nova-message':'','data-speaker':role}}));row.append(node({tag:'button',attrs:{'data-copy':''},text:'copy'}));row.append(node({tag:'div',attrs:{'data-nova-body':''},text}));row.append(node({tag:'span',attrs:{'data-status':''},text:'sent'}));return row;}
export function fixture(spec,{defect=null}={}) {
  const state={clicks:0,attempts:0,guards:0,onInput:null,generating:false,docToken:1,sendCount:0};
  const main=node({tag:'main',attrs:{'data-nova-shell':''}});
  const composers=[main.append(node({tag:'div',attrs:{'data-nova-editor':'','contenteditable':'true'},text:''}))];
  const composer=composers[0];
  const submit=main.append(node({tag:'button',attrs:{'data-nova-action':'submit'}}));
  submit.onclick=()=>{state.clicks++;state.sendCount++;if(state.sendCount>1&&defect==='duplicate-send')return;const text=composer.textContent;appendMessage(main,'human',text);appendMessage(main,'bot',defect==='wrong-answer'?'NOVA answer: wrong':`NOVA answer: ${text}`);doc.location.href='https://nova.invalid/thread/nv7';state.generating=defect==='stuck-generating';};
  const doc={title:'NOVA',location:{href:'https://nova.invalid/new'},defaultView:{Event:class {constructor(type){this.type=type;}}},documentToken:state.docToken,
    querySelectorAll(selector){const out=[];if(matches(main,selector))out.push(main);for(const c of composers)if(matches(c,selector))out.push(c);if(matches(submit,selector))out.push(submit);if(state.generating){const stop=node({tag:'button',attrs:{'data-nova-action':'halt'}});if(matches(stop,selector))out.push(stop);}if(selector==='article[data-nova-message]')out.push(...main.querySelectorAll(selector));return out;},
    querySelector(selector){return this.querySelectorAll(selector)[0]??null;}};
  composer.addEventListener('input',()=>state.onInput?.());
  const context={assertCanMutate(){state.guards++;},observe(event){if(event==='SEND_ATTEMPTED')state.attempts++;}};
  return {doc,state,context,nodes:{textarea:composers},input:composer,send:submit,main,node,replaceDocument(){state.docToken++;doc.documentToken=state.docToken;doc.location.href='https://nova.invalid/thread/nv7';}};
}

