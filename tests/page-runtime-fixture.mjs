import vm from "node:vm";
import { readFileSync } from "node:fs";

export function preparePageRuntime(context) {
  const text = context.ChatGptBridgeResponseText;
  const shared = context.WebBridgeResponseText;
  context.HTMLElement ??= class HTMLElement {};
  context.document ??= {querySelectorAll:()=>[]};
  for (const file of ["runtime/page-sdk.js","runtime/provider-definitions.js","runtime/response-text.js",
    "selectors/selector-version.js","selectors/composer-selectors.js","selectors/send-button-selectors.js",
    "selectors/stop-button-selectors.js","selectors/message-selectors.js"]) {
    if (file.startsWith("selectors/") && context.ChatGptBridgeSelectors?.resolveSendButtonState && context.ChatGptBridgeSelectors.groups?.message) continue;
    vm.runInNewContext(readFileSync(new URL("../extension/"+file,import.meta.url),"utf8"),context,{filename:file});
  }
  if (text) context.ChatGptBridgeResponseText = {...context.ChatGptBridgeResponseText,...text};
  if (shared) context.WebBridgeResponseText = {...context.WebBridgeResponseText,...shared};
}
