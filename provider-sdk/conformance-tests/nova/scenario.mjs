import {fixture as original} from "./fixture.mjs";
export function fixture(spec){
  const env=original(spec);
  const {main,node,state,doc,nodes}=env;
  return {...env,
    expected:{conversationId:"nv7",prompt:"hello",answer:"NOVA answer: hello"},
    documentKey:()=>doc.documentToken,
    duplicateComposer(){nodes.textarea.push(node({tag:"div",attrs:{...env.input.attrs}}))},
    setGenerating(on){state.generating=on},
    seedHistory(){
      const old=main.append(node({tag:"article",attrs:{"data-nova-message":"","data-speaker":"bot"}}));
      old.append(node({tag:"div",attrs:{"data-nova-body":""},text:"NOVA answer: hello"}));
    }
  };
}
