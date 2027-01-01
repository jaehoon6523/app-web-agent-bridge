---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# dashboard-routes HTTP 처리기

[HTTP 색인](../http.md)

<a id="r3"></a>

## GET /api/agent-diagnostics

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L30 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/agent-diagnostics</code><br><code>requireDashboardRead</code><br>[dashboard-routes.js:30](../../../src/dashboard-routes.js#L30) · 열 57


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:30](../../../src/dashboard-routes.js#L30) · 열 57 <code>async app.get&#91;2&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>31 await runtime.agentReport.refresh("EXPORT")</code><br><code>31 res.json(await runtime.agentReport.export())</code><br><code>31 await runtime.agentReport.export()</code><br><code>32 res.status(503).json({code: "DIAGNOSTIC_EXPORT_UNAVAILABLE"})</code> | — | — | <code>32 Catch </code> |


<a id="r4"></a>

## GET /api/message-dom-inspection

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L56 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/message-dom-inspection</code><br><code>requireDashboardRead</code><br>[dashboard-routes.js:56](../../../src/dashboard-routes.js#L56) · 열 64


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:56](../../../src/dashboard-routes.js#L56) · 열 64 <code>async app.get&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.query.runId</code><br><code>req.query.runId.startsWith</code><br><code>req.query</code><br><code>req.query.currentDeliveryId</code><br><code>req.query.inspectControls</code><br><code>req.query.userMessageId</code> | <code>57 req.query.runId.startsWith("query_")</code><br><code>60 res.status(400).json({code: "INVALID_DOM_INSPECTION_REQUEST"})</code><br><code>62 target ← await readQueryPromptInspectionTarget(plainRunRoot, runId, controllerMessageId, conversationUrl)</code><br><code>63 res.status(404).json({code: "QUERY_OBSERVATION_UNAVAILABLE"})</code><br><code>64 handleMessageDomInspection(extensionTransport, req, res, target)</code><br><code>67 inspectStoredPlainPrompt(req, res, req.query, {inspectControls: (req.query.inspectControls === "1")})</code><br><code>70 res.status(400).json({code: "INVALID_DOM_INSPECTION_REQUEST"})</code><br><code>71 handleMessageDomInspection(extensionTransport, req, res)</code> | <code>60 res.status(400).json({code: "INVALID_DOM_INSPECTION_REQUEST"})</code><br><code>63 res.status(404).json({code: "QUERY_OBSERVATION_UNAVAILABLE"})</code><br><code>64 handleMessageDomInspection(extensionTransport, req, res, target)</code><br><code>67 inspectStoredPlainPrompt(req, res, req.query, {inspectControls: (req.query.inspectControls === "1")})</code><br><code>70 res.status(400).json({code: "INVALID_DOM_INSPECTION_REQUEST"})</code><br><code>71 handleMessageDomInspection(extensionTransport, req, res)</code> | <code>58 { runId, controllerMessageId, conversationUrl } = req.query</code> | <code>57 if ((typeof req.query.runId === "string") &amp;&amp; req.query.runId.startsWith("query_"))</code><br><code>59 if ((typeof controllerMessageId !== "string") &#124;&#124; (typeof conversationUrl !== "string")) → Return</code><br><code>63 if !target → Return</code><br><code>67 if (req.query.currentDeliveryId !== undefined) → Return</code><br><code>70 if (req.query.userMessageId !== undefined) → Return</code> |


<a id="r5"></a>

## POST /api/message-dom-inspection/open-plain-tab

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L73 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/message-dom-inspection/open-plain-tab</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:73](../../../src/dashboard-routes.js#L73) · 열 84


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:73](../../../src/dashboard-routes.js#L73) · 열 84 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>74 inspectStoredPlainPrompt(req, res, (req.body ?? {}), {openMissing: true})</code> | <code>74 inspectStoredPlainPrompt(req, res, (req.body ?? {}), {openMissing: true})</code> | — | — |


<a id="r6"></a>

## POST /api/message-dom-inspection/copy-plain-prompt

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L76 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/message-dom-inspection/copy-plain-prompt</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:76](../../../src/dashboard-routes.js#L76) · 열 87


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:76](../../../src/dashboard-routes.js#L76) · 열 87 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code><br><code>req.body?.assistantOnly</code> | <code>77 inspectStoredPlainPrompt(req, res, (req.body ?? {}), {copyProbe: true, assistantOnly: (req.body?.assistantOnly === true)})</code> | <code>77 inspectStoredPlainPrompt(req, res, (req.body ?? {}), {copyProbe: true, assistantOnly: (req.body?.assistantOnly === true)})</code> | — | — |


<a id="r7"></a>

## POST /api/message-dom-inspection/download-plain-attachment

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L79 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/message-dom-inspection/download-plain-attachment</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:79](../../../src/dashboard-routes.js#L79) · 열 95


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:79](../../../src/dashboard-routes.js#L79) · 열 95 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>80 inspectStoredPlainPrompt(req, res, (req.body ?? {}), {downloadProbe: true})</code> | <code>80 inspectStoredPlainPrompt(req, res, (req.body ?? {}), {downloadProbe: true})</code> | — | — |


<a id="r8"></a>

## POST /api/message-dom-inspection/recover-plain-diff

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L82 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/message-dom-inspection/recover-plain-diff</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:82](../../../src/dashboard-routes.js#L82) · 열 88


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:82](../../../src/dashboard-routes.js#L82) · 열 88 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>83 inspectStoredPlainPrompt(req, res, {...req.body, fileName: "review.diff"}, {downloadProbe: true, recoverDiff: true})</code> | <code>83 inspectStoredPlainPrompt(req, res, {...req.body, fileName: "review.diff"}, {downloadProbe: true, recoverDiff: true})</code> | — | — |


<a id="r9"></a>

## POST /api/message-dom-inspection/recover-plain-instructions

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L85 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/message-dom-inspection/recover-plain-instructions</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:85](../../../src/dashboard-routes.js#L85) · 열 96


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:85](../../../src/dashboard-routes.js#L85) · 열 96 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>86 inspectStoredPlainPrompt(req, res, {...req.body, fileName: "review-instructions.txt"}, {downloadProbe: true, recoverInstructions: true})</code> | <code>86 inspectStoredPlainPrompt(req, res, {...req.body, fileName: "review-instructions.txt"}, {downloadProbe: true, recoverInstructions: true})</code> | — | — |


<a id="r10"></a>

## POST /api/message-dom-inspection/edit-plain-prompt-probe

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L88 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/message-dom-inspection/edit-plain-prompt-probe</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:88](../../../src/dashboard-routes.js#L88) · 열 93


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:88](../../../src/dashboard-routes.js#L88) · 열 93 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>89 inspectStoredPlainPrompt(req, res, (req.body ?? {}), {editProbe: true})</code> | <code>89 inspectStoredPlainPrompt(req, res, (req.body ?? {}), {editProbe: true})</code> | — | — |


<a id="r11"></a>

## GET /api/selector-diagnostics

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L92 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/selector-diagnostics</code><br><code>requireDashboardRead</code><br>[dashboard-routes.js:92](../../../src/dashboard-routes.js#L92) · 열 62


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:92](../../../src/dashboard-routes.js#L92) · 열 62 <code>async app.get&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.query</code> | <code>96 /^\d+$/u.test(tabId)</code><br><code>96 Number.isSafeInteger(Number(tabId))</code><br><code>96 Number(tabId)</code><br><code>98 /^&#91;a-f0-9-&#93;{36}$/iu.test(documentId)</code><br><code>99 res.status(400).json({code: "INVALID_PLAIN_START_TAB"})</code><br><code>101 res.set("Cache-Control", "no-store")</code><br><code>103 res.json(await collectSelectorDiagnostics(extensionTransport, {composerTarget: {tabId: Number(tabId), documentId: (documentId ?? null), ...(readProtected ? {protectedRead: true} : {})}}))</code><br><code>103 await collectSelectorDiagnostics(extensionTransport, {composerTarget: {tabId: Number(tabId), documentId: (documentId ?? null), ...(readProtected ? {protectedRead: true} : {})}})</code><br><code>104 Number(tabId)</code><br><code>107 res.status(409).json({code: (error.code ?? "TAB_INSPECTION_FAILED")})</code><br><code>110 snapshot ← await collectSelectorDiagnostics(extensionTransport)</code><br><code>111 await runtime.agentReport.observe(snapshot)</code><br><code>111 res.json(snapshot)</code><br><code>112 await runtime.agentReport.failure(error)</code><br><code>112 res.status(503).json({code: (error.code ?? "TAB_INSPECTION_FAILED"), error: "탭 진단을 수집하지 못했습니다."})</code> | <code>99 res.status(400).json({code: "INVALID_PLAIN_START_TAB"})</code><br><code>103 res.json(await collectSelectorDiagnostics(extensionTransport, {composerTarget: {tabId: Number(tabId), documentId: (documentId ?? null), ...(readProtected ? {protectedRead: true} : {})}}))</code><br><code>107 res.status(409).json({code: (error.code ?? "TAB_INSPECTION_FAILED")})</code> | <code>93 { tabId, documentId, protectedRead } = req.query</code><br><code>95 readProtected = (protectedRead === "1")</code> | <code>94 if (((tabId !== undefined) &#124;&#124; (documentId !== undefined)) &#124;&#124; (protectedRead !== undefined))</code><br><code>96 if ((((typeof tabId !== "string") &#124;&#124; !/^\d+$/u.test(tabId)) &#124;&#124; !Number.isSafeInteger(Number(tabId))) &#124;&#124; (!(readProtected &amp;&amp; documentId === undefined) &amp;&amp; ((typeof documentId !== "string") &#124;&#124; !/^&#91;a-f0-9-&#93;{36}$/iu.test(documentId)))) → Return</code><br><code>106 Catch error</code><br><code>112 Catch error</code> |


<a id="r12"></a>

## POST /api/plain-worker-loop/tab-preflight

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L120 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/plain-worker-loop/tab-preflight</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:120](../../../src/dashboard-routes.js#L120) · 열 78


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:120](../../../src/dashboard-routes.js#L120) · 열 78 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body?.provider</code><br><code>req.body.provider</code><br><code>req.body</code> | <code>121 provider ← webConversationProvider(((req.body?.provider === undefined) ? (webSession?.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider) : req.body.provider))</code><br><code>125 res.status(400).json({code: "INVALID_WORKER_PROVIDER"})</code><br><code>127 Number.isSafeInteger(tabId)</code><br><code>127 /^&#91;a-f0-9-&#93;{36}$/iu.test((documentId ?? ""))</code><br><code>128 res.status(400).json({code: "INVALID_PLAIN_START_TAB"})</code><br><code>130 res.status(400).json({code: "INVALID_PLAIN_ROLE"})</code><br><code>131 requestId ← randomUUID()</code><br><code>134 tab ← await preflightPlainStartTab({target, role, collect: L135 · 열 17, focus: L136 · 열 15})</code><br><code>137 res.json({verified: true, tab: {tabId: tab.tabId, documentId: tab.documentId, url: (tab.url ?? tab.pageUrl), composerEmpty: tab.composerEmpty, attachmentsPresent: tab.attachmentsPresent, busy: tab.busy, generating: tab.generating, pageState: tab.pageState}})</code><br><code>141 res.status(409).json({requestId, code: (error.code ?? "PLAIN_START_TAB_NOT_VERIFIED"), failedChecks: error.failedChecks, diagnostics: (error.diagnostics ?? plainStartTabFailureDiagnostics(null, {tabId, documentId, conversationUrl: provider.rootUrl}, ((error.code === "TAB_INSPECTION_TIMEOUT") ? "EXTENSION_RESPONSE_TIMEOUT" : "EXTENSION_REQUEST")))})</code><br><code>143 plainStartTabFailureDiagnostics(null, {tabId, documentId, conversationUrl: provider.rootUrl}, ((error.code === "TAB_INSPECTION_TIMEOUT") ? "EXTENSION_RESPONSE_TIMEOUT" : "EXTENSION_REQUEST"))</code> | <code>125 res.status(400).json({code: "INVALID_WORKER_PROVIDER"})</code><br><code>128 res.status(400).json({code: "INVALID_PLAIN_START_TAB"})</code><br><code>130 res.status(400).json({code: "INVALID_PLAIN_ROLE"})</code> | <code>123 selected = (provider &amp;&amp; (reviewerWebProviders?.&#91;provider.provider&#93; ?? ((provider.provider === (webSession?.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider)) ? webSession : null)))</code><br><code>126 { tabId, documentId, role } = (req.body ?? {})</code><br><code>133 target = {tabId, documentId, conversationUrl: provider.rootUrl}</code> | <code>125 if !selected → Return</code><br><code>127 if ((!Number.isSafeInteger(tabId) &#124;&#124; (tabId &lt; 0)) &#124;&#124; !/^&#91;a-f0-9-&#93;{36}$/iu.test(documentId ?? "")) → Return</code><br><code>130 if ((role !== "CRITIC") &amp;&amp; (role !== "JUDGE")) → Return</code><br><code>140 Catch error</code> |
| [dashboard-routes.js:135](../../../src/dashboard-routes.js#L135) · 열 17 <code>collect()</code><br>↳ <code>app.post&#91;2&#93;@120.78</code> | <code>135 collectPlainTabDiagnostics(target, {requestId})</code> | <code>collectPlainTabDiagnostics(target, {requestId})</code> | — | — |
| [dashboard-routes.js:136](../../../src/dashboard-routes.js#L136) · 열 15 <code>focus()</code><br>↳ <code>app.post&#91;2&#93;@120.78</code> | <code>136 selected.focusCandidateTab({tabId, url: target.conversationUrl, documentId, expiresAt: (Date.now() + 10_000)})</code><br><code>136 Date.now()</code> | <code>selected.focusCandidateTab({tabId, url: target.conversationUrl, documentId, expiresAt: (Date.now() + 10_000)})</code> | — | — |


<a id="r13"></a>

## POST /api/plain-worker-loop/prepare-review-tab

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L147 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/plain-worker-loop/prepare-review-tab</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:147](../../../src/dashboard-routes.js#L147) · 열 83


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:147](../../../src/dashboard-routes.js#L147) · 열 83 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body?.provider</code><br><code>req.body.provider</code><br><code>req.body</code> | <code>148 provider ← webConversationProvider(((req.body?.provider === undefined) ? (webSession?.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider) : req.body.provider))</code><br><code>152 res.status(400).json({code: "INVALID_WORKER_PROVIDER"})</code><br><code>154 &#91;"CRITIC", "JUDGE"&#93;.includes(role)</code><br><code>154 res.status(400).json({code: "INVALID_PLAIN_ROLE"})</code><br><code>156 res.status(400).json({code: "INVALID_PLAIN_START_TAB"})</code><br><code>159 res.status(409).json({code: "DELIVERY_PRESERVATION_REQUIRED"})</code><br><code>163 res.status(409).json({code: "EXTENSION_NOT_AUTHENTICATED"})</code><br><code>165 live ← await getLiveRuntime()</code><br><code>166 webOperationBusy(live, 1)</code><br><code>166 res.status(409).json({code: "PLAIN_WORKER_BUSY"})</code><br><code>187 tab ← await preparePlainReviewTab({web: selected, collect: L187 · 열 71, role, parkFailedDelivery, freshOnly})</code><br><code>190 res.json({verified: true, tab: {tabId: tab.tabId, documentId: tab.documentId, composerEmpty: tab.composerEmpty, attachmentsPresent: tab.attachmentsPresent, busy: tab.busy, generating: tab.generating, freshComposer: tab.freshComposer}})</code><br><code>195 res.status(409).json({code: (error.code ?? "PLAIN_START_TAB_NOT_VERIFIED"), failedChecks: error.failedChecks, ...(((typeof stage === "string") &amp;&amp; /^&#91;A-Z&#93;&#91;A-Z0-9_&#93;{0,63}$/u.test(stage)) ? {stage} : {})})</code><br><code>196 /^&#91;A-Z&#93;&#91;A-Z0-9_&#93;{0,63}$/u.test(stage)</code> | <code>152 res.status(400).json({code: "INVALID_WORKER_PROVIDER"})</code><br><code>154 res.status(400).json({code: "INVALID_PLAIN_ROLE"})</code><br><code>156 res.status(400).json({code: "INVALID_PLAIN_START_TAB"})</code><br><code>159 res.status(409).json({code: "DELIVERY_PRESERVATION_REQUIRED"})</code><br><code>163 res.status(409).json({code: "EXTENSION_NOT_AUTHENTICATED"})</code><br><code>166 res.status(409).json({code: "PLAIN_WORKER_BUSY"})</code> | <code>150 selected = (provider &amp;&amp; (reviewerWebProviders?.&#91;provider.provider&#93; ?? ((provider.provider === (webSession?.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider)) ? webSession : null)))</code><br><code>153 { role, parkDelivery, freshOnly = false } = (req.body ?? {})</code><br><code>167 parkFailedDelivery = ((parkDelivery === undefined) ? undefined : {runId: parkDelivery?.runId, sessionId: parkDelivery?.sessionId, currentDeliveryId: parkDelivery?.currentDeliveryId, verify: L169 · 열 16})</code><br><code>194 stage = error.details?.stage</code> | <code>152 if !selected → Return</code><br><code>154 if !&#91;"CRITIC", "JUDGE"&#93;.includes(role) → Return</code><br><code>155 if ((typeof freshOnly !== "boolean") &#124;&#124; (freshOnly &amp;&amp; (parkDelivery !== undefined))) → Return</code><br><code>158 if (!plainWorkerMode &#124;&#124; !preservePendingDeliveries) → Return</code><br><code>162 if (!extensionTransport?.authenticated &#124;&#124; !webSession) → Return</code><br><code>166 if webOperationBusy(live, 1) → Return</code><br><code>193 Catch error</code> |
| [dashboard-routes.js:169](../../../src/dashboard-routes.js#L169) · 열 16 <code>async verify(owner)</code><br>↳ <code>app.post&#91;2&#93;@147.83</code> | <code>170 record ← await findPlainDelivery(plainRunRoot, owner)</code> | <code>172 false</code><br><code>174 ((((owner.hasCompletedDelivery === true) &amp;&amp; (record.savedConversation?.tabId === owner.tabId)) &amp;&amp; (record.savedConversation?.conversationUrl === owner.observedConversationUrl)) &amp;&amp; (record.savedConversation?.userMessageId === owner.lastObservedUserMessageId))</code><br><code>178 false</code><br><code>180 ((((record.unsentOwnerVerified === true) &amp;&amp; (diagnostics.sendAttempted === false)) &amp;&amp; (diagnostics.browserDispatchStarted === false)) &amp;&amp; (owner.observedConversationUrl === owner.conversationUrl))</code><br><code>183 (((record.state === "UNRESOLVED") &amp;&amp; (record.observedConversation?.tabId === owner.tabId)) &amp;&amp; (record.observedConversation?.conversationUrl === owner.observedConversationUrl))</code> | <code>171 diagnostics = record?.failure?.diagnostics</code> | <code>172 if (record?.runStatus !== "FAILED") → Return</code><br><code>173 if ((record.state === "ACK_PENDING") &amp;&amp; (record.evidenceVerified === false)) → Return</code><br><code>178 if (diagnostics?.documentId !== owner.documentId) → Return</code><br><code>179 if (record.state === "NOT_DISPATCHED") → Return</code> |
| [dashboard-routes.js:187](../../../src/dashboard-routes.js#L187) · 열 71 <code>collect(target)</code><br>↳ <code>app.post&#91;2&#93;@147.83</code> | <code>187 collectSelectorDiagnostics(extensionTransport, (target ? {inspectTabId: target.tabId} : {reviewRoots: true}))</code> | <code>collectSelectorDiagnostics(extensionTransport, (target ? {inspectTabId: target.tabId} : {reviewRoots: true}))</code> | — | — |


<a id="r14"></a>

## POST /api/selector-diagnostics/restore-receiver

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L199 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/selector-diagnostics/restore-receiver</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:199](../../../src/dashboard-routes.js#L199) · 열 84


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:199](../../../src/dashboard-routes.js#L199) · 열 84 <code>async app.post&#91;2&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>201 snapshot ← await collectSelectorDiagnostics(extensionTransport, {restoreBoundReceiver: true, timeoutMs: 16000})</code><br><code>202 await runtime.agentReport.observe(snapshot)</code><br><code>203 res.json(snapshot)</code><br><code>204 res.status(409).json({code: (error.code ?? "TAB_INSPECTION_FAILED")})</code> | — | — | <code>204 Catch error</code> |


<a id="r15"></a>

## POST /api/selector-diagnostics/restore-review-tab-receiver

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L206 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/selector-diagnostics/restore-review-tab-receiver</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:206](../../../src/dashboard-routes.js#L206) · 열 95


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:206](../../../src/dashboard-routes.js#L206) · 열 95 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>208 Number.isSafeInteger(tabId)</code><br><code>208 res.status(400).json({code: "INVALID_RECEIVER_TARGET"})</code><br><code>210 res.set("Cache-Control", "no-store")</code><br><code>211 res.json(await collectSelectorDiagnostics(extensionTransport, {receiverTabId: tabId, timeoutMs: 20000}))</code><br><code>211 await collectSelectorDiagnostics(extensionTransport, {receiverTabId: tabId, timeoutMs: 20000})</code><br><code>212 res.status(409).json({code: (error.code ?? "TAB_INSPECTION_FAILED")})</code> | <code>208 res.status(400).json({code: "INVALID_RECEIVER_TARGET"})</code> | <code>207 { tabId } = (req.body ?? {})</code> | <code>208 if (!Number.isSafeInteger(tabId) &#124;&#124; (tabId &lt; 0)) → Return</code><br><code>212 Catch error</code> |


<a id="r16"></a>

## POST /api/selector-diagnostics/cleanup-eligible-tabs

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L245 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/selector-diagnostics/cleanup-eligible-tabs</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:245](../../../src/dashboard-routes.js#L245) · 열 89


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:245](../../../src/dashboard-routes.js#L245) · 열 89 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body?.targets</code> | <code>246 res.status(503).json({code: "EXTENSION_NOT_AUTHENTICATED"})</code><br><code>248 Array.isArray(targets)</code><br><code>248 targets.some(L248 · 열 97)</code><br><code>253 res.status(400).json({code: "CONFIRMED_TAB_TARGETS_REQUIRED"})</code><br><code>255 result ← await requestExtensionTabOperation("controller.tabs.cleanup-eligible", "extension.tabs.cleanup-result", {targets})</code><br><code>256 res.status(409).json(result)</code><br><code>257 res.json(result)</code> | <code>246 res.status(503).json({code: "EXTENSION_NOT_AUTHENTICATED"})</code><br><code>253 res.status(400).json({code: "CONFIRMED_TAB_TARGETS_REQUIRED"})</code><br><code>256 res.status(409).json(result)</code> | <code>247 targets = req.body?.targets</code> | <code>246 if !extensionTransport?.authenticated → Return</code><br><code>248 if (((!Array.isArray(targets) &#124;&#124; (targets.length === 0)) &#124;&#124; (targets.length &gt; 200)) &#124;&#124; targets.some(L248 · 열 97)) → Return</code><br><code>256 if ((result?.status === "FAILED") &#124;&#124; (result?.status === "UNCONFIRMED")) → Return</code> |
| [dashboard-routes.js:248](../../../src/dashboard-routes.js#L248) · 열 97 <code>targets.some&#91;0&#93;(item)</code><br>↳ <code>app.post&#91;2&#93;@245.89</code> | <code>249 Number.isSafeInteger(item?.tabId)</code><br><code>249 Number.isSafeInteger(item?.windowId)</code><br><code>250 /^&#91;a-f0-9-&#93;{36}$/iu.test((item?.documentId ?? ""))</code> | <code>((((((!Number.isSafeInteger(item?.tabId) &#124;&#124; !Number.isSafeInteger(item?.windowId)) &#124;&#124; !/^&#91;a-f0-9-&#93;{36}$/iu.test(item?.documentId ?? "")) &#124;&#124; (typeof item?.conversationUrl !== "string")) &#124;&#124; (typeof item?.sessionId !== "string")) &#124;&#124; (typeof item?.runId !== "string")) &#124;&#124; (typeof item?.deliveryId !== "string"))</code> | — | — |


<a id="r17"></a>

## POST /api/selector-diagnostics/close-unowned-tab

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L259 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/selector-diagnostics/close-unowned-tab</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:259](../../../src/dashboard-routes.js#L259) · 열 85


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:259](../../../src/dashboard-routes.js#L259) · 열 85 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>261 Number.isSafeInteger(tabId)</code><br><code>261 Number.isSafeInteger(windowId)</code><br><code>262 /^&#91;a-f0-9-&#93;{36}$/iu.test((documentId ?? ""))</code><br><code>263 /^https:\/\/(?:chatgpt\.com&#124;claude\.ai)\//u.test(conversationUrl)</code><br><code>265 res.status(400).json({code: "INVALID_CONFIRMED_TAB_TARGET"})</code><br><code>267 res.status(503).json({code: "EXTENSION_NOT_AUTHENTICATED"})</code><br><code>268 result ← await requestExtensionTabOperation("controller.tabs.close-unowned-confirmed", "extension.tabs.close-result", {tabId, windowId, documentId, conversationUrl, conversationId, userConfirmed: true})</code><br><code>270 res.status(409).json(result)</code><br><code>271 res.json(result)</code> | <code>265 res.status(400).json({code: "INVALID_CONFIRMED_TAB_TARGET"})</code><br><code>267 res.status(503).json({code: "EXTENSION_NOT_AUTHENTICATED"})</code><br><code>270 res.status(409).json(result)</code> | <code>260 { tabId, windowId, documentId, conversationUrl, conversationId, userConfirmed } = (req.body ?? {})</code> | <code>261 if (((((((userConfirmed !== true) &#124;&#124; !Number.isSafeInteger(tabId)) &#124;&#124; !Number.isSafeInteger(windowId)) &#124;&#124; !/^&#91;a-f0-9-&#93;{36}$/iu.test(documentId ?? "")) &#124;&#124; (typeof conversationUrl !== "string")) &#124;&#124; !/^https:\/\/(?:chatgpt\.com&#124;claude\.ai)\//u.test(conversationUrl)) &#124;&#124; ((conversationId !== null) &amp;&amp; (typeof conversationId !== "string"))) → Return</code><br><code>267 if !extensionTransport?.authenticated → Return</code><br><code>270 if (result?.status !== "CLOSED") → Return</code> |


<a id="r18"></a>

## POST /api/composer/clear

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L363 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/composer/clear</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:363](../../../src/dashboard-routes.js#L363) · 열 61


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:363](../../../src/dashboard-routes.js#L363) · 열 61 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>363 clearComposer(req, res)</code> | <code>clearComposer(req, res)</code> | — | — |


<a id="r19"></a>

## POST /api/composer/clear-verified-unsent

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L364 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/composer/clear-verified-unsent</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:364](../../../src/dashboard-routes.js#L364) · 열 77


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:364](../../../src/dashboard-routes.js#L364) · 열 77 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>364 clearComposer(req, res, "unsent")</code> | <code>clearComposer(req, res, "unsent")</code> | — | — |


<a id="r20"></a>

## POST /api/composer/clear-verified-review-copy

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L365 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/composer/clear-verified-review-copy</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:365](../../../src/dashboard-routes.js#L365) · 열 82


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:365](../../../src/dashboard-routes.js#L365) · 열 82 <code>app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>365 clearComposer(req, res, "copy")</code> | <code>clearComposer(req, res, "copy")</code> | — | — |


<a id="r21"></a>

## GET /api/delivery-review

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L367 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/delivery-review</code><br><code>requireDashboardRead</code><br>[dashboard-routes.js:367](../../../src/dashboard-routes.js#L367) · 열 57


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:367](../../../src/dashboard-routes.js#L367) · 열 57 <code>async app.get&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.query</code> | <code>368 result ← await deliveryRecovery.inspect(req.query)</code><br><code>368 await runtime.agentReport.observeDelivery(result)</code><br><code>368 res.json(result)</code><br><code>369 await runtime.agentReport.deliveryFailure(error)</code><br><code>369 res.status(503).json({code: "DELIVERY_INSPECTION_UNAVAILABLE", error: "전송 기록을 확인할 수 없습니다. 기록을 보존했습니다."})</code> | — | — | <code>369 Catch error</code> |


<a id="r22"></a>

## POST /api/delivery-review/discard

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L371 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/delivery-review/discard</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:371](../../../src/dashboard-routes.js#L371) · 열 70


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:371](../../../src/dashboard-routes.js#L371) · 열 70 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>372 res.status(409).json({code: "RUN_BUSY"})</code><br><code>374 res.json(await deliveryRecovery.discard(req.body))</code><br><code>374 await deliveryRecovery.discard(req.body)</code><br><code>375 res.status(409).json({code: (error.code ?? "DELIVERY_RECOVERY_FAILED"), error: redactForEvidence(error.message)})</code><br><code>375 redactForEvidence(error.message)</code> | <code>372 undefined</code> | <code>373 runtime.deliveryRecoveryInFlight++</code><br><code>376 runtime.deliveryRecoveryInFlight--</code> | <code>372 if runtime.invalidAbandonmentInFlight</code><br><code>375 Catch error</code> |


<a id="r23"></a>

## POST /api/delivery-review/ack

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L378 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/delivery-review/ack</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:378](../../../src/dashboard-routes.js#L378) · 열 66


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:378](../../../src/dashboard-routes.js#L378) · 열 66 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>379 res.status(409).json({code: "RUN_BUSY"})</code><br><code>381 res.json(await deliveryRecovery.acknowledge(req.body))</code><br><code>381 await deliveryRecovery.acknowledge(req.body)</code><br><code>382 res.status(409).json({code: (error.code ?? "ACK_UNCONFIRMED"), error: redactForEvidence(error.message)})</code><br><code>382 redactForEvidence(error.message)</code> | <code>379 undefined</code> | <code>380 runtime.deliveryRecoveryInFlight++</code><br><code>383 runtime.deliveryRecoveryInFlight--</code> | <code>379 if runtime.invalidAbandonmentInFlight</code><br><code>382 Catch error</code> |


<a id="r24"></a>

## POST /api/delivery/promote-unconfirmed

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L385 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/delivery/promote-unconfirmed</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:385](../../../src/dashboard-routes.js#L385) · 열 75


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:385](../../../src/dashboard-routes.js#L385) · 열 75 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>389 missing ← required.filter(L389 · 열 37)</code><br><code>390 res.status(400).json({code: "PROMOTION_INPUT_INVALID", missing})</code><br><code>391 res.status(409).json({code: "PROMOTION_BUSY"})</code><br><code>392 res.status(503).json({code: "PROMOTION_UNAVAILABLE"})</code><br><code>394 await getLiveRuntime()</code><br><code>395 res.status(503).json({code: "PROMOTION_RUNTIME_UNAVAILABLE"})</code><br><code>396 webOperationBusy(live, 1)</code><br><code>396 res.status(409).json({code: "PROMOTION_BUSY"})</code><br><code>399 result ← await plainPromotion.promote(input)</code><br><code>400 res.json(result)</code><br><code>402 res.status(409).json({code: (/^&#91;A-Z0-9_&#93;{1,80}$/u.test((error.code ?? "")) ? error.code : "PROMOTION_FAILED")})</code><br><code>402 /^&#91;A-Z0-9_&#93;{1,80}$/u.test((error.code ?? ""))</code> | <code>390 res.status(400).json({code: "PROMOTION_INPUT_INVALID", missing})</code><br><code>391 res.status(409).json({code: "PROMOTION_BUSY"})</code><br><code>392 res.status(503).json({code: "PROMOTION_UNAVAILABLE"})</code><br><code>395 res.status(503).json({code: "PROMOTION_RUNTIME_UNAVAILABLE"})</code><br><code>396 res.status(409).json({code: "PROMOTION_BUSY"})</code><br><code>400 res.json(result)</code><br><code>402 res.status(409).json({code: (/^&#91;A-Z0-9_&#93;{1,80}$/u.test((error.code ?? "")) ? error.code : "PROMOTION_FAILED")})</code> | <code>386 input = (req.body ?? {})</code><br><code>387 required = &#91;"deliveryId", "runId", "sessionId", "conversationUrl", "conversationId", "documentId", "userMessageId", "assistantMessageId", "role", "operator", "reason"&#93;</code><br><code>394 live = await getLiveRuntime()</code><br><code>397 runtime.promotionInFlight = true</code><br><code>403 runtime.promotionInFlight = false</code> | <code>390 if missing.length → Return</code><br><code>391 if runtime.promotionInFlight → Return</code><br><code>392 if !plainPromotion → Return</code><br><code>395 Catch </code><br><code>396 if webOperationBusy(live, 1) → Return</code><br><code>401 Catch error</code> |
| [dashboard-routes.js:389](../../../src/dashboard-routes.js#L389) · 열 37 <code>required.filter&#91;0&#93;(key)</code><br>↳ <code>app.post&#91;2&#93;@385.75</code> | <code>389 input&#91;key&#93;.trim()</code> | <code>((typeof input&#91;key&#93; !== "string") &#124;&#124; !input&#91;key&#93;.trim())</code> | — | — |


<a id="r25"></a>

## POST /api/project/folder

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L406 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/project/folder</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:406](../../../src/dashboard-routes.js#L406) · 열 61


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:406](../../../src/dashboard-routes.js#L406) · 열 61 <code>async app.post&#91;2&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>407 res.json(await chooseProjectFolder())</code><br><code>407 await chooseProjectFolder()</code><br><code>408 res.status(400).json({error: redactForEvidence(error.message)})</code><br><code>408 redactForEvidence(error.message)</code> | — | — | <code>408 Catch error</code> |


<a id="r26"></a>

## ALL /api/project/{prepare,proposal,proposal/session}

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L411 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/project/{prepare,proposal,proposal/session}</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:411](../../../src/dashboard-routes.js#L411) · 열 47


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:411](../../../src/dashboard-routes.js#L411) · 열 47 <code>app.all&#91;2&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>411 res.status(410).json({code: "PREPARATION_API_REQUIRED", message: "Use the canonical preparation API."})</code> | <code>res.status(410).json({code: "PREPARATION_API_REQUIRED", message: "Use the canonical preparation API."})</code> | — | — |


<a id="r27"></a>

## POST 격리 모드 ["/api/commands", "/api/preparations", "/api/preparations/web", "/api/preparations/:id/:action"]

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L448 · <code>registerDashboardRoutes</code>

등록 인수 <code>격리 모드 &#91;"/api/commands", "/api/preparations", "/api/preparations/web", "/api/preparations/:id/:action"&#93;</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:449](../../../src/dashboard-routes.js#L449) · 열 33


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:449](../../../src/dashboard-routes.js#L449) · 열 33 <code>app.post&#91;2&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>449 res.status(409).json({code: "ISOLATED_PLAIN_WORKER_ONLY"})</code> | <code>res.status(409).json({code: "ISOLATED_PLAIN_WORKER_ONLY"})</code> | — | — |


<a id="r28"></a>

## POST /api/preparations

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L451 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/preparations</code><br><code>requireDashboardMutation</code><br><code>preparationRoute("preparation.start")</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:415](../../../src/dashboard-routes.js#L415) · 열 38 <code>async λ(req, res)</code><br>↳ <code>preparationRoute L415 · 열 28</code><br><code>req.body</code><br><code>req.params.id</code><br><code>input.command</code><br><code>input.abandonInvalidResponseConfirmed</code> | <code>420 &#91;"web.inspect", "web.focus", "web.stop", "web.reconcile", "web.rebind"&#93;.includes(command)</code><br><code>421 Object.assign(new Error("Invalid Web command."), {code: "INVALID_COMMAND"})</code><br><code>421 new Error("Invalid Web command.")</code><br><code>424 runBusy()</code><br><code>427 diagnostics.stage(req, "preparation.mutation.started")</code><br><code>428 result ← await preparations().execute(command, input)</code><br><code>429 res.once("finish", scheduleAutoAck)</code><br><code>430 diagnostics.stage(req, "preparation.mutation.completed")</code><br><code>431 res.status((((type === "preparation.start") &#124;&#124; (type === "preparation.reply")) ? 202 : 200)).json(result)</code><br><code>433 diagnostics.stage(req, "preparation.mutation.failed", {code: diagnosticErrorCode(error)})</code><br><code>433 diagnosticErrorCode(error)</code><br><code>434 res.status((((error.code === "INVALID_INPUT") &#124;&#124; (error.code === "INVALID_COMMAND")) ? 400 : 409)).json({code: (error.code ?? "PREPARATION_FAILED"), message: redactForEvidence(error.message), retryable: false, workflowStage: (runtime.preparationService?.current?.stage ?? "START"), preparationId: (runtime.preparationService?.current?.preparationId ?? null), runId: (runtime.preparationService?.current?.resultingRunId ?? null), details: (error.details ?? null)})</code><br><code>435 redactForEvidence(error.message)</code> | <code>throw 421 Object.assign(new Error("Invalid Web command."), {code: "INVALID_COMMAND"})</code><br><code>throw 424 runBusy()</code> | <code>416 ownsAbandonment = false</code><br><code>418 input = {...req.body, ...(req.params.id ? {preparationId: req.params.id} : {})}</code><br><code>419 command = ((type === "web") ? input.command : type)</code><br><code>425 ownsAbandonment = runtime.invalidAbandonmentInFlight = true</code><br><code>425 runtime.invalidAbandonmentInFlight = true</code><br><code>441 runtime.invalidAbandonmentInFlight = false</code> | <code>420 if ((typeof command !== "string") &#124;&#124; ((type === "web") &amp;&amp; !&#91;"web.inspect", "web.focus", "web.stop", "web.reconcile", "web.rebind"&#93;.includes(command))) → Throw</code><br><code>423 if ((type === "preparation.discard") &amp;&amp; (input.abandonInvalidResponseConfirmed === true))</code><br><code>424 if runtime.invalidAbandonmentInFlight → Throw</code><br><code>429 if ((type === "preparation.cancel") &amp;&amp; (result.lifecycle === "ACTIVE"))</code><br><code>432 Catch error</code><br><code>441 if ownsAbandonment</code> |


<a id="r29"></a>

## POST /api/preparations/tab-focus

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L452 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/preparations/tab-focus</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:452](../../../src/dashboard-routes.js#L452) · 열 69


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:452](../../../src/dashboard-routes.js#L452) · 열 69 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code> | <code>453 diagnostics.stage(req, "tab-focus.started")</code><br><code>455 result ← await preparations().focusCandidateTab((req.body ?? {}))</code><br><code>456 diagnostics.stage(req, "tab-focus.completed")</code><br><code>456 res.json(result)</code><br><code>458 diagnostics.stage(req, "tab-focus.failed", {code: diagnosticErrorCode(error)})</code><br><code>458 diagnosticErrorCode(error)</code><br><code>459 res.status(409).json({code: (error.code ?? "TAB_FOCUS_FAILED"), message: redactForEvidence(error.message), ...(((error.code === "TAB_FOCUS_STALE") &amp;&amp; (error.details?.executionOutcome === "SUCCEEDED")) ? {executionOutcome: "SUCCEEDED", applicable: false} : {})})</code><br><code>459 redactForEvidence(error.message)</code> | — | — | <code>457 Catch error</code> |


<a id="r30"></a>

## POST /api/preparations/web

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L464 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/preparations/web</code><br><code>requireDashboardMutation</code><br><code>preparationRoute("web")</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:415](../../../src/dashboard-routes.js#L415) · 열 38 <code>async λ(req, res)</code><br>↳ <code>preparationRoute L415 · 열 28</code><br><code>req.body</code><br><code>req.params.id</code><br><code>input.command</code><br><code>input.abandonInvalidResponseConfirmed</code> | <code>420 &#91;"web.inspect", "web.focus", "web.stop", "web.reconcile", "web.rebind"&#93;.includes(command)</code><br><code>421 Object.assign(new Error("Invalid Web command."), {code: "INVALID_COMMAND"})</code><br><code>421 new Error("Invalid Web command.")</code><br><code>424 runBusy()</code><br><code>427 diagnostics.stage(req, "preparation.mutation.started")</code><br><code>428 result ← await preparations().execute(command, input)</code><br><code>429 res.once("finish", scheduleAutoAck)</code><br><code>430 diagnostics.stage(req, "preparation.mutation.completed")</code><br><code>431 res.status((((type === "preparation.start") &#124;&#124; (type === "preparation.reply")) ? 202 : 200)).json(result)</code><br><code>433 diagnostics.stage(req, "preparation.mutation.failed", {code: diagnosticErrorCode(error)})</code><br><code>433 diagnosticErrorCode(error)</code><br><code>434 res.status((((error.code === "INVALID_INPUT") &#124;&#124; (error.code === "INVALID_COMMAND")) ? 400 : 409)).json({code: (error.code ?? "PREPARATION_FAILED"), message: redactForEvidence(error.message), retryable: false, workflowStage: (runtime.preparationService?.current?.stage ?? "START"), preparationId: (runtime.preparationService?.current?.preparationId ?? null), runId: (runtime.preparationService?.current?.resultingRunId ?? null), details: (error.details ?? null)})</code><br><code>435 redactForEvidence(error.message)</code> | <code>throw 421 Object.assign(new Error("Invalid Web command."), {code: "INVALID_COMMAND"})</code><br><code>throw 424 runBusy()</code> | <code>416 ownsAbandonment = false</code><br><code>418 input = {...req.body, ...(req.params.id ? {preparationId: req.params.id} : {})}</code><br><code>419 command = ((type === "web") ? input.command : type)</code><br><code>425 ownsAbandonment = runtime.invalidAbandonmentInFlight = true</code><br><code>425 runtime.invalidAbandonmentInFlight = true</code><br><code>441 runtime.invalidAbandonmentInFlight = false</code> | <code>420 if ((typeof command !== "string") &#124;&#124; ((type === "web") &amp;&amp; !&#91;"web.inspect", "web.focus", "web.stop", "web.reconcile", "web.rebind"&#93;.includes(command))) → Throw</code><br><code>423 if ((type === "preparation.discard") &amp;&amp; (input.abandonInvalidResponseConfirmed === true))</code><br><code>424 if runtime.invalidAbandonmentInFlight → Throw</code><br><code>429 if ((type === "preparation.cancel") &amp;&amp; (result.lifecycle === "ACTIVE"))</code><br><code>432 Catch error</code><br><code>441 if ownsAbandonment</code> |


<a id="r31"></a>

## POST /api/preparations/:id/{reply,approve,cancel,discard}

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L466 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/preparations/:id/{reply,approve,cancel,discard}</code><br><code>requireDashboardMutation</code><br><code>preparationRoute(("preparation." + action))</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:415](../../../src/dashboard-routes.js#L415) · 열 38 <code>async λ(req, res)</code><br>↳ <code>preparationRoute L415 · 열 28</code><br><code>req.body</code><br><code>req.params.id</code><br><code>input.command</code><br><code>input.abandonInvalidResponseConfirmed</code> | <code>420 &#91;"web.inspect", "web.focus", "web.stop", "web.reconcile", "web.rebind"&#93;.includes(command)</code><br><code>421 Object.assign(new Error("Invalid Web command."), {code: "INVALID_COMMAND"})</code><br><code>421 new Error("Invalid Web command.")</code><br><code>424 runBusy()</code><br><code>427 diagnostics.stage(req, "preparation.mutation.started")</code><br><code>428 result ← await preparations().execute(command, input)</code><br><code>429 res.once("finish", scheduleAutoAck)</code><br><code>430 diagnostics.stage(req, "preparation.mutation.completed")</code><br><code>431 res.status((((type === "preparation.start") &#124;&#124; (type === "preparation.reply")) ? 202 : 200)).json(result)</code><br><code>433 diagnostics.stage(req, "preparation.mutation.failed", {code: diagnosticErrorCode(error)})</code><br><code>433 diagnosticErrorCode(error)</code><br><code>434 res.status((((error.code === "INVALID_INPUT") &#124;&#124; (error.code === "INVALID_COMMAND")) ? 400 : 409)).json({code: (error.code ?? "PREPARATION_FAILED"), message: redactForEvidence(error.message), retryable: false, workflowStage: (runtime.preparationService?.current?.stage ?? "START"), preparationId: (runtime.preparationService?.current?.preparationId ?? null), runId: (runtime.preparationService?.current?.resultingRunId ?? null), details: (error.details ?? null)})</code><br><code>435 redactForEvidence(error.message)</code> | <code>throw 421 Object.assign(new Error("Invalid Web command."), {code: "INVALID_COMMAND"})</code><br><code>throw 424 runBusy()</code> | <code>416 ownsAbandonment = false</code><br><code>418 input = {...req.body, ...(req.params.id ? {preparationId: req.params.id} : {})}</code><br><code>419 command = ((type === "web") ? input.command : type)</code><br><code>425 ownsAbandonment = runtime.invalidAbandonmentInFlight = true</code><br><code>425 runtime.invalidAbandonmentInFlight = true</code><br><code>441 runtime.invalidAbandonmentInFlight = false</code> | <code>420 if ((typeof command !== "string") &#124;&#124; ((type === "web") &amp;&amp; !&#91;"web.inspect", "web.focus", "web.stop", "web.reconcile", "web.rebind"&#93;.includes(command))) → Throw</code><br><code>423 if ((type === "preparation.discard") &amp;&amp; (input.abandonInvalidResponseConfirmed === true))</code><br><code>424 if runtime.invalidAbandonmentInFlight → Throw</code><br><code>429 if ((type === "preparation.cancel") &amp;&amp; (result.lifecycle === "ACTIVE"))</code><br><code>432 Catch error</code><br><code>441 if ownsAbandonment</code> |


<a id="r32"></a>

## GET /api/project

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L470 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/project</code><br><code>requireDashboardRead</code><br>[dashboard-routes.js:470](../../../src/dashboard-routes.js#L470) · 열 49


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:470](../../../src/dashboard-routes.js#L470) · 열 49 <code>app.get&#91;2&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>471 res.json({...projectSettings.snapshot(), defaults: {targetRoot: (runtimeConfig.workspace &#124;&#124; process.cwd()), executable: process.execPath}})</code><br><code>471 projectSettings.snapshot()</code><br><code>471 process.cwd()</code> | — | — | — |


<a id="r33"></a>

## PUT /api/project

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L473 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/project</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:473](../../../src/dashboard-routes.js#L473) · 열 53


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:473](../../../src/dashboard-routes.js#L473) · 열 53 <code>app.put&#91;2&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>473 res.status(410).json({code: "PREPARATION_API_REQUIRED", message: "Project settings are saved by preparation approval."})</code> | <code>res.status(410).json({code: "PREPARATION_API_REQUIRED", message: "Project settings are saved by preparation approval."})</code> | — | — |


<a id="r34"></a>

## POST /api/commands

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L477 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/commands</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:477](../../../src/dashboard-routes.js#L477) · 열 55


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:477](../../../src/dashboard-routes.js#L477) · 열 55 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.body</code><br><code>req.body.type</code><br><code>req.body.requestId</code><br><code>req.body?.requestId</code> | <code>479 runBusy()</code><br><code>481 res.status(400).json({error: "Command type and requestId are required."})</code><br><code>484 /^&#91;\da-f&#93;{8}-(?:&#91;\da-f&#93;{4}-){3}&#91;\da-f&#93;{12}$/i.test(req.body.requestId)</code><br><code>485 diagnostics.stage(req, "command.request.correlated", {commandRequestId: req.body.requestId})</code><br><code>487 new Error("작업 시작은 준비 합의 승인으로만 가능합니다.")</code><br><code>488 requestHash ← canonicalJson(req.body)</code><br><code>489 receipt ← commandReceipts.get(req.body.requestId)</code><br><code>491 res.status(409).json({error: "requestId was already used for a different command."})</code><br><code>496 completed ← &#91;...commandReceipts.entries()&#93;.find(L496 · 열 65)</code><br><code>496 commandReceipts.entries()</code><br><code>498 res.status(429).json({error: "Too many commands in progress."})</code><br><code>501 commandReceipts.delete(completed&#91;0&#93;)</code><br><code>504 dashboard.executeDurable(req.body).finally(L504 · 열 69)</code><br><code>505 commandReceipts.set(req.body.requestId, receipt)</code><br><code>508 res.json({type: "command.result", requestId: req.body.requestId, payload})</code><br><code>510 res.once("finish", scheduleAutoAck)</code><br><code>511 res.status((((error.code === "RUN_VERSION_CONFLICT") &#124;&#124; (error.code === "RUN_BUSY")) ? 409 : 400)).json({type: "command.error", requestId: req.body?.requestId, payload: {message: redactForEvidence(error.message), code: (error.code &#124;&#124; "COMMAND_FAILED")}})</code><br><code>513 redactForEvidence(error.message)</code> | <code>482 undefined</code><br><code>492 undefined</code><br><code>499 undefined</code><br><code>throw 479 runBusy()</code><br><code>throw 487 new Error("작업 시작은 준비 합의 승인으로만 가능합니다.")</code> | <code>503 receipt = {requestHash, completed: false, result: null}</code><br><code>504 receipt.result = dashboard.executeDurable(req.body).finally(L504 · 열 69)</code><br><code>507 payload = await receipt.result</code> | <code>479 if runtime.invalidAbandonmentInFlight → Throw</code><br><code>480 if ((!req.body &#124;&#124; (typeof req.body.type !== "string")) &#124;&#124; (typeof req.body.requestId !== "string"))</code><br><code>484 if /^&#91;\da-f&#93;{8}-(?:&#91;\da-f&#93;{4}-){3}&#91;\da-f&#93;{12}$/i.test(req.body.requestId)</code><br><code>487 if (req.body.type === "run.start") → Throw</code><br><code>490 if (receipt &amp;&amp; (receipt.requestHash !== requestHash))</code><br><code>494 if !receipt</code><br><code>495 if (commandReceipts.size &gt;= 256)</code><br><code>497 if !completed</code><br><code>509 Catch error</code><br><code>510 if (error.code === "REVIEW_DISCUSSION_UNCONFIRMED")</code> |
| [dashboard-routes.js:496](../../../src/dashboard-routes.js#L496) · 열 65 <code>&#91;...commandReceipts.entries&#91;0&#93;(&#91;, item&#93;)</code><br>↳ <code>app.post&#91;2&#93;@477.55</code> | — | <code>item.completed</code> | — | — |
| [dashboard-routes.js:504](../../../src/dashboard-routes.js#L504) · 열 69 <code>dashboard.executeDurable&#91;0&#93;()</code><br>↳ <code>app.post&#91;2&#93;@477.55</code> | — | — | <code>504 receipt.completed = true</code> | — |


<a id="r35"></a>

## GET /api/health

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L517 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/health</code><br>[dashboard-routes.js:517](../../../src/dashboard-routes.js#L517) · 열 26


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:517](../../../src/dashboard-routes.js#L517) · 열 26 <code>async app.get&#91;1&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>518 preflight ← livePreflight()</code><br><code>519 webSession?.inspect()</code><br><code>523 discussionRuntimeReady ← Boolean((codexReady &amp;&amp; bound))</code><br><code>529 &#91;"ROOT_READY", "BOUND"&#93;.includes(web.binding.bindingStatus)</code><br><code>531 res.json({ok: true, at: nowIso(), demoMode: runtimeConfig.demoMode, preservePendingDeliveries, coreOrchestrationReady: (runtime.liveRuntime !== null), fakeVerticalSliceVerified: null, codexRuntimeReady: codexReady, codeWorkerProvider: preflight.workerProvider, codeWorkerConfigured: preflight.checks.codeWorkerExecutableConfigured, codeChangeProvisioningReady: preflight.readyForProvisioning, webRuntimeReady: webReady, liveSessionBindingReady: Boolean(bound), discussionRuntimeReady, liveOrchestrationReady: discussionRuntimeReady, discussionCodexStatus: (runtime.liveRuntime?.manager?.status ?? "ON_DEMAND"), preparation: {dependenciesReady: (((runtime.liveRuntime !== null) &amp;&amp; (runtime.preparationService !== null)) &amp;&amp; preflight.checks.extensionAuthenticated), tabStatus: (!preflight.checks.extensionAuthenticated ? "EXTENSION_DISCONNECTED" : (preparationBinding ?? (activePreparation ? "BINDING_UNCONFIRMED" : "BINDS_ON_START")))}, webConnected: preflight.checks.extensionAuthenticated, release: releaseStatus(), liveCompositionConfigured: preflight.checks.discussionCodexExecutableConfigured})</code><br><code>533 nowIso()</code><br><code>543 Boolean(bound)</code><br><code>553 releaseStatus()</code> | — | <code>519 web = await webSession?.inspect()</code><br><code>520 codexReady = (runtime.liveRuntime?.manager?.status === "READY")</code><br><code>521 webReady = (preflight.checks.extensionAuthenticated &amp;&amp; (web?.sessionReady === true))</code><br><code>522 bound = (webReady &amp;&amp; (web?.binding?.bindingStatus === "BOUND"))</code><br><code>524 preparation = runtime.preparationService?.current</code><br><code>525 activePreparation = ((preparation?.lifecycle === "ACTIVE") ? preparation : null)</code><br><code>526 preparationBinding = (((((webReady &amp;&amp; activePreparation) &amp;&amp; (web?.binding?.runId === activePreparation.preparationId)) &amp;&amp; (web.binding.sessionId === activePreparation.webSession.sessionId)) &amp;&amp; &#91;"ROOT_READY", "BOUND"&#93;.includes(web.binding.bindingStatus)) ? web.binding.bindingStatus : null)</code> | — |


<a id="r36"></a>

## GET /api/preflight

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L557 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/preflight</code><br>[dashboard-routes.js:557](../../../src/dashboard-routes.js#L557) · 열 29


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:557](../../../src/dashboard-routes.js#L557) · 열 29 <code>app.get&#91;1&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>558 res.json(livePreflight())</code><br><code>558 livePreflight()</code> | — | — | — |


<a id="r37"></a>

## POST /api/runs/start

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L560 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/runs/start</code><br><code>requireDashboardMutation</code><br>[dashboard-routes.js:560](../../../src/dashboard-routes.js#L560) · 열 57


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:560](../../../src/dashboard-routes.js#L560) · 열 57 <code>app.post&#91;2&#93;(_req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code> | <code>560 res.status(410).json({code: "PREPARATION_API_REQUIRED", message: "Start a run by approving a preparation."})</code> | <code>res.status(410).json({code: "PREPARATION_API_REQUIRED", message: "Start a run by approving a preparation."})</code> | — | — |


<a id="r38"></a>

## GET /api/review-assessments

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L563 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/review-assessments</code><br><code>requireDashboardRead</code><br>[dashboard-routes.js:563](../../../src/dashboard-routes.js#L563) · 열 60


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:563](../../../src/dashboard-routes.js#L563) · 열 60 <code>async app.get&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.query</code> | <code>565 &#91;runId, candidateId, reviewId&#93;.every(L565 · 열 47)</code><br><code>566 res.status(400).json({error: "A run, candidate and review must be specified."})</code><br><code>568 res.set("Cache-Control", "no-store")</code><br><code>570 await getLiveRuntime()</code><br><code>571 service?.get(runId)</code><br><code>572 run?.reviews?.at(-1)</code><br><code>574 res.status(404).json({error: "Review not found for the current candidate."})</code><br><code>575 result ← readSettledRoleAssessments(service, run, review)</code><br><code>576 res.json({runId, candidateId, reviewId, auditManifestHash: review.auditManifestHash, ...result})</code><br><code>578 res.status(503).json({error: "Review assessments are unavailable."})</code> | <code>566 res.status(400).json({error: "A run, candidate and review must be specified."})</code><br><code>574 res.status(404).json({error: "Review not found for the current candidate."})</code><br><code>576 res.json({runId, candidateId, reviewId, auditManifestHash: review.auditManifestHash, ...result})</code><br><code>578 res.status(503).json({error: "Review assessments are unavailable."})</code> | <code>564 {runId, candidateId, reviewId} = req.query</code><br><code>570 service = (await getLiveRuntime()).codeChanges</code><br><code>571 run = service?.get(runId)</code><br><code>572 review = run?.reviews?.at(-1)</code> | <code>565 if !&#91;runId, candidateId, reviewId&#93;.every(value =&gt; typeof value === "string" &amp;&amp; value.length &gt; 0 &amp;&amp; value.length &lt;= 200) → Return</code><br><code>573 if (((!run &#124;&#124; (run.candidate?.candidateId !== candidateId)) &#124;&#124; (review?.reviewId !== reviewId)) &#124;&#124; (review.candidateId !== candidateId)) → Return</code><br><code>577 Catch </code> |
| [dashboard-routes.js:565](../../../src/dashboard-routes.js#L565) · 열 47 <code>&#91;runId, candidateId, reviewId&#93;.every&#91;0&#93;(value)</code><br>↳ <code>app.get&#91;2&#93;@563.60</code> | — | <code>(((typeof value === "string") &amp;&amp; (value.length &gt; 0)) &amp;&amp; (value.length &lt;= 200))</code> | — | — |


<a id="r39"></a>

## GET /api/state

[src/dashboard-routes.js](../modules/src/dashboard-routes.js.md) L581 · <code>registerDashboardRoutes</code>

등록 인수 <code>/api/state</code><br><code>requireDashboardRead</code><br>[dashboard-routes.js:581](../../../src/dashboard-routes.js#L581) · 열 47


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-routes.js:581](../../../src/dashboard-routes.js#L581) · 열 47 <code>async app.get&#91;2&#93;(req, res)</code><br>↳ <code>registerDashboardRoutes L23 · 열 8</code><br><code>req.query.runId</code><br><code>req.query.view</code><br><code>req.query.requestId</code> | <code>584 res.status(400).json({error: "runId must be a string."})</code><br><code>587 service ← preparations()</code><br><code>588 diagnostics.emit("state.snapshot.started")</code><br><code>589 baseSnapshot ← await dashboard.snapshot((req.query.runId &#124;&#124; null), L590 · 열 9, ((service.current?.lifecycle === "ACTIVE") ? service.current.targetRoot : undefined))</code><br><code>592 diagnostics.emit("state.snapshot.completed")</code><br><code>593 diagnostics.emit("state.projection.started")</code><br><code>594 snapshot ← await service.project(baseSnapshot, {runId: (req.query.runId &#124;&#124; null), start: (req.query.view === "start")})</code><br><code>596 diagnostics.emit("state.projection.completed")</code><br><code>598 service.receipt(req.query.requestId)</code><br><code>603 live ← await getLiveRuntime()</code><br><code>604 live.codeChanges?.store?.receipt(req.query.requestId)</code><br><code>606 JSON.parse(String(receipt.result_json))</code><br><code>606 String(receipt.result_json)</code><br><code>616 res.json(snapshot)</code><br><code>618 diagnostics.emit("state.read.failed")</code><br><code>619 res.status(503).json({error: redactForEvidence(error.message)})</code><br><code>619 redactForEvidence(error.message)</code> | <code>585 undefined</code> | <code>598 snapshot.requestResult = service.receipt(req.query.requestId)</code><br><code>601 snapshot.requestResult = {requestId: req.query.requestId, status: "UNAVAILABLE"}</code><br><code>604 receipt = live.codeChanges?.store?.receipt(req.query.requestId)</code><br><code>606 result = ((receipt.status === "COMPLETED") ? JSON.parse(String(receipt.result_json)) : null)</code><br><code>607 snapshot.requestResult = {requestId: req.query.requestId, status: (result?.error ? "FAILED" : ((receipt.status === "COMPLETED") ? "COMPLETED" : "PROCESSING")), ...(result?.error ? {error: result.error} : {})}</code> | <code>583 if ((req.query.runId !== undefined) &amp;&amp; (typeof req.query.runId !== "string"))</code><br><code>597 if (typeof req.query.requestId === "string")</code><br><code>599 if (snapshot.requestResult.status === "NOT_FOUND")</code><br><code>600 if (baseSnapshot.runtimeAvailability?.ready === false)</code><br><code>605 if receipt</code><br><code>617 Catch error</code> |
| [dashboard-routes.js:590](../../../src/dashboard-routes.js#L590) · 열 9 <code>dashboard.snapshot&#91;1&#93;(event)</code><br>↳ <code>app.get&#91;2&#93;@581.47</code><br><code>event.type</code> | <code>590 diagnostics.stage(req, event.type, event)</code> | <code>diagnostics.stage(req, event.type, event)</code> | — | — |
