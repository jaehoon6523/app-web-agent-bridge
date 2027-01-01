import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";

test("Edited draft and replaced editor have distinct diagnostics", async () => {
  const outcomes=[];
  for (const mode of ["edited","replaced"]) {

    class Element {
      innerText = "";
      isConnected = true;
      focus() {}
      getAttribute() { return null; }
      getBoundingClientRect() { return { width:300, height:50 }; }
    }
    let editor = new Element();
    const clicks = [];
    const button = new Element();
    button.click = () => clicks.push(editor.innerText);
    const document = {
      querySelectorAll(q) {
        if (q === '[data-testid="chat-input"][contenteditable="true"]') return [editor];
        if (q === 'button[data-testid="chat-input-send"]') return [button];
        return [];
      },
      createRange: () => ({selectNodeContents() {}}),
      execCommand(_cmd, _ui, text) { editor.innerText = text; return true; }
    };
    const ctx = vm.createContext({
      URL, document, setTimeout, clearTimeout, DOMException, console,
      window:{getSelection:()=>({removeAllRanges(){}, addRange(){}})},
      HTMLElement:Element, HTMLTextAreaElement:class {}, HTMLInputElement:class {},
      getComputedStyle:()=>({visibility:"visible",display:"block"})
    });
    for (const file of ["page-sdk.js","provider-definitions.js","response-text.js","page-provider-registry.js","providers/claude-page.js"]) {
      vm.runInContext(readFileSync(new URL("../extension/runtime/"+file, import.meta.url),"utf8"),ctx);
    }
    const provider = ctx.WebBridgePageProviders.provider("CLAUDE_WEB");
    const text = "Bridge prompt";
    let reached = false;
    const result = provider.submitPrompt(text, new AbortController().signal, {
      observe(stage) {
        if (stage !== "SEND_CONTROL" || reached) return;
        reached = true;
        if (mode === "edited") editor.innerText = "user draft";
        if (mode === "replaced") {
          editor.isConnected = false;
          editor = new Element();
          editor.innerText = text;
        }
      }
    });
    if (mode === "normal") {
      await result;
      assert.deepEqual(clicks,[text]);
    } else {
      const error = await result.then(()=>null, e=>e);
      assert.ok(reached, "Did not reach send control");
      assert.deepEqual(clicks,[], "Unexpected send after " + mode);
      assert.equal(editor.innerText,mode === "edited" ? "user draft" : text);
      assert.ok(error?.code);
      const details=error.details ?? error.evidence ?? {};
      outcomes.push([error.code,error.message,error.reason,details.reason,details.field,details.failedChecks,details.condition]);
    }
  }
  assert.notDeepEqual(outcomes[0],outcomes[1],"Failure causes indistinguishable in code, message and diagnostic fields");
});
