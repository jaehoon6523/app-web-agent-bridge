// Synthetic DOM for the guide walkthrough. Adapt this file to the site's observed DOM.
export function fixture(spec) {
  const state = {clicks:0, messages:[], attempts:0, guards:0};
  const node = (extra={}) => ({isConnected:true,getClientRects:()=>[{}],getAttribute:()=>null,...extra});
  const input = node({value:"",dispatchEvent(){ state.onInput?.(); }});
  const send = node({click(){
    state.clicks++;
    doc.location.href = new URL(spec.rootUrl).origin + spec.conversationPrefix + "conv_1";
    for (const [role,innerText] of [["user",input.value],["assistant","fixture answer"]])
      state.messages.push(node({innerText,getAttribute:k=>k==="data-role"?role:null}));
    input.value="";
  }});
  const nodes = {textarea:[input],"button.send":[send],"button.stop":[],".login":[],"[data-role]":state.messages};
  const doc = {location:{href:spec.rootUrl},title:"Demo",body:node(),
    defaultView:{getComputedStyle:()=>({display:"block",visibility:"visible"}),Event:class {}},
    querySelector:()=>null,querySelectorAll:s=>nodes[s]??[]};
  const context = {attemptId:"fixture-attempt",assertCanMutate(){state.guards++},
    observe(event){if(event==="SEND_ATTEMPTED") state.attempts++}};
  return {doc,state,nodes,context,input,send,node,
    expected:{conversationId:"conv_1",prompt:"test prompt",answer:"fixture answer"},
    duplicateComposer(){nodes.textarea.push(node({value:""}))},
    setGenerating(on){nodes["button.stop"]=on?[node()]:[]},
    seedHistory(){state.messages.push(node({innerText:"fixture answer",getAttribute:k=>k==="data-role"?"assistant":null}))},
    documentKey:()=>doc};
}
