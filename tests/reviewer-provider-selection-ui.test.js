import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dirname, "..");

test("reviewer provider selection is explicit, preparation-bound, and keeps preparation on ChatGPT", async () => {
  const [html, app, server] = await Promise.all([
    readFile(path.join(root, "public", "index.html"), "utf8"),
    Promise.all(["app.js","dashboard-render.js"].map(file=>readFile(path.join(root,"public",file),"utf8"))).then(parts=>parts.join("\n")),
    readFile(path.join(root, "src", "server.js"), "utf8"),
  ]);

  assert.match(html, /id="judgeReviewerProvider"/u);
  assert.match(html, /id="criticReviewerProvider"/u);
  assert.doesNotMatch(html, /value="CLAUDE_WEB"/u);
  assert.match(html, /기존 ChatGPT 대화 URL \(선택\)/u);
  assert.match(app, /conversationUrl = \$\("conversationUrl"\)\.value\.trim\(\) \|\| "https:\/\/chatgpt\.com\/"/u);
  assert.match(app, /reviewers:\{\s*JUDGE:\{ provider:\$\("judgeReviewerProvider"\)\.value \},\s*CRITIC:\{ provider:\$\("criticReviewerProvider"\)\.value \}/su);
  assert.match(app, /workflow\.stage !== "START".*reviewerProvidersLocked/su);
  assert.match(app, /snapshot\?\.preflight\?\.project/su);
  assert.match(app, /candidate\.provider === reviewerBinding\.provider/su);
  assert.match(app, /\$\{candidate\.provider\} · tab/su);
  assert.match(server, /context\.reviewers \?\? auditSettings\.project\?\.reviewers/su);
});

test("reviewer controls consume the server list and preserve manual choices on refresh", async () => {
  const {dashboard} = await import("./helpers/dashboard-ui.mjs");
  const ui = await dashboard({
    workflow:{stage:"START",state:"START_IDLE"},runs:[],run:null,preparation:null,
    preflight:{checks:{extensionAuthenticated:true},reviewerProviders:["CHATGPT_WEB","NOVA_WEB"],
      defaultReviewerProvider:"CHATGPT_WEB"},commandCapabilities:[],
  });
  const judge = ui.elements.get("judgeReviewerProvider");
  const critic = ui.elements.get("criticReviewerProvider");
  assert.deepEqual([...judge.children].map(option=>option.value),["CHATGPT_WEB","NOVA_WEB"]);
  critic.value = "NOVA_WEB";
  ui.run("render()");
  assert.equal(critic.value,"NOVA_WEB");
  assert.equal(judge.value,"CHATGPT_WEB");
});
