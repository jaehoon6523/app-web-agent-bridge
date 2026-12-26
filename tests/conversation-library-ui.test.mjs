import test from 'node:test';
import assert from 'node:assert/strict';
import {bindConversationLibrary} from '../public/conversation-library.js';

class NodeFixture {
  constructor(tag='div',created=[]){this.tag=tag;this.created=created;this.created.push(tag);this.children=[];this.attrs={};this.dataset={};this.listeners={};this.value='';this.open=false;this.scrollTop=0;this.focusCount=0;this._text='';}
  set textContent(value){this._text=String(value??'');this.children=[];}
  get textContent(){return this._text+this.children.map(x=>x.textContent??'').join('');}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=[...items];this._text='';}
  addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
  async fire(name,event={preventDefault(){}}){let result;for(const fn of this.listeners[name]??[]) result=await fn(event);return result;}
  setAttribute(name,value){this.attrs[name]=String(value);}
  getAttribute(name){return this.attrs[name]??null;}
  removeAttribute(name){delete this.attrs[name];}
  focus(){this.focusCount++;}
  showModal(){this.open=true;}
  close(){this.open=false;void this.fire('close');}
  querySelector(selector){
    if(selector==='[aria-current="true"]') return this.walk().find(node=>node.attrs['aria-current']==='true')??null;
    return null;
  }
  walk(){return [this,...this.children.flatMap(node=>node.walk?.()??[])];}
}
function setup(request){
  const created=[];
  globalThis.document={createElement:tag=>new NodeFixture(tag,created)};
  globalThis.Option=class OptionFixture {constructor(text,value){this.text=text;this.value=value;}};
  const elements=Object.fromEntries(['conversationLibrary','openConversationLibrary','libraryTree','libraryReader','libraryStatus','libraryQuery','libraryScope','libraryKind','libraryProjects','librarySearch','libraryClose','libraryReload'].map(id=>[id,new NodeFixture(id,created)]));
  elements.libraryScope.value='all';elements.libraryKind.value='all';
  bindConversationLibrary({$:id=>elements[id],request});
  return {elements,created};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const rows=[
  {runId:'plain_'+('1'.repeat(36)),project:'C:\\P\\Alpha',archived:false,matched:true,title:'Worker'},
  {runId:'query_'+('2'.repeat(36)),project:'C:\\P\\Alpha',archived:false,matched:true,title:'Query'},
  {runId:'plain_'+('3'.repeat(36)),project:'D:\\Archive\\Beta',archived:true,matched:true,title:'Old Worker'},
  {runId:'query_'+('4'.repeat(36)),project:'',archived:true,matched:true,title:'Unclassified'},
].map(row=>({...row,status:'COMPLETED',provider:'SYNTHETIC',count:1}));
const detail=id=>({runId:id,title:'Synthetic body',archived:false,hasRun:true,hasTranscript:true,messages:[{role:'JUDGE',kind:'received',body:'<img src=x onerror=alert(1)>',turnId:'turn'}],events:[]});

test('conversation library renders stable run IDs and scope/type filters from one list',async()=>{
  const {elements}=setup(async(url,options)=>url==='/api/conversations/search'?{runs:rows}:detail(rows[0].runId));
  await elements.openConversationLibrary.fire('click');
  await tick();
  const ids=elements.libraryTree.walk().map(n=>n.dataset.runId).filter(Boolean);
  assert.deepEqual(ids,rows.map(row=>row.runId));
  elements.libraryScope.value='archive';await elements.libraryScope.fire('change');
  const archived=elements.libraryTree.walk().map(n=>n.dataset.runId).filter(Boolean);
  assert.deepEqual(archived,rows.filter(row=>row.archived).map(row=>row.runId));
  elements.libraryKind.value='query_';await elements.libraryKind.fire('change');
  const queries=elements.libraryTree.walk().map(n=>n.dataset.runId).filter(Boolean);
  assert.deepEqual(queries,rows.filter(row=>row.archived&&row.runId.startsWith('query_')).map(row=>row.runId));
});

test('last selected detail wins when responses arrive reversed; close returns focus and HTML stays text',async()=>{
  const pending=new Map();
  const {elements,created}=setup((url)=>{
    if(url==='/api/conversations/search') return Promise.resolve({runs:rows});
    const id=new URL(url,'http://fixture').searchParams.get('runId');
    return new Promise(resolve=>pending.set(id,resolve));
  });
  await elements.openConversationLibrary.fire('click');
  await tick();
  const items=elements.libraryTree.walk().filter(node=>node.dataset.runId);
  const first=items[0],last=items[1];
  const firstRequest=first.fire('click');
  const lastRequest=last.fire('click');
  pending.get(rows[1].runId)(detail(rows[1].runId));await lastRequest;
  pending.get(rows[0].runId)(detail(rows[0].runId));await firstRequest;
  assert.equal(elements.libraryTree.querySelector('[aria-current="true"]').dataset.runId,rows[1].runId);
  assert.equal(elements.libraryReader.textContent.includes(rows[1].runId),true);
  assert.equal(elements.libraryReader.textContent.includes('<img src=x onerror=alert(1)>'),true);
  assert.equal(created.filter(tag=>tag==='img').length,0);
  assert.equal(created.includes('pre'),true);
  await elements.libraryClose.fire('click');
  assert.equal(elements.conversationLibrary.open,false);
  assert.equal(elements.openConversationLibrary.focusCount,1);
});
