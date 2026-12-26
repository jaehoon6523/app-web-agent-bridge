import vm from "node:vm";
import { readFileSync } from "node:fs";

const extension = new URL("../extension/",import.meta.url);
const read = file => readFileSync(new URL(file,extension),"utf8");
const manifest = JSON.parse(read("manifest.json"));
export const contentSources = manifest.content_scripts[0].js.map(file=>[file,read(file)]);

export async function loadResponseRuntime(page) {
  // Tests install their own message listener before injecting the content entry point.
  for (const [file,source] of contentSources) {
    if (file==="content.js") return;
    await page.addScriptTag({content:source+"\n//# sourceURL="+file});
  }
  throw new Error("Manifest lacks content.js");
}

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
