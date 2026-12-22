import {Element,fixtureMessage} from "../../tests/helpers/aud14-dom.js";

// Only the visible DOM and URL samples vary. No Page method is mocked.
export const samples=[
  {root:"https://chatgpt.com/",prefix:"/c/",extra:["/uc/item","/g/example/c/item","/c/WEB:temporary","/c/local-chatgpt%3Atest"],
    invalidURLs:["/c/a%2Fb","/uc/%ZZ"],editor:"#prompt-textarea",send:"button[data-testid='send-button']",stop:"button[data-testid='stop-button']",
    message(role,text,id){
      const {node,content,parent}=fixtureMessage(role,text,{id});
      for(const element of [node,content,parent])element.isConnected=true;
      if(role==="assistant")parent.attrs["data-talvt-turn-state"]="complete";
      return node;
    }},
  {root:"https://claude.ai/new",prefix:"/chat/",extra:["/new/","/settings","/chat/a%20b","/new/x"],
    editor:'[data-testid="chat-input"][contenteditable="true"]',send:'button[data-testid="chat-input-send"]',stop:'button[data-testid="stop-button"]',
    message(role,text,id){
      return new Control("DIV",{"data-testid":role+"-message","data-message-id":id,"aria-busy":"false"},text);
    }}
];

class Control extends Element {
  isConnected=true;
  disabled=false;
  getBoundingClientRect(){return {width:240,height:34}}
  compareDocumentPosition(other){return this.order<other.order?4:2}
  focus(){}
}

export function manifestDOM(spec){
  const {sample}=spec;
  const state={clicks:0,attempts:0,guards:0};
  const location={href:spec.rootUrl};
  const messages=[],buttons=new Control("FORM"),send=new Control("BUTTON"),stop=new Control("BUTTON");
  const input=new Control("DIV",{contenteditable:"true",role:"textbox"});
  const fields=[input];
  const doc={title:"",body:new Control("BODY"),location,visibilityState:"visible",hasFocus:()=>true,
    querySelector:q=>doc.querySelectorAll(q)[0]??null,
    querySelectorAll(q){
      if(q===sample.editor)return fields;
      if(q===sample.send)return [send];
      if(q===sample.stop && state.generating)return [stop];
      return messages.filter(node=>node.matches(q));
    },
    createRange:()=>({selectNodeContents(){}}),
    execCommand(command,_,text){
      if(command!=="insertText")return false;
      input.text=text;
      state.onInput?.();
      return true;
    }};
  input.focus=()=>{doc.activeElement=input};
  input.closest=q=>q==="form"?buttons:null;
  buttons.querySelectorAll=q=>q.split(", ").includes(sample.send)?[send]:[];
  function append(role,text){
    const node=sample.message(role,text,"message-"+messages.length);
    node.order=messages.length;
    messages.push(node);
  }
  const expected={conversationId:spec.id,prompt:"shared send 42",answer:"answer 42"};
  send.click=()=>{
    state.clicks++;
    append("user",input.innerText);
    input.text="";
    location.href=spec.url;
    append("assistant",expected.answer);
  };
  const globals={document:doc,location,HTMLElement:Control,HTMLTextAreaElement:class {},HTMLInputElement:class {},
    getComputedStyle:()=>({visibility:"visible",display:"block"}),
    window:{getSelection:()=>({removeAllRanges(){},addRange(){}})}};
  return {invalidURLs:sample.invalidURLs?.map(path=>spec.origin+path),globals,doc,state,expected,input,documentKey:()=>doc,
    context:{assertCanMutate(){state.guards++},observe(stage){if(stage==="SEND_ATTEMPTED")state.attempts++}},
    seedHistory:()=>append("assistant","old answer"),setGenerating:value=>{state.generating=value},
    duplicateComposer:()=>fields.push(new Control("DIV"))};
}
