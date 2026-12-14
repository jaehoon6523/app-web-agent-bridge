import vm from "node:vm";
import { readFileSync } from "node:fs";
import { canonicalChatGptUrl, conversationIdFromUrl } from "../../extension/runtime/conversation.js";

const programs = ["runtime/diagnostic-projection.js", "content.js"].map(file =>
  new vm.Script(readFileSync(new URL("../../extension/" + file, import.meta.url), "utf8"), {filename:file}));

// Emulate only the host and the registered page provider. No content globals escape.
export function contentChannel({location, documentId, readMessages, submitPrompt, onTimer, onExtract}) {
  let listener, now = 100000;
  const window = {};
  window.top = window;
  const page = {
    provider:"CHATGPT_WEB", rootUrl:"https://chatgpt.com/",
    canonicalizeUrl:canonicalChatGptUrl, conversationIdFromUrl,
    readConversationIdentity:() => ({conversationUrl:canonicalChatGptUrl(location.href),
      conversationId:conversationIdFromUrl(location.href)}),
    assertContract() { if (!location.href || !documentId) throw Error("Missing page identity"); },
    inspectPageState:() => ({status:"READY", composerPresent:true}),
    resetEvidence() {}, evidence:() => ({selectorVersion:"fixture", selectorsUsed:{}}),
    readMessages, submitPrompt, mutationRoot:() => window,
    detectGeneration:() => false, findSendControl:() => ({state:"CONFIRMED_EMPTY_COMPOSER"}),
    extractAssistantResponse(element) { onExtract?.(); return element.textContent; },
    assistantCompletion:element => element.complete,
  };
  class Clock extends Date { static now() { return now; } }
  const runtime = {
    onMessage:{addListener(fn) { if (listener) throw Error("Duplicate registration"); listener = fn; }},
    async sendMessage(event) {
      if (!["agent.progress","agent.manualIntervention"].includes(event.type)) throw Error("Unexpected event "+event.type);
    },
  };
  const context = vm.createContext({
    window, document:{title:"fixture"}, location, chrome:{runtime}, crypto:{randomUUID:()=>documentId},
    WebBridgePageProviders:{resolve:url => url.startsWith(page.rootUrl) ? page : null},
    AbortController, DOMException, URL, Date:Clock,
    MutationObserver:class { observe() {} disconnect() {} },
    setTimeout(fn,ms) {
      const handle = setImmediate(() => { now += ms; onTimer?.(ms, now-100000); fn(); });
      return handle;
    },
    clearTimeout:clearImmediate,
  });
  for (const program of programs) program.runInContext(context);
  return message => new Promise((resolve,reject) => {
    let replied = false;
    const pending = listener(structuredClone(message), {}, value => {
      replied = true;
      resolve(structuredClone(value));
    });
    if (!pending && !replied) reject(Error("Unhandled message "+message.type));
  });
}
