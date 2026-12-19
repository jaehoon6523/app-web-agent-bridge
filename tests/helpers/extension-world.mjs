import { parse } from 'acorn';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const extension = new URL('../../extension/', import.meta.url);
const read = name => readFileSync(new URL(name, extension), 'utf8');
const backgroundText = read('background.js');
const program = parse(backgroundText, {ecmaVersion:'latest',sourceType:'module'});
const imports = new Map();
const initializers = [];
const body = backgroundText.split('');
// Link the complete entry script in a fresh realm. Only ESM import declarations
// are handled by the host. Every executable statement stays in its original order.
for (const node of program.body) {
  if (node.type !== 'ImportDeclaration') continue;
  const runtime = node.specifiers.length ? await import(new URL(node.source.value,extension)) : null;
  if (!runtime) initializers.push(new vm.Script(read(node.source.value), {filename:node.source.value}));
  for (const spec of node.specifiers) {
    if (spec.type !== 'ImportSpecifier' || !(spec.imported.name in runtime)) throw Error('Unsupported extension import');
    imports.set(spec.local.name, runtime[spec.imported.name]);
  }
  body.fill(' ',node.start,node.end);
}
const background = new vm.Script('"use strict";'+body.join(''),{filename:'extension/background.js'});
const event = () => ({addListener() {}});
export function loadBackground(context) {
  const fixture = {...context};
  const chrome = context.chrome ?? {};
  const tabs = chrome.tabs ?? {};
  for (const name of ['onCreated','onUpdated','onRemoved','onActivated']) tabs[name] ??= event();
  tabs.query ??= async()=>[];
  const host = {crypto, URL, structuredClone, setInterval(){}, setTimeout, clearTimeout,
    chrome:{...chrome,storage:{local:{},onChanged:event()},runtime:{...chrome.runtime,onStartup:event(),onMessage:event()},
      alarms:{onAlarm:event()},tabs},
    createControllerConnection:()=>({registerMessages(){},async connect(){}})};
  for (const [factory,name] of Object.entries({createExtensionStateStore:'store',createActiveTurnGate:'turnGate',
    createDecisionEvidenceRelay:'decisionEvidence',createExtensionAgentDiagnostics:'agentDiagnostics',
    createServerDeliveryInspector:'serverDeliveryInspector'})) {
    if (name in fixture) host[factory] = () => fixture[name];
  }
  Object.assign(context,Object.fromEntries(imports),fixture,host);
  for (const initializer of initializers) initializer.runInContext(context);
  background.runInContext(context);
  // Restore explicit collaborators shadowed by script function declarations.
  for (const [key,value] of Object.entries(fixture)) {
    if (typeof value === 'function') context[key]=value;
  }
  for (const key of ['authenticated','socket','lastError','controllerSwitching']) {
    if (key in fixture) vm.runInContext(key+' = globalThis.'+key,context);
  }
  return context;
}

export function loadPopup(context) {
  const select = context.document.querySelector;
  context.document.querySelector = id => {
    const node = select(id);
    if (node) node.addEventListener ??= ()=>{};
    return node;
  };
  let listener;
  context.URLSearchParams = URLSearchParams;
  context.chrome.runtime = {onMessage:{addListener(fn){listener=fn;}},sendMessage:()=>new Promise(()=>{})};
  vm.runInContext(read('popup.js'),context,{filename:'extension/popup.js'});
  return state=>listener({type:'bridge.state',payload:state});
}
