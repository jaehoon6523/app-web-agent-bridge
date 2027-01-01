---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 5.2 실행 진입점 및 브라우저 등록

[전체 명세](README.md)

## 5.2.1 package.json

| npm script | 실행 명령 | 구현 |
|---|---|---|
| <code>conversations:migrate</code> | <code>node scripts/migrate-conversations.mjs</code> | [scripts/migrate-conversations.mjs](../reference/modules/scripts/migrate-conversations.mjs.md) |
| <code>providers:sync</code> | <code>node scripts/sync-provider-catalog.mjs --write</code> | [scripts/sync-provider-catalog.mjs](../reference/modules/scripts/sync-provider-catalog.mjs.md) |
| <code>audit:blind-input</code> | <code>node scripts/blind-input.mjs</code> | [scripts/blind-input.mjs](../reference/modules/scripts/blind-input.mjs.md) |
| <code>providers:check</code> | <code>node scripts/sync-provider-catalog.mjs</code> | [scripts/sync-provider-catalog.mjs](../reference/modules/scripts/sync-provider-catalog.mjs.md) |
| <code>test:receipt</code> | <code>node scripts/run-with-receipt.mjs</code> | [scripts/run-with-receipt.mjs](../reference/modules/scripts/run-with-receipt.mjs.md) |
| <code>release:handoff</code> | <code>node --experimental-sqlite scripts/handoff-live-query.mjs</code> | [scripts/handoff-live-query.mjs](../reference/modules/scripts/handoff-live-query.mjs.md) |
| <code>verify:x4</code> | <code>node scripts/verify-x4-prompt.mjs</code> | [scripts/verify-x4-prompt.mjs](../reference/modules/scripts/verify-x4-prompt.mjs.md) |
| <code>test:isolated-extension</code> | <code>node --experimental-sqlite scripts/verify-isolated-extension.mjs</code> | [scripts/verify-isolated-extension.mjs](../reference/modules/scripts/verify-isolated-extension.mjs.md) |
| <code>start:live</code> | <code>node scripts/start-live.mjs</code> | [scripts/start-live.mjs](../reference/modules/scripts/start-live.mjs.md) |
| <code>plain:roles</code> | <code>node scripts/plain-role-loop.mjs</code> | [scripts/plain-role-loop.mjs](../reference/modules/scripts/plain-role-loop.mjs.md) |
| <code>test:worker-recovery</code> | <code>node --experimental-sqlite --test scripts/e2e/worker-recovery-browser.mjs</code> | [scripts/e2e/worker-recovery-browser.mjs](../reference/modules/scripts/e2e/worker-recovery-browser.mjs.md) |
| <code>test:batch07-policy</code> | <code>node --test scripts/batch07-cross-review-policy.test.mjs</code> | [scripts/batch07-cross-review-policy.test.mjs](../reference/modules/scripts/batch07-cross-review-policy.test.mjs.md) |
| <code>batch07:readiness</code> | <code>node scripts/batch07-cross-review-readiness.mjs</code> | [scripts/batch07-cross-review-readiness.mjs](../reference/modules/scripts/batch07-cross-review-readiness.mjs.md) |
| <code>batch07:validate</code> | <code>node scripts/batch07-isolated-api-validation.mjs</code> | [scripts/batch07-isolated-api-validation.mjs](../reference/modules/scripts/batch07-isolated-api-validation.mjs.md) |
| <code>batch07:verify</code> | <code>node scripts/batch07-v6-minimal-candidate-verify.mjs</code> | [scripts/batch07-v6-minimal-candidate-verify.mjs](../reference/modules/scripts/batch07-v6-minimal-candidate-verify.mjs.md) |
| <code>batch07:build</code> | <code>node scripts/build-batch07-deployment.mjs</code> | [scripts/build-batch07-deployment.mjs](../reference/modules/scripts/build-batch07-deployment.mjs.md) |
| <code>discover</code> | <code>node --test tests/generated/**/*.discovery.js</code> | — |
| <code>verify:spec</code> | <code>node --experimental-sqlite scripts/verify-spec.mjs</code> | [scripts/verify-spec.mjs](../reference/modules/scripts/verify-spec.mjs.md) |
| <code>start</code> | <code>node --experimental-sqlite src/server.js</code> | [src/server.js](../reference/modules/src/server.js.md) |
| <code>dev</code> | <code>node --experimental-sqlite --watch src/server.js</code> | [src/server.js](../reference/modules/src/server.js.md) |
| <code>demo</code> | <code>DEMO_MODE=true node --experimental-sqlite src/server.js</code> | [src/server.js](../reference/modules/src/server.js.md) |
| <code>demo:win</code> | <code>set DEMO_MODE=true&amp;&amp; node --experimental-sqlite src/server.js</code> | [src/server.js](../reference/modules/src/server.js.md) |
| <code>test</code> | <code>node scripts/run-tests.mjs</code> | [scripts/run-tests.mjs](../reference/modules/scripts/run-tests.mjs.md) |
| <code>test:audit-reality</code> | <code>node --test --experimental-test-isolation=none tests/audit-fixture-oracle.test.js tests/audit-fuzz.test.js tests/audit-known-regressions.test.js</code> | — |
| <code>test:contract</code> | <code>node --test tests/contract/dashboard-degraded-state.contract.test.js tests/contract/dashboard-data-knowledge.contract.test.js tests/contract/dashboard-action-capabilities.contract.test.js tests/contract/preparation-capabilities.contract.test.js tests/contract/web-dependency-state.contract.test.js</code> | — |
| <code>test:fault</code> | <code>node --test tests/fault/runtime-failure.test.js tests/fault/extension-failure.test.js tests/fault/reviewer-provider-failure.test.js tests/fault/state-projection-failure.test.js tests/fault/run-store-read-failure.test.js</code> | — |
| <code>test:tab-ux-browser</code> | <code>node scripts/preparation-tab-ux-browser.mjs</code> | [scripts/preparation-tab-ux-browser.mjs](../reference/modules/scripts/preparation-tab-ux-browser.mjs.md) |
| <code>test:ui</code> | <code>node scripts/ui-scenarios.mjs</code> | [scripts/ui-scenarios.mjs](../reference/modules/scripts/ui-scenarios.mjs.md) |
| <code>test:first-load</code> | <code>node scripts/e2e/with-browser.mjs --test --test-reporter=tap --test-concurrency=1 scripts/first-load-browser-suite.mjs</code> | [scripts/e2e/with-browser.mjs](../reference/modules/scripts/e2e/with-browser.mjs.md)<br>[scripts/first-load-browser-suite.mjs](../reference/modules/scripts/first-load-browser-suite.mjs.md) |
| <code>test:browser</code> | <code>node scripts/run-tests.mjs scripts/browser-extension-suite.mjs scripts/content-lifecycle-browser-suite.mjs scripts/delivery-terminal-browser-suite.mjs scripts/preparation-critical-suite.mjs scripts/first-load-browser-suite.mjs scripts/chatgpt-send-only-browser-suite.mjs &amp;&amp; npm run test:tab-ux-browser</code> | [scripts/browser-extension-suite.mjs](../reference/modules/scripts/browser-extension-suite.mjs.md)<br>[scripts/chatgpt-send-only-browser-suite.mjs](../reference/modules/scripts/chatgpt-send-only-browser-suite.mjs.md)<br>[scripts/content-lifecycle-browser-suite.mjs](../reference/modules/scripts/content-lifecycle-browser-suite.mjs.md)<br>[scripts/delivery-terminal-browser-suite.mjs](../reference/modules/scripts/delivery-terminal-browser-suite.mjs.md)<br>[scripts/first-load-browser-suite.mjs](../reference/modules/scripts/first-load-browser-suite.mjs.md)<br>[scripts/preparation-critical-suite.mjs](../reference/modules/scripts/preparation-critical-suite.mjs.md)<br>[scripts/run-tests.mjs](../reference/modules/scripts/run-tests.mjs.md) |
| <code>test:preparation-unattended</code> | <code>node --experimental-sqlite --test scripts/unattended-preparation-browser-suite.mjs</code> | [scripts/unattended-preparation-browser-suite.mjs](../reference/modules/scripts/unattended-preparation-browser-suite.mjs.md) |
| <code>test:turn-timeline</code> | <code>node scripts/run-tests.mjs scripts/same-turn-timeline-browser-suite.mjs</code> | [scripts/run-tests.mjs](../reference/modules/scripts/run-tests.mjs.md)<br>[scripts/same-turn-timeline-browser-suite.mjs](../reference/modules/scripts/same-turn-timeline-browser-suite.mjs.md) |
| <code>test:extension:native</code> | <code>node scripts/native-extension-suite.mjs</code> | [scripts/native-extension-suite.mjs](../reference/modules/scripts/native-extension-suite.mjs.md) |
| <code>test:critical</code> | <code>node scripts/preparation-critical-suite.mjs</code> | [scripts/preparation-critical-suite.mjs](../reference/modules/scripts/preparation-critical-suite.mjs.md) |
| <code>test:sabotage</code> | <code>node scripts/sabotage-critical-preparation.mjs</code> | [scripts/sabotage-critical-preparation.mjs](../reference/modules/scripts/sabotage-critical-preparation.mjs.md) |
| <code>test:integration</code> | <code>node --test --experimental-test-isolation=none tests/codex-runtime.new.test.js tests/web-runtime-core.new.test.js tests/web-extension-storage.new.test.js tests/sqlite-outbox.test.js tests/discussion-dispatcher.test.js tests/discussion-dispatcher-integrity.test.js tests/discussion-protocol-failure.test.js tests/server-cutover.test.js tests/dashboard-controller.test.js tests/recovery-scan.test.js</code> | — |
| <code>test:access</code> | <code>node scripts/check-test-access.mjs</code> | [scripts/check-test-access.mjs](../reference/modules/scripts/check-test-access.mjs.md) |
| <code>lint</code> | <code>node scripts/lint.js</code> | [scripts/lint.js](../reference/modules/scripts/lint.js.md) |
| <code>doctor</code> | <code>node scripts/doctor.js</code> | [scripts/doctor.js](../reference/modules/scripts/doctor.js.md) |
| <code>architecture:check</code> | <code>node scripts/architecture-check.js</code> | [scripts/architecture-check.js](../reference/modules/scripts/architecture-check.js.md) |
| <code>certify</code> | <code>node scripts/certify.js</code> | [scripts/certify.js](../reference/modules/scripts/certify.js.md) |
| <code>typecheck</code> | <code>tsc --pretty false</code> | — |
| <code>check</code> | <code>npm run lint &amp;&amp; npm run architecture:check &amp;&amp; npm run typecheck &amp;&amp; npm test</code> | — |
| <code>check:critical</code> | <code>npm run check &amp;&amp; npm run test:critical &amp;&amp; npm run test:sabotage</code> | — |
| <code>projection:rebuild</code> | <code>node scripts/projection-rebuild.js</code> | [scripts/projection-rebuild.js](../reference/modules/scripts/projection-rebuild.js.md) |
| <code>schema:generate</code> | <code>codex app-server generate-ts --out ./schemas &amp;&amp; codex app-server generate-json-schema --out ./schemas</code> | — |
| <code>repair:selectors</code> | <code>node scripts/repair-selectors.mjs</code> | [scripts/repair-selectors.mjs](../reference/modules/scripts/repair-selectors.mjs.md) |
| <code>diagnose:server</code> | <code>node --experimental-sqlite scripts/diagnose-server.mjs</code> | [scripts/diagnose-server.mjs](../reference/modules/scripts/diagnose-server.mjs.md) |
| <code>test:e2e:startup</code> | <code>node scripts/e2e/startup.mjs</code> | [scripts/e2e/startup.mjs](../reference/modules/scripts/e2e/startup.mjs.md) |
| <code>test:e2e:wave</code> | <code>node scripts/e2e/suite.mjs --wave-only</code> | [scripts/e2e/suite.mjs](../reference/modules/scripts/e2e/suite.mjs.md) |
| <code>test:e2e</code> | <code>node scripts/e2e/suite.mjs</code> | [scripts/e2e/suite.mjs](../reference/modules/scripts/e2e/suite.mjs.md) |
| <code>test:e2e:ci</code> | <code>node scripts/e2e/with-browser.mjs scripts/e2e/suite.mjs</code> | [scripts/e2e/suite.mjs](../reference/modules/scripts/e2e/suite.mjs.md)<br>[scripts/e2e/with-browser.mjs](../reference/modules/scripts/e2e/with-browser.mjs.md) |
| <code>test:e2e:tabs</code> | <code>node scripts/e2e/with-browser.mjs scripts/e2e/suite.mjs --flow=UF-12,UF-24,UF-25,UF-26</code> | [scripts/e2e/suite.mjs](../reference/modules/scripts/e2e/suite.mjs.md)<br>[scripts/e2e/with-browser.mjs](../reference/modules/scripts/e2e/with-browser.mjs.md) |
| <code>test:e2e:shutdown</code> | <code>node scripts/e2e/with-browser.mjs scripts/e2e/suite.mjs --flow=UF-04</code> | [scripts/e2e/suite.mjs](../reference/modules/scripts/e2e/suite.mjs.md)<br>[scripts/e2e/with-browser.mjs](../reference/modules/scripts/e2e/with-browser.mjs.md) |
| <code>test:e2e:worker-recovery</code> | <code>node --test scripts/e2e/worker-recovery-browser.mjs</code> | [scripts/e2e/worker-recovery-browser.mjs](../reference/modules/scripts/e2e/worker-recovery-browser.mjs.md) |
| <code>start:managed</code> | <code>node scripts/start-live.mjs</code> | [scripts/start-live.mjs](../reference/modules/scripts/start-live.mjs.md) |
| <code>plain:role-loop</code> | <code>node --experimental-sqlite scripts/plain-role-loop.mjs</code> | [scripts/plain-role-loop.mjs](../reference/modules/scripts/plain-role-loop.mjs.md) |
| <code>verify:plain-attachment-copy</code> | <code>node scripts/verify-plain-attachment-copy.mjs</code> | [scripts/verify-plain-attachment-copy.mjs](../reference/modules/scripts/verify-plain-attachment-copy.mjs.md) |
| <code>test:platform</code> | <code>node scripts/run-tests.mjs tests/e2e/graceful-shutdown.test.js tests/e2e/portability.test.js tests/e2e/active-worker-cleanup.test.js tests/e2e/preflight-readiness.test.js tests/e2e/execution-summary.test.js tests/platform/lifecycle.test.js tests/platform/persistence.test.js tests/platform/sqlite-database.test.js tests/platform/sqlite-startup.test.js tests/platform/code-change-history.test.js tests/platform/code-history-boundary.test.js tests/platform/code-history-worker-cleanup.test.js tests/platform/code-history-error-contract.test.js tests/platform/code-history-remaining.test.js tests/platform/code-history-owner.test.js tests/platform/code-history-http.test.js tests/platform/code-history-http-closure.test.js tests/platform/runner.test.js tests/platform/inherited-pipes.test.js tests/contract/network-lifecycle/http-headers.test.js tests/contract/network-lifecycle/socket-observation.test.js tests/contract/network-lifecycle/http-unrequested-shutdown.test.js tests/server-diagnostics.test.js</code> | [scripts/run-tests.mjs](../reference/modules/scripts/run-tests.mjs.md) |
| <code>test:platform:browser</code> | <code>node scripts/e2e/with-browser.mjs scripts/run-tests.mjs tests/platform/browser.contract.mjs</code> | [scripts/e2e/with-browser.mjs](../reference/modules/scripts/e2e/with-browser.mjs.md)<br>[scripts/run-tests.mjs](../reference/modules/scripts/run-tests.mjs.md) |
| <code>test:runtime-cleanup-contract</code> | <code>node scripts/run-tests.mjs tests/runtime-cleanup/contract.test.js tests/runtime-cleanup/representation.test.js</code> | [scripts/run-tests.mjs](../reference/modules/scripts/run-tests.mjs.md) |
| <code>test:history:budget</code> | <code>node --test tests/platform/history-budget.contract.mjs</code> | — |
| <code>verify:delivery-recovery</code> | <code>node scripts/verify-delivery-recovery.mjs</code> | [scripts/verify-delivery-recovery.mjs](../reference/modules/scripts/verify-delivery-recovery.mjs.md) |
| <code>recover:parked-query</code> | <code>node --experimental-sqlite scripts/recover-parked-query.mjs</code> | [scripts/recover-parked-query.mjs](../reference/modules/scripts/recover-parked-query.mjs.md) |
| <code>verify:all</code> | <code>node --experimental-sqlite scripts/verify-all.mjs</code> | [scripts/verify-all.mjs](../reference/modules/scripts/verify-all.mjs.md) |
| <code>verify:p1</code> | <code>node --experimental-sqlite scripts/verify-all.mjs --scope=p1 --discovery-concurrency=2</code> | [scripts/verify-all.mjs](../reference/modules/scripts/verify-all.mjs.md) |
| <code>verify:p1:repeat</code> | <code>node scripts/repeat-verify-p1.mjs</code> | [scripts/repeat-verify-p1.mjs](../reference/modules/scripts/repeat-verify-p1.mjs.md) |
| <code>diagnose:windows</code> | <code>node scripts/windows-diagnostics.mjs</code> | [scripts/windows-diagnostics.mjs](../reference/modules/scripts/windows-diagnostics.mjs.md) |
| <code>test:browser:core</code> | <code>node scripts/run-tests.mjs scripts/browser-extension-suite.mjs scripts/content-lifecycle-browser-suite.mjs scripts/delivery-terminal-browser-suite.mjs scripts/preparation-critical-suite.mjs scripts/first-load-browser-suite.mjs scripts/chatgpt-send-only-browser-suite.mjs</code> | [scripts/browser-extension-suite.mjs](../reference/modules/scripts/browser-extension-suite.mjs.md)<br>[scripts/chatgpt-send-only-browser-suite.mjs](../reference/modules/scripts/chatgpt-send-only-browser-suite.mjs.md)<br>[scripts/content-lifecycle-browser-suite.mjs](../reference/modules/scripts/content-lifecycle-browser-suite.mjs.md)<br>[scripts/delivery-terminal-browser-suite.mjs](../reference/modules/scripts/delivery-terminal-browser-suite.mjs.md)<br>[scripts/first-load-browser-suite.mjs](../reference/modules/scripts/first-load-browser-suite.mjs.md)<br>[scripts/preparation-critical-suite.mjs](../reference/modules/scripts/preparation-critical-suite.mjs.md)<br>[scripts/run-tests.mjs](../reference/modules/scripts/run-tests.mjs.md) |
| <code>verify:browser-install</code> | <code>node scripts/verification-browser.mjs</code> | [scripts/verification-browser.mjs](../reference/modules/scripts/verification-browser.mjs.md) |

## 5.2.2 Manifest V3

~~~json
{
  "manifest_version": 3,
  "name": "Codex / ChatGPT Web Agent Bridge",
  "version": "0.2.144",
  "description": "로컬 Bridge와 AI 웹 서비스를 연결하여 Worker·Judge·Critic 간 자연어 협업, 작업 검토 및 응답 전달을 지원합니다.",
  "minimum_chrome_version": "116",
  "permissions": [
    "storage",
    "tabs",
    "scripting",
    "alarms"
  ],
  "host_permissions": [
    "https://chatgpt.com/*",
    "https://claude.ai/*"
  ],
  "background": {
    "service_worker": "bridge-prompt-recovery-worker.js",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": [
        "https://chatgpt.com/*",
        "https://claude.ai/*"
      ],
      "js": [
        "selectors/selector-version.js",
        "selectors/composer-selectors.js",
        "selectors/send-button-selectors.js",
        "selectors/stop-button-selectors.js",
        "selectors/message-selectors.js",
        "runtime/diagnostic-projection.js",
        "runtime/manual-followup.js",
        "runtime/turn-timeline.js",
        "runtime/response-text.js",
        "runtime/page-sdk.js",
        "runtime/provider-definitions.js",
        "runtime/page-provider-registry.js",
        "runtime/providers/chatgpt-page.js",
        "runtime/learned-composer.js",
        "runtime/providers/claude-page.js",
        "runtime/assistant-response.js",
        "content.js"
      ],
      "run_at": "document_idle"
    },
    {
      "matches": [
        "https://chatgpt.com/*"
      ],
      "js": [
        "runtime/composer-edit-guard.js"
      ],
      "run_at": "document_start"
    }
  ],
  "action": {
    "default_title": "Codex / ChatGPT Web Agent Bridge",
    "default_popup": "popup.html"
  },
  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'self'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*"
  }
}
~~~

## 5.2.3 문서별 리소스 · DOM 요소
**public/delivery-recovery.html**

| 요소 | 속성 |
|---|---|
| <code>link</code> | <code>rel="stylesheet" href="delivery-recovery.css"</code> |
| <code>a</code> | <code>href="/"</code> |
| <code>p</code> | <code>id="recordStatus"</code> |
| <code>p</code> | <code>id="target"</code> |
| <code>p</code> | <code>id="serverState"</code> |
| <code>p</code> | <code>id="extensionState"</code> |
| <code>p</code> | <code>id="arrivalState"</code> |
| <code>p</code> | <code>id="completionState"</code> |
| <code>p</code> | <code>id="persistenceState"</code> |
| <code>p</code> | <code>id="ackState"</code> |
| <code>p</code> | <code>id="chatgptState"</code> |
| <code>p</code> | <code>id="actionState"</code> |
| <code>a</code> | <code>id="conversation" hidden target="_blank" rel="noopener"</code> |
| <code>button</code> | <code>id="inspect"</code> |
| <code>button</code> | <code>id="inspectPrompt" hidden</code> |
| <code>button</code> | <code>id="verifyCopiedPrompt" hidden</code> |
| <code>button</code> | <code>id="verifyAssistantCopy" hidden</code> |
| <code>button</code> | <code>id="inspectOriginalPrompt" hidden</code> |
| <code>button</code> | <code>id="inspectMessageControls" hidden</code> |
| <code>button</code> | <code>id="parkObservedDelivery" hidden</code> |
| <code>button</code> | <code>id="openPromptTab" hidden</code> |
| <code>button</code> | <code>id="verifyAttachment" hidden</code> |
| <code>button</code> | <code>id="recoverPlainDiff" hidden</code> |
| <code>p</code> | <code>id="promptInspection" role="status"</code> |
| <code>p</code> | <code>id="status" role="status"</code> |
| <code>pre</code> | <code>id="owner"</code> |
| <code>pre</code> | <code>id="details"</code> |
| <code>button</code> | <code>id="ack" hidden</code> |
| <code>p</code> | <code>id="preparationRecovery" hidden</code> |
| <code>section</code> | <code>id="discardPanel" hidden</code> |
| <code>h2</code> | <code>id="discardTitle"</code> |
| <code>label</code> | <code>id="pageUnknownLabel" hidden</code> |
| <code>input</code> | <code>id="pageUnknown" type="checkbox"</code> |
| <code>span</code> | <code>id="pageUnknownText"</code> |
| <code>button</code> | <code>id="discard" disabled</code> |
| <code>script</code> | <code>type="module" src="delivery-recovery.js"</code> |

**public/extension-pairing.html**

| 요소 | 속성 |
|---|---|
| <code>link</code> | <code>rel="stylesheet" href="delivery-recovery.css"</code> |
| <code>a</code> | <code>href="/"</code> |
| <code>p</code> | <code>id="state" role="status"</code> |
| <code>p</code> | <code>id="current"</code> |
| <code>p</code> | <code>id="candidate"</code> |
| <code>input</code> | <code>id="confirm" type="checkbox"</code> |
| <code>button</code> | <code>id="approve" disabled</code> |
| <code>button</code> | <code>id="refresh" type="button"</code> |
| <code>script</code> | <code>type="module" src="extension-pairing.js"</code> |

**public/index.html**

| 요소 | 속성 |
|---|---|
| <code>link</code> | <code>rel="stylesheet" href="styles.css"</code> |
| <code>link</code> | <code>rel="stylesheet" href="workspace.css"</code> |
| <code>a</code> | <code>class="skip-link" href="#mainContent"</code> |
| <code>div</code> | <code>id="systemHealth" class="signals system-health" aria-label="시스템 상태"</code> |
| <code>span</code> | <code>id="apiHealth" class="health"</code> |
| <code>p</code> | <code>id="apiHealthDetail"</code> |
| <code>span</code> | <code>id="sessionHealth" class="health"</code> |
| <code>p</code> | <code>id="sessionHealthDetail"</code> |
| <code>span</code> | <code>id="engineHealth" class="health"</code> |
| <code>p</code> | <code>id="engineHealthDetail"</code> |
| <code>span</code> | <code>id="channelHealth" class="health"</code> |
| <code>p</code> | <code>id="channelHealthDetail"</code> |
| <code>button</code> | <code>id="openStudioSearch" type="button" aria-keyshortcuts="Control+k Meta+k"</code> |
| <code>input</code> | <code>id="studioExplorerToggle" type="checkbox" checked</code> |
| <code>input</code> | <code>id="studioExplorerWidth" type="range" min="176" max="340" step="8" value="240"</code> |
| <code>input</code> | <code>id="studioInspectorToggle" type="checkbox" checked</code> |
| <code>input</code> | <code>id="studioInspectorWidth" type="range" min="224" max="424" step="8" value="280"</code> |
| <code>div</code> | <code>id="studioWorkspace" class="layout"</code> |
| <code>span</code> | <code>id="studioExplorerGrip" class="studio-panel-grip" aria-hidden="true"</code> |
| <code>h2</code> | <code>id="studioExplorerTitle" class="studio-pane-title"</code> |
| <code>button</code> | <code>id="toggleProjectNavigation" type="button" aria-controls="projectNavigation" aria-expanded="false"</code> |
| <code>div</code> | <code>id="projectNavigation"</code> |
| <code>input</code> | <code>id="historySearch" type="search" placeholder="작업명 · 작업 ID · 프로젝트 경로"</code> |
| <code>select</code> | <code>id="historyStatusFilter"</code> |
| <code>button</code> | <code>id="historyClearFilters" type="button" hidden</code> |
| <code>p</code> | <code>id="historyFilterSummary" class="muted" role="status"</code> |
| <code>button</code> | <code>id="openConversationLibrary" type="button" aria-haspopup="dialog" aria-controls="conversationLibrary"</code> |
| <code>button</code> | <code>id="newRun" disabled</code> |
| <code>p</code> | <code>id="newRunReason" class="muted"</code> |
| <code>button</code> | <code>id="openPlainWorker" type="button" hidden aria-controls="plainWorkerPanel" aria-expanded="false"</code> |
| <code>button</code> | <code>id="openActivePreparation" type="button" aria-describedby="newRunReason" hidden</code> |
| <code>button</code> | <code>id="showUnfinishedRun" hidden</code> |
| <code>nav</code> | <code>id="runList" aria-label="실행 선택"</code> |
| <code>p</code> | <code>id="historyEmpty" class="muted" hidden</code> |
| <code>main</code> | <code>id="mainContent"</code> |
| <code>span</code> | <code>id="studioWorkspacePath" class="studio-path"</code> |
| <code>h2</code> | <code>id="connectionHeading"</code> |
| <code>button</code> | <code>id="refreshDashboard" type="button"</code> |
| <code>p</code> | <code>id="connectionNotice" role="status" aria-live="polite"</code> |
| <code>p</code> | <code>id="dashboardPageError" class="page-error" role="alert" hidden</code> |
| <code>ol</code> | <code>id="workflow" class="workflow" aria-label="작업 단계"</code> |
| <code>li</code> | <code>id="stepCollect"</code> |
| <code>li</code> | <code>id="stepReview"</code> |
| <code>li</code> | <code>id="stepStartWork"</code> |
| <code>li</code> | <code>id="stepWork"</code> |
| <code>span</code> | <code>id="stepWorkBadge" class="step-badge" hidden aria-label="판단 대기 중"</code> |
| <code>li</code> | <code>id="stepResult"</code> |
| <code>section</code> | <code>id="preparationOutcome" class="preparation-outcome" aria-labelledby="preparationOutcomeTitle" hidden</code> |
| <code>h2</code> | <code>id="preparationOutcomeTitle" tabindex="-1"</code> |
| <code>dd</code> | <code>id="preparationResponseState"</code> |
| <code>dd</code> | <code>id="preparationAckState"</code> |
| <code>dd</code> | <code>id="preparationClosureState"</code> |
| <code>dd</code> | <code>id="preparationTabState"</code> |
| <code>p</code> | <code>id="preparationOutcomeReason"</code> |
| <code>span</code> | <code>id="preparationOutcomeNext"</code> |
| <code>button</code> | <code>id="reconcilePreparationOutcome" type="button" hidden</code> |
| <code>section</code> | <code>id="projectOverview" hidden aria-labelledby="overviewTitle"</code> |
| <code>h1</code> | <code>id="overviewTitle"</code> |
| <code>p</code> | <code>id="overviewPath" class="muted"</code> |
| <code>p</code> | <code>id="overviewConversation" class="muted"</code> |
| <code>p</code> | <code>id="overviewSummary"</code> |
| <code>button</code> | <code>id="newProjectTask" type="button" class="primary"</code> |
| <code>button</code> | <code>id="openProjectBlocker" type="button" hidden</code> |
| <code>p</code> | <code>id="overviewReason" class="muted" role="status"</code> |
| <code>div</code> | <code>id="overviewTasks"</code> |
| <code>section</code> | <code>id="projectPanel" hidden aria-labelledby="projectHeading"</code> |
| <code>h1</code> | <code>id="projectHeading"</code> |
| <code>p</code> | <code>id="projectLead" class="muted"</code> |
| <code>div</code> | <code>id="preparationException" class="flow-band" hidden</code> |
| <code>form</code> | <code>id="projectForm" novalidate</code> |
| <code>p</code> | <code>id="preparationObjective"</code> |
| <code>p</code> | <code>id="preparationProjectPath" class="muted"</code> |
| <code>button</code> | <code>id="proposeRequirements" type="button" hidden disabled</code> |
| <code>p</code> | <code>id="proposalStatus" class="flow-status" role="status"</code> |
| <code>div</code> | <code>id="proposalSummary" class="flow-card"</code> |
| <code>div</code> | <code>id="proposalSummaryContent"</code> |
| <code>details</code> | <code>class="discussion-fold" id="preparationDiscussion"</code> |
| <code>div</code> | <code>id="preparationDiscussionBody"</code> |
| <code>details</code> | <code>id="preparationStoredResponse" hidden</code> |
| <code>p</code> | <code>id="preparationStoredResponseState" class="muted"</code> |
| <code>pre</code> | <code>id="preparationStoredResponseBody"</code> |
| <code>details</code> | <code>class="flow-fold" id="requirementsFold" open</code> |
| <code>div</code> | <code>id="projectRequirements"</code> |
| <code>aside</code> | <code>id="preparationRequirementInspector" class="flow-band" aria-labelledby="preparationRequirementTitle" hidden</code> |
| <code>h3</code> | <code>id="preparationRequirementTitle"</code> |
| <code>p</code> | <code>id="preparationRequirementAcceptance"</code> |
| <code>p</code> | <code>id="preparationRequirementState" class="muted"</code> |
| <code>p</code> | <code>id="reviewerProviderSummary" class="muted"</code> |
| <code>div</code> | <code>id="proposalQuestion" class="flow-card"</code> |
| <code>textarea</code> | <code>id="proposalFeedback" rows="3" placeholder="확인 질문에 답하거나 합의 내용을 수정하세요."</code> |
| <code>button</code> | <code>id="reviseRequirements" type="button" disabled</code> |
| <code>button</code> | <code>id="saveProject" type="submit" class="primary" disabled</code> |
| <code>button</code> | <code>id="closeProject" type="button" disabled</code> |
| <code>button</code> | <code>id="reloadProject" type="button" class="quiet-action"</code> |
| <code>p</code> | <code>id="projectStatus" role="status"</code> |
| <code>button</code> | <code>id="openPreparationConversation" type="button"</code> |
| <code>details</code> | <code>id="preparationDiagnostics" class="technical-diagnostics"</code> |
| <code>div</code> | <code>id="preparationDiagnosticsBody"</code> |
| <code>p</code> | <code>id="preparationPersistence" class="persistence-status" role="status"</code> |
| <code>section</code> | <code>id="plainWorkerPanel" hidden</code> |
| <code>textarea</code> | <code>id="plainWorkerObjective" rows="4"</code> |
| <code>details</code> | <code>id="plainWorkerTodoInputs"</code> |
| <code>input</code> | <code>id="plainWorkerTodoEnabled" type="checkbox"</code> |
| <code>input</code> | <code>id="plainWorkerTodoWorkerTitle" maxlength="512"</code> |
| <code>textarea</code> | <code>id="plainWorkerTodoWorkerCriteria" rows="2" maxlength="4000"</code> |
| <code>input</code> | <code>id="plainWorkerTodoJudgeTitle" maxlength="512"</code> |
| <code>textarea</code> | <code>id="plainWorkerTodoJudgeCriteria" rows="2" maxlength="4000"</code> |
| <code>input</code> | <code>id="plainWorkerTodoCriticTitle" maxlength="512"</code> |
| <code>textarea</code> | <code>id="plainWorkerTodoCriticCriteria" rows="2" maxlength="4000"</code> |
| <code>input</code> | <code>id="plainWorkerInputFile" type="file" accept=".json,application/json"</code> |
| <code>textarea</code> | <code>id="plainWorkerCoverageContract" rows="8" maxlength="32000" placeholder="기능별 파일, 확인할 함수, 호출부와 테스트 범위를 붙여 넣으세요."</code> |
| <code>input</code> | <code>id="plainWorkerRoot"</code> |
| <code>select</code> | <code>id="plainWorkerReviewerOrder"</code> |
| <code>input</code> | <code>id="plainWorkerExpectedDiffBytes" inputmode="numeric" type="number" min="1" max="1048576"</code> |
| <code>input</code> | <code>id="plainWorkerIndependentOnly" type="checkbox"</code> |
| <code>input</code> | <code>id="plainWorkerExpectedDiffSha256" autocomplete="off" spellcheck="false"</code> |
| <code>fieldset</code> | <code>id="plainWorkerTabPreflight"</code> |
| <code>button</code> | <code>id="refreshPlainReviewTabs" type="button"</code> |
| <code>p</code> | <code>id="plainReviewTabsStatus" role="status"</code> |
| <code>section</code> | <code>id="bridgeTabLifecycle" aria-label="Bridge 작업 탭 정리"</code> |
| <code>p</code> | <code>id="bridgeOwnedTabsSummary" role="status"</code> |
| <code>button</code> | <code>id="cleanupEligibleBridgeTabs" type="button" disabled</code> |
| <code>div</code> | <code>id="bridgeOwnedTabsList"</code> |
| <code>pre</code> | <code>id="bridgeOwnedTabsStatus"</code> |
| <code>button</code> | <code>id="restorePlainReviewReceiver" type="button"</code> |
| <code>button</code> | <code>id="preparePlainReviewTab" type="button" hidden</code> |
| <code>button</code> | <code>id="prepareFreshPlainReviewTab" type="button" hidden</code> |
| <code>label</code> | <code>id="plainStartReviewerTabLabel" for="plainStartReviewerTab"</code> |
| <code>select</code> | <code>id="plainStartReviewerTab"</code> |
| <code>button</code> | <code>id="preflightPlainStartReviewerTab" type="button"</code> |
| <code>p</code> | <code>id="plainStartReviewerTabStatus" role="status"</code> |
| <code>button</code> | <code>id="inspectPlainComposer" type="button" hidden</code> |
| <code>pre</code> | <code>id="plainComposerFingerprint" aria-live="polite"</code> |
| <code>button</code> | <code>id="clearVerifiedUnsentDraft" type="button" hidden</code> |
| <code>button</code> | <code>id="clearVerifiedReviewCopy" type="button" hidden</code> |
| <code>pre</code> | <code>id="plainProtectedDelivery" aria-live="polite"</code> |
| <code>input</code> | <code>id="plainProtectedTabId" inputmode="numeric"</code> |
| <code>input</code> | <code>id="plainProtectedDocumentId" autocomplete="off" spellcheck="false"</code> |
| <code>button</code> | <code>id="inspectPlainProtectedComposer" type="button"</code> |
| <code>pre</code> | <code>id="plainProtectedComposer" aria-live="polite"</code> |
| <code>button</code> | <code>id="startPlainWorker" type="button"</code> |
| <code>button</code> | <code>id="resumeSeedOnlyTodoRun" type="button" hidden</code> |
| <code>button</code> | <code>id="resumePlainJudge" type="button" hidden</code> |
| <code>button</code> | <code>id="resumeInitialPlainJudge" type="button" hidden</code> |
| <code>button</code> | <code>id="resumeAcknowledgedPlainJudge" type="button" hidden</code> |
| <code>button</code> | <code>id="resumePlainCrossReview" type="button" hidden</code> |
| <code>select</code> | <code>id="plainWorkerRunSelect"</code> |
| <code>p</code> | <code>id="plainWorkerStatus" role="status"</code> |
| <code>pre</code> | <code>id="plainWorkerTodoLedger" aria-live="polite"</code> |
| <code>div</code> | <code>id="plainWorkerTimeline" aria-live="polite"</code> |
| <code>pre</code> | <code>id="plainWorkerTaggedMessages"</code> |
| <code>details</code> | <code>id="plainWorkerEvidence" hidden</code> |
| <code>pre</code> | <code>id="plainWorkerTranscript"</code> |
| <code>section</code> | <code>id="startPanel"</code> |
| <code>h1</code> | <code>id="startHeading"</code> |
| <code>section</code> | <code>id="startProgress" hidden aria-live="polite" aria-atomic="true"</code> |
| <code>h2</code> | <code>id="startProgressTitle"</code> |
| <code>p</code> | <code>id="startProgressDetail"</code> |
| <code>form</code> | <code>id="startForm"</code> |
| <code>textarea</code> | <code>id="objective" rows="4" required placeholder="예: 채팅 앱에서 메시지를 보낼 수 있게 해 줘."</code> |
| <code>input</code> | <code>id="startRoot" required placeholder="폴더를 선택하거나 경로를 입력하세요"</code> |
| <code>button</code> | <code>id="chooseFolder" disabled type="button"</code> |
| <code>p</code> | <code>id="folderStatus" class="muted" role="status"</code> |
| <code>input</code> | <code>id="conversationUrl" type="url" placeholder="비워 두면 새 대화를 엽니다"</code> |
| <code>div</code> | <code>id="projectConversationPanel" class="flow-band" hidden</code> |
| <code>input</code> | <code>id="reuseProjectConversation" type="checkbox"</code> |
| <code>p</code> | <code>id="projectConversationDetail"</code> |
| <code>a</code> | <code>id="projectConversationLink" target="_blank" rel="noopener noreferrer"</code> |
| <code>select</code> | <code>id="judgeReviewerProvider"</code> |
| <code>select</code> | <code>id="criticReviewerProvider"</code> |
| <code>input</code> | <code>id="structuredCodeChange" type="checkbox"</code> |
| <code>input</code> | <code>id="autoApprovePreparation" type="checkbox"</code> |
| <code>input</code> | <code>id="acceptPlainTextDiscussion" type="checkbox" aria-describedby="plainTextDiscussionHelp"</code> |
| <code>p</code> | <code>id="plainTextDiscussionHelp" class="muted"</code> |
| <code>input</code> | <code>id="plainTextAdvisory" type="checkbox" aria-describedby="plainTextAdvisoryHelp"</code> |
| <code>p</code> | <code>id="plainTextAdvisoryHelp" class="muted"</code> |
| <code>button</code> | <code>id="planRun" disabled type="submit" class="primary"</code> |
| <code>p</code> | <code>id="followUpSource" class="muted" hidden</code> |
| <code>button</code> | <code>id="startRun" hidden type="button" disabled</code> |
| <code>p</code> | <code>id="startReason" class="muted"</code> |
| <code>section</code> | <code>id="discardPanel" hidden class="recovery-panel"</code> |
| <code>h2</code> | <code>id="discardHeading"</code> |
| <code>p</code> | <code>id="discardExplanation"</code> |
| <code>p</code> | <code>id="discardDelivery" class="muted"</code> |
| <code>input</code> | <code>id="discardUnresolved" type="checkbox"</code> |
| <code>span</code> | <code>id="discardConsent"</code> |
| <code>input</code> | <code>id="discardNoResend" type="checkbox"</code> |
| <code>label</code> | <code>id="discardPageRisk" hidden</code> |
| <code>input</code> | <code>id="discardPageUnconfirmed" type="checkbox"</code> |
| <code>textarea</code> | <code>id="discardReason" rows="3"</code> |
| <code>button</code> | <code>id="discardDeliveryButton" type="button"</code> |
| <code>div</code> | <code>id="startRecovery"</code> |
| <code>button</code> | <code>id="cancelInitialPreparation" type="button" hidden</code> |
| <code>section</code> | <code>id="runPanel" hidden</code> |
| <code>p</code> | <code>id="runStageHeading" class="eyebrow"</code> |
| <code>p</code> | <code>id="runContext" class="muted"</code> |
| <code>h1</code> | <code>id="runObjective"</code> |
| <code>p</code> | <code>id="runFollowUp" class="muted"</code> |
| <code>button</code> | <code>id="openFollowUp" type="button" hidden</code> |
| <code>strong</code> | <code>id="runStatus"</code> |
| <code>p</code> | <code>id="runReason"</code> |
| <code>div</code> | <code>id="runRoleSummary" class="run-role-summary" aria-label="현재 역할과 provider 상태"</code> |
| <code>p</code> | <code>id="runWorkerRole" class="run-role health"</code> |
| <code>p</code> | <code>id="runJudgeRole" class="run-role health"</code> |
| <code>p</code> | <code>id="runCriticRole" class="run-role health"</code> |
| <code>p</code> | <code>id="runTime" class="muted"</code> |
| <code>section</code> | <code>id="runWorkerConsole" class="flow-band" aria-labelledby="runWorkerConsoleTitle" hidden</code> |
| <code>h2</code> | <code>id="runWorkerConsoleTitle"</code> |
| <code>p</code> | <code>id="runWorkerConsoleState"</code> |
| <code>p</code> | <code>id="runWorkerConsoleCandidate" class="muted"</code> |
| <code>p</code> | <code>id="runWorkerConsoleFailure" class="muted" hidden</code> |
| <code>section</code> | <code>id="runPrimaryTier" class="run-action-tier run-action-primary" hidden</code> |
| <code>div</code> | <code>id="runPrimaryActionSlot" class="actions"</code> |
| <code>p</code> | <code>id="runPrimaryActionReason" class="muted"</code> |
| <code>section</code> | <code>id="runContextTier" class="run-action-tier" hidden</code> |
| <code>section</code> | <code>id="workerInterventionPanel" class="flow-band" hidden</code> |
| <code>select</code> | <code>id="workerInterventionKind"</code> |
| <code>textarea</code> | <code>id="workerInterventionText" rows="3" maxlength="4000" placeholder="현재 승인 범위 안에서 Worker가 지금 알아야 할 내용을 적으세요."</code> |
| <code>button</code> | <code>id="sendWorkerIntervention" type="button" disabled</code> |
| <code>p</code> | <code>id="workerInterventionStatus" class="muted" role="status"</code> |
| <code>section</code> | <code>id="decisionPanel" class="flow-band" hidden</code> |
| <code>div</code> | <code>id="decisionQuestions"</code> |
| <code>button</code> | <code>id="submitDecision" type="button" disabled</code> |
| <code>p</code> | <code>id="decisionStatus" role="status"</code> |
| <code>section</code> | <code>id="reviewDiscussionPanel" class="flow-band" hidden</code> |
| <code>select</code> | <code>id="reviewDiscussionRole"</code> |
| <code>textarea</code> | <code>id="reviewDiscussionText" rows="3" maxlength="4000" placeholder="현재 변경사항이나 감사 의견에 대해 자유롭게 질문하세요."</code> |
| <code>button</code> | <code>id="sendReviewDiscussion" type="button" disabled</code> |
| <code>p</code> | <code>id="reviewDiscussionStatus" class="muted" role="status"</code> |
| <code>section</code> | <code>id="runRecoveryTier" class="run-action-tier run-action-recovery" hidden</code> |
| <code>div</code> | <code>id="reviewDiscussionRecovery" hidden class="recovery-panel"</code> |
| <code>p</code> | <code>id="reviewDiscussionRecoveryDetail" class="muted"</code> |
| <code>input</code> | <code>id="reviewDiscussionUnresolved" type="checkbox"</code> |
| <code>input</code> | <code>id="reviewDiscussionNoResend" type="checkbox"</code> |
| <code>textarea</code> | <code>id="reviewDiscussionDiscardReason" rows="2"</code> |
| <code>button</code> | <code>id="discardReviewDiscussion" type="button" disabled</code> |
| <code>div</code> | <code>id="reviewBindingRecoveryHost"</code> |
| <code>section</code> | <code>id="recoveryPanel" hidden</code> |
| <code>button</code> | <code>id="reconcileRun" type="button" disabled</code> |
| <code>pre</code> | <code>id="reconcileResult" role="status" aria-live="polite"</code> |
| <code>input</code> | <code>id="recoveryConfirm" type="checkbox"</code> |
| <code>button</code> | <code>id="abandonRun" disabled</code> |
| <code>details</code> | <code>id="runSecondaryTier" class="run-action-tier"</code> |
| <code>div</code> | <code>id="runSecondaryActionSlot" class="actions"</code> |
| <code>button</code> | <code>id="stopRun" disabled</code> |
| <code>button</code> | <code>id="retryRun" disabled title="복구 가능한 Worker 실패에서 활성화됩니다."</code> |
| <code>button</code> | <code>id="applyCode" disabled</code> |
| <code>button</code> | <code>id="continueProject" type="button" hidden</code> |
| <code>button</code> | <code>id="exportEvidence" disabled</code> |
| <code>button</code> | <code>id="deleteRun" disabled</code> |
| <code>p</code> | <code>id="stopReason" class="muted"</code> |
| <code>p</code> | <code>id="commandReason" class="muted"</code> |
| <code>div</code> | <code>id="runSecondaryContent"</code> |
| <code>details</code> | <code>id="runTechnicalTier" class="run-action-tier technical-diagnostics"</code> |
| <code>div</code> | <code>id="runTechnicalSlot"</code> |
| <code>p</code> | <code>id="workerProvenance" class="muted"</code> |
| <code>p</code> | <code>id="commandResult" class="studio-command-feedback" role="status"</code> |
| <code>button</code> | <code>id="showConversation" aria-pressed="true"</code> |
| <code>button</code> | <code>id="showPreparationHistory" aria-pressed="false"</code> |
| <code>button</code> | <code>id="showAudit" aria-pressed="false"</code> |
| <code>button</code> | <code>id="showLog" aria-pressed="false"</code> |
| <code>section</code> | <code>id="conversationPanel"</code> |
| <code>div</code> | <code>id="conversationTimeline"</code> |
| <code>section</code> | <code>id="preparationHistoryPanel" hidden</code> |
| <code>div</code> | <code>id="preparationHistoryTimeline"</code> |
| <code>section</code> | <code>id="auditPanel" hidden</code> |
| <code>section</code> | <code>id="candidateHistory" aria-labelledby="candidateHistoryTitle" hidden</code> |
| <code>h2</code> | <code>id="candidateHistoryTitle"</code> |
| <code>p</code> | <code>id="candidateHistoryEmpty" class="muted"</code> |
| <code>ul</code> | <code>id="candidateHistoryList"</code> |
| <code>div</code> | <code>id="assessments"</code> |
| <code>section</code> | <code>id="roleReviewPanel" hidden aria-labelledby="roleReviewTitle"</code> |
| <code>h3</code> | <code>id="roleReviewTitle"</code> |
| <code>button</code> | <code>id="loadRoleReviews" type="button"</code> |
| <code>p</code> | <code>id="roleReviewStatus" class="muted" role="status"</code> |
| <code>div</code> | <code>id="roleReviewResults"</code> |
| <code>div</code> | <code>id="findings"</code> |
| <code>div</code> | <code>id="evidenceList"</code> |
| <code>pre</code> | <code>id="candidateDetails"</code> |
| <code>section</code> | <code>id="logPanel" hidden</code> |
| <code>div</code> | <code>id="eventLog" role="log" aria-label="실제 진행 기록"</code> |
| <code>details</code> | <code>id="connectionDiagnostics" class="workspace-diagnostics"</code> |
| <code>button</code> | <code>id="copyExtensionSecret" type="button" aria-describedby="extensionCopyStatus"</code> |
| <code>p</code> | <code>id="extensionCopyStatus" class="muted" role="status"</code> |
| <code>input</code> | <code>id="includeRawDiagnostic" type="checkbox" /</code> |
| <code>button</code> | <code>id="exportDiagnosticLog" type="button"</code> |
| <code>button</code> | <code>id="restoreBoundReceiver" type="button"</code> |
| <code>p</code> | <code>id="restoreBoundReceiverStatus" class="muted" role="status"</code> |
| <code>button</code> | <code>id="clearObservedDraft" type="button" hidden</code> |
| <code>p</code> | <code>id="diagnosticExportStatus" class="muted" role="status"</code> |
| <code>dd</code> | <code>id="dashboardAddress"</code> |
| <code>dd</code> | <code>id="dashboardPhase"</code> |
| <code>dd</code> | <code>id="dashboardErrorCode"</code> |
| <code>dd</code> | <code>id="dashboardRuntimeDetail"</code> |
| <code>dd</code> | <code>id="dashboardLastConfirmed"</code> |
| <code>dd</code> | <code>id="dashboardLastError"</code> |
| <code>aside</code> | <code>id="studioInspector" class="studio-inspector" aria-labelledby="studioInspectorTitle"</code> |
| <code>span</code> | <code>id="studioInspectorGrip" class="studio-panel-grip" aria-hidden="true"</code> |
| <code>div</code> | <code>id="studioInspectorScroll" class="apply-inspector-scroll"</code> |
| <code>h2</code> | <code>id="studioInspectorTitle" class="studio-pane-title"</code> |
| <code>section</code> | <code>id="studioContext" class="studio-inspector-section" aria-labelledby="studioContextTitle"</code> |
| <code>h3</code> | <code>id="studioContextTitle"</code> |
| <code>dd</code> | <code>id="studioContextStage"</code> |
| <code>div</code> | <code>id="studioContextIdentityRow" hidden</code> |
| <code>code</code> | <code>id="studioContextIdentity"</code> |
| <code>div</code> | <code>id="studioContextDetailRow" hidden</code> |
| <code>dt</code> | <code>id="studioContextDetailLabel"</code> |
| <code>dd</code> | <code>id="studioContextDetail"</code> |
| <code>section</code> | <code>id="applyInspector" class="apply-inspector studio-inspector-section" aria-labelledby="applyInspectorTitle" hidden</code> |
| <code>h3</code> | <code>id="applyInspectorTitle"</code> |
| <code>p</code> | <code>id="applyInspectorStatus" class="apply-inspector-state"</code> |
| <code>code</code> | <code>id="applyInspectorCandidate"</code> |
| <code>dd</code> | <code>id="applyInspectorReview"</code> |
| <code>div</code> | <code>id="applyInspectorReceiptRow" hidden</code> |
| <code>dd</code> | <code>id="applyInspectorReceipt"</code> |
| <code>div</code> | <code>id="applyInspectorActionSlot" class="actions" hidden</code> |
| <code>h4</code> | <code>id="applyInspectorEvidenceTitle"</code> |
| <code>p</code> | <code>id="applyInspectorSelection" class="muted" role="status"</code> |
| <code>button</code> | <code>id="clearApplyInspectorSelection" type="button" hidden</code> |
| <code>div</code> | <code>id="applyInspectorEvidence"</code> |
| <code>section</code> | <code>id="inspectorEvidenceReader" aria-labelledby="inspectorEvidenceTitle" hidden</code> |
| <code>h5</code> | <code>id="inspectorEvidenceTitle"</code> |
| <code>pre</code> | <code>id="inspectorEvidenceContent" tabindex="0"</code> |
| <code>p</code> | <code>id="inspectorEvidenceRange" class="muted"</code> |
| <code>button</code> | <code>id="nextInspectorEvidence" type="button"</code> |
| <code>button</code> | <code>id="copyInspectorEvidence" type="button"</code> |
| <code>button</code> | <code>id="closeInspectorEvidence" type="button"</code> |
| <code>p</code> | <code>id="inspectorCopyStatus" class="muted" role="status"</code> |
| <code>details</code> | <code>id="applyInspectorIdentity" hidden</code> |
| <code>code</code> | <code>id="applyInspectorManifest"</code> |
| <code>details</code> | <code>id="applyInspectorFiles" hidden</code> |
| <code>div</code> | <code>id="applyInspectorFileTypes"</code> |
| <code>ul</code> | <code>id="applyInspectorFileList"</code> |
| <code>span</code> | <code>id="serverSignal"</code> |
| <code>span</code> | <code>id="cliSignal"</code> |
| <code>span</code> | <code>id="webSignal"</code> |
| <code>span</code> | <code>id="webBindingSignal"</code> |
| <code>span</code> | <code>id="refreshSignal"</code> |
| <code>button</code> | <code>id="openStudioDiagnostics" type="button"</code> |
| <code>dialog</code> | <code>id="preparationConversationSheet" class="workspace-sheet" aria-labelledby="preparationConversationHeading"</code> |
| <code>h2</code> | <code>id="preparationConversationHeading"</code> |
| <code>input</code> | <code>id="projectRoot" readonly</code> |
| <code>textarea</code> | <code>id="planningObjective" rows="3" readonly</code> |
| <code>input</code> | <code>id="planningUrl" type="url" readonly</code> |
| <code>a</code> | <code>id="openPlanningConversation" target="_blank" rel="noopener noreferrer" hidden</code> |
| <code>button</code> | <code>id="copyPlanningConversation" type="button" hidden</code> |
| <code>p</code> | <code>id="planningCopyStatus" class="muted" role="status"</code> |
| <code>p</code> | <code>id="planningFollowUp" class="muted" hidden</code> |
| <code>section</code> | <code>id="preparationSavedConversation" hidden</code> |
| <code>a</code> | <code>id="preparationSavedConversationLink" target="_blank" rel="noopener noreferrer"</code> |
| <code>dialog</code> | <code>id="evidenceDialog"</code> |
| <code>button</code> | <code>id="closeEvidence"</code> |
| <code>h2</code> | <code>id="evidenceTitle"</code> |
| <code>pre</code> | <code>id="evidenceContent"</code> |
| <code>p</code> | <code>id="evidenceRange" class="muted"</code> |
| <code>button</code> | <code>id="nextEvidence"</code> |
| <code>dialog</code> | <code>id="applyDecisionDialog" class="studio-confirm" aria-labelledby="applyDecisionTitle"</code> |
| <code>h2</code> | <code>id="applyDecisionTitle"</code> |
| <code>dd</code> | <code>id="applyDecisionTarget"</code> |
| <code>code</code> | <code>id="applyDecisionCandidate"</code> |
| <code>button</code> | <code>id="cancelApplyDecision" type="button" autofocus</code> |
| <code>button</code> | <code>id="confirmApplyDecision" type="button" class="primary"</code> |
| <code>dialog</code> | <code>id="deleteRunDialog" class="studio-confirm" aria-labelledby="deleteRunTitle" aria-describedby="deleteRunDescription"</code> |
| <code>h2</code> | <code>id="deleteRunTitle"</code> |
| <code>p</code> | <code>id="deleteRunDescription"</code> |
| <code>dd</code> | <code>id="deleteRunTarget"</code> |
| <code>code</code> | <code>id="deleteRunIdentity"</code> |
| <code>button</code> | <code>id="cancelDeleteRun" type="button" autofocus</code> |
| <code>button</code> | <code>id="confirmDeleteRun" type="button" class="studio-danger"</code> |
| <code>dialog</code> | <code>id="studioSearchDialog" aria-labelledby="studioSearchTitle"</code> |
| <code>h2</code> | <code>id="studioSearchTitle"</code> |
| <code>input</code> | <code>id="studioSearchQuery" type="search" autofocus</code> |
| <code>p</code> | <code>id="studioSearchStatus" class="muted" role="status"</code> |
| <code>div</code> | <code>id="studioSearchResults" class="studio-search-results"</code> |
| <code>dialog</code> | <code>id="conversationLibrary" aria-labelledby="libraryTitle" lang="ko"</code> |
| <code>h2</code> | <code>id="libraryTitle"</code> |
| <code>button</code> | <code>type="button" id="libraryExport" disabled title="현재 결과를 프로젝트별 100KB 이하 TXT 문서로 묶어 ZIP 다운로드"</code> |
| <code>button</code> | <code>type="button" id="libraryReload"</code> |
| <code>button</code> | <code>type="button" id="libraryClose"</code> |
| <code>form</code> | <code>id="librarySearch" role="search"</code> |
| <code>input</code> | <code>id="libraryQuery" type="search" autofocus maxlength="500" aria-label="전체 프로젝트 대화 검색" placeholder="프로젝트, 질문, 답변, 역할, Run ID 검색"</code> |
| <code>select</code> | <code>id="libraryScope" aria-label="기록 위치"</code> |
| <code>select</code> | <code>id="libraryKind" aria-label="대화 종류"</code> |
| <code>span</code> | <code>id="libraryStatus" role="status"</code> |
| <code>nav</code> | <code>id="libraryTree" aria-label="프로젝트별 대화"</code> |
| <code>section</code> | <code>id="libraryReader" aria-label="대화 내용" tabindex="-1"</code> |
| <code>datalist</code> | <code>id="libraryProjects"</code> |
| <code>script</code> | <code>type="module" src="dashboard-bootstrap.js"</code> |

**extension/popup.html**

| 요소 | 속성 |
|---|---|
| <code>link</code> | <code>rel="stylesheet" href="popup.css" /</code> |
| <code>h1</code> | <code>id="status"</code> |
| <code>p</code> | <code>id="connectionSummary" role="status"</code> |
| <code>button</code> | <code>id="openPairing" type="button" hidden</code> |
| <code>button</code> | <code>id="openController" type="button" class="secondary"</code> |
| <code>button</code> | <code>id="openResizableWindow" type="button" class="secondary"</code> |
| <code>p</code> | <code>id="popupWindowStatus" role="status"</code> |
| <code>button</code> | <code>id="inspectTabs" type="button" class="secondary"</code> |
| <code>select</code> | <code>id="diagnosticTab"</code> |
| <code>p</code> | <code>id="tabSummary" role="status"</code> |
| <code>button</code> | <code>id="openDiagnosticTab" type="button" class="secondary" disabled</code> |
| <code>button</code> | <code>id="choosePreparationTab" type="button" disabled aria-describedby="tabNextReason"</code> |
| <code>p</code> | <code>id="tabNextReason"</code> |
| <code>input</code> | <code>id="includeRawDiagnostic" type="checkbox" /</code> |
| <code>button</code> | <code>id="exportAgentDiagnostics" type="button" class="secondary"</code> |
| <code>p</code> | <code>id="agentDiagnosticStatus" role="status"</code> |
| <code>input</code> | <code>id="controllerUrl" type="text" spellcheck="false" /</code> |
| <code>input</code> | <code>id="sharedSecret" type="password" autocomplete="off" /</code> |
| <code>button</code> | <code>id="save" type="button"</code> |
| <code>button</code> | <code>id="reconnect" type="button" class="secondary"</code> |
| <code>p</code> | <code>id="detail"</code> |
| <code>section</code> | <code>id="deliveryRecovery" hidden</code> |
| <code>label</code> | <code>id="scopedRecovery" hidden</code> |
| <code>select</code> | <code>id="deliveryScope"</code> |
| <code>button</code> | <code>id="selectDelivery" type="button" hidden</code> |
| <code>button</code> | <code>id="inspectDelivery" type="button"</code> |
| <code>button</code> | <code>id="openDelivery" type="button" class="secondary" disabled</code> |
| <code>p</code> | <code>id="recoveryDetail"</code> |
| <code>p</code> | <code>id="recoveryActionState"</code> |
| <code>button</code> | <code>id="openRecovery" type="button" class="secondary" hidden</code> |
| <code>div</code> | <code>id="orphanDiscardPanel" hidden</code> |
| <code>p</code> | <code>id="parkedDeliveryNotice" class="muted" hidden</code> |
| <code>input</code> | <code>id="ownershipConfirmed" type="checkbox" /</code> |
| <code>label</code> | <code>id="pageUnconfirmedLabel" hidden</code> |
| <code>input</code> | <code>id="pageUnconfirmed" type="checkbox" /</code> |
| <code>button</code> | <code>id="discardOrphan" type="button" class="secondary" disabled</code> |
| <code>p</code> | <code>id="recoveryOutcome" role="status"</code> |
| <code>div</code> | <code>id="legacyRecovery" hidden</code> |
| <code>button</code> | <code>id="clearLegacy" type="button" class="secondary"</code> |
| <code>section</code> | <code>id="responseRules" hidden</code> |
| <code>script</code> | <code>src="popup.js"</code> |
