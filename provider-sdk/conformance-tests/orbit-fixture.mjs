import {fixture as base} from './orbit-dom.mjs';
export function fixture(spec,options={}) {
  const env=base(spec,options);
  env.expected={conversationId:'or9',prompt:'independent orbit prompt',answer:'Orbital reply: independent orbit prompt'};
  env.documentKey=()=>`${env.doc.location.href}|${env.doc.orbitEpoch}`;
  env.seedHistory=()=>{const a=env.shell.append(env.node({tag:'li',attrs:{'data-orbit-entry':'','data-kind':'question'}}));a.append(env.node({tag:'p',attrs:{'data-orbit-text':''},text:'older'}));const b=env.shell.append(env.node({tag:'li',attrs:{'data-orbit-entry':'','data-kind':'answer'}}));b.append(env.node({tag:'p',attrs:{'data-orbit-text':''},text:'older answer'}));};
  env.duplicateComposer=()=>env.shell.append(env.node({tag:'input',attrs:{role:'combobox','data-orbit-compose':''},value:''}));
  const originalQuery=env.doc.querySelectorAll.bind(env.doc);
  env.doc.querySelectorAll=(selector)=>selector==='input[role="combobox"][data-orbit-compose]' ? env.shell.querySelectorAll(selector) : originalQuery(selector);
  env.input=env.composer;
  env.requireFreshLocalIds=true;
  return env;
}
