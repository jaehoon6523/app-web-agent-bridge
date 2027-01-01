---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# server HTTP 처리기

[HTTP 색인](../http.md)

<a id="r54"></a>

## USE diagnostics.middleware

[src/server.js](../modules/src/server.js.md) L271 · <code>createBridgeServer</code>

등록 인수 <code>diagnostics.middleware</code>

위임 <code>diagnostics.middleware</code> · [src/server.js](../modules/src/server.js.md) · [src/server.js](../modules/src/server.js.md)


<a id="r55"></a>

## USE express.json({limit: "1mb"})

[src/server.js](../modules/src/server.js.md) L272 · <code>createBridgeServer</code>

등록 인수 <code>express.json({limit: "1mb"})</code>

위임 <code>express.json({limit: "1mb"})</code> · [src/server.js](../modules/src/server.js.md) · [src/server.js](../modules/src/server.js.md)


<a id="r56"></a>

## USE L273 · 열 11

[src/server.js](../modules/src/server.js.md) L273 · <code>createBridgeServer</code>

등록 인수 [server.js:273](../../../src/server.js#L273) · 열 11


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:273](../../../src/server.js#L273) · 열 11 <code>app.use&#91;0&#93;(req, res, next)</code><br>↳ <code>createBridgeServer L72 · 열 8</code> | <code>274 res.setHeader("X-Content-Type-Options", "nosniff")</code><br><code>275 res.setHeader("X-Frame-Options", "DENY")</code><br><code>276 res.setHeader("Cross-Origin-Resource-Policy", "same-origin")</code><br><code>277 res.setHeader("Referrer-Policy", "no-referrer")</code><br><code>278 res.setHeader("Cache-Control", "no-store")</code><br><code>279 res.setHeader("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; form-action 'none'")</code><br><code>283 next()</code> | — | — | — |


<a id="r57"></a>

## GET /api/extension-pairing

[src/server.js](../modules/src/server.js.md) L567 · <code>createBridgeServer</code>

등록 인수 <code>/api/extension-pairing</code><br><code>requireDashboardRead</code><br>[server.js:567](../../../src/server.js#L567) · 열 59


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:567](../../../src/server.js#L567) · 열 59 <code>async app.get&#91;2&#93;(_req, res)</code><br>↳ <code>createBridgeServer L72 · 열 8</code> | <code>568 res.status(503).json({code: "PAIRING_UNAVAILABLE"})</code><br><code>573 await pairingOwnerBusy()</code><br><code>577 res.json({status: (extensionTransport.authenticated ? "CONNECTED" : (extensionTransport.pendingPairing ? "PENDING" : "NONE")), currentIdentity: extensionPairing.identity, candidate: extensionTransport.pendingPairing, authenticated: extensionTransport.authenticated, approvalAvailable})</code> | <code>568 res.status(503).json({code: "PAIRING_UNAVAILABLE"})</code> | <code>569 candidate = extensionTransport.pendingPairing</code><br><code>570 approvalAvailable = false</code><br><code>573 approvalAvailable = ((!(await pairingOwnerBusy()) &amp;&amp; !pairingMutation) &amp;&amp; (extensionTransport.pendingPairing?.identity === candidate.identity))</code> | <code>568 if (!extensionPairing &#124;&#124; !extensionTransport) → Return</code><br><code>571 if (candidate &amp;&amp; !pairingMutation)</code><br><code>575 Catch </code> |


<a id="r58"></a>

## POST /api/extension-pairing

[src/server.js](../modules/src/server.js.md) L581 · <code>createBridgeServer</code>

등록 인수 <code>/api/extension-pairing</code><br><code>requireDashboardMutation</code><br>[server.js:581](../../../src/server.js#L581) · 열 64


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:581](../../../src/server.js#L581) · 열 64 <code>async app.post&#91;2&#93;(req, res)</code><br>↳ <code>createBridgeServer L72 · 열 8</code><br><code>req.body?.candidateIdentity</code><br><code>req.body?.expectedCurrentIdentity</code><br><code>req.body?.unresolvedStateConfirmed</code><br><code>req.body.expectedCurrentIdentity</code> | <code>582 res.status(503).json({code: "PAIRING_UNAVAILABLE"})</code><br><code>583 res.status(409).json({code: "PAIRING_BUSY"})</code><br><code>590 Object.assign(new Error("The verified candidate or operator confirmation changed."), {code: "PAIRING_CHANGED"})</code><br><code>590 new Error("The verified candidate or operator confirmation changed.")</code><br><code>592 await pairingOwnerBusy()</code><br><code>593 Object.assign(new Error("An active delivery or operation prevents extension pairing."), {code: "WEB_SESSION_BUSY"})</code><br><code>593 new Error("An active delivery or operation prevents extension pairing.")</code><br><code>596 Object.assign(new Error("The verified candidate expired or changed."), {code: "PAIRING_CHANGED"})</code><br><code>596 new Error("The verified candidate expired or changed.")</code><br><code>598 result ← extensionPairing.approve(candidate.identity, req.body.expectedCurrentIdentity)</code><br><code>599 extensionTransport.acceptPairedIdentity(result.identity)</code><br><code>600 res.json({status: ((result.auditConfirmed === false) ? "APPROVED_AUDIT_UNCONFIRMED" : "APPROVED"), identity: result.identity, authenticated: extensionTransport.authenticated})</code><br><code>603 res.status(409).json({code: (error.code ?? "PAIRING_UNAVAILABLE"), error: "연결 후보를 승인하지 못했습니다. 상태를 다시 확인하세요."})</code> | <code>582 res.status(503).json({code: "PAIRING_UNAVAILABLE"})</code><br><code>583 res.status(409).json({code: "PAIRING_BUSY"})</code><br><code>throw 590 Object.assign(new Error("The verified candidate or operator confirmation changed."), {code: "PAIRING_CHANGED"})</code><br><code>throw 593 Object.assign(new Error("An active delivery or operation prevents extension pairing."), {code: "WEB_SESSION_BUSY"})</code><br><code>throw 596 Object.assign(new Error("The verified candidate expired or changed."), {code: "PAIRING_CHANGED"})</code> | <code>584 pairingMutation = true</code><br><code>586 candidate = extensionTransport.pendingPairing</code><br><code>604 pairingMutation = false</code> | <code>582 if (!extensionPairing &#124;&#124; !extensionTransport) → Return</code><br><code>583 if pairingMutation → Return</code><br><code>587 if (((!candidate &#124;&#124; (req.body?.candidateIdentity !== candidate.identity)) &#124;&#124; (req.body?.expectedCurrentIdentity !== extensionPairing.identity)) &#124;&#124; (req.body?.unresolvedStateConfirmed !== true)) → Throw</code><br><code>592 if await pairingOwnerBusy() → Throw</code><br><code>595 if (extensionTransport.pendingPairing?.identity !== candidate.identity) → Throw</code><br><code>602 Catch error</code> |


<a id="r59"></a>

## POST /api/dashboard/copy-extension-secret

[src/server.js](../modules/src/server.js.md) L696 · <code>createBridgeServer</code>

등록 인수 <code>/api/dashboard/copy-extension-secret</code><br>[server.js:696](../../../src/server.js#L696) · 열 52


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:696](../../../src/server.js#L696) · 열 52 <code>async app.post&#91;1&#93;(req, res)</code><br>↳ <code>createBridgeServer L72 · 열 8</code><br><code>req.get</code> | <code>697 res.set("Cache-Control", "no-store")</code><br><code>699 verifyLocalBrowser(req)</code><br><code>700 browserSession.authenticator.verifyAuthorizationHeader(req.get("authorization"))</code><br><code>700 req.get("authorization")</code><br><code>702 sendDashboardAuthFailure(res, error, 403)</code><br><code>704 res.status(409).json({code: "EXTENSION_NOT_CONFIGURED"})</code><br><code>705 res.status(409).json({code: "COPY_IN_PROGRESS"})</code><br><code>708 await writeExtensionClipboard(runtimeConfig.webExtension.sharedSecret)</code><br><code>709 res.json({copied: true})</code><br><code>711 res.status(503).json({code: ((error.message === "WINDOWS_REQUIRED") ? "WINDOWS_REQUIRED" : "CLIPBOARD_WRITE_FAILED")})</code> | <code>702 sendDashboardAuthFailure(res, error, 403)</code><br><code>704 res.status(409).json({code: "EXTENSION_NOT_CONFIGURED"})</code><br><code>705 res.status(409).json({code: "COPY_IN_PROGRESS"})</code> | <code>706 copyingExtensionSecret = true</code><br><code>713 copyingExtensionSecret = false</code> | <code>701 Catch error</code><br><code>704 if !extensionConfigured → Return</code><br><code>705 if copyingExtensionSecret → Return</code><br><code>710 Catch error</code> |


<a id="r60"></a>

## POST /api/dashboard/session

[src/server.js](../modules/src/server.js.md) L717 · <code>createBridgeServer</code>

등록 인수 <code>/api/dashboard/session</code><br>[server.js:717](../../../src/server.js#L717) · 열 38


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:717](../../../src/server.js#L717) · 열 38 <code>app.post&#91;1&#93;(req, res)</code><br>↳ <code>createBridgeServer L72 · 열 8</code> | <code>719 verifyLocalBrowser(req)</code><br><code>720 res.json({token: browserSession.token, staticTokenConfigured: (dashboardAuth !== null), plainWorkerAvailable: Boolean(webSession)})</code><br><code>723 Boolean(webSession)</code><br><code>726 sendDashboardAuthFailure(res, error, 403)</code> | — | — | <code>725 Catch error</code> |


<a id="r61"></a>

## USE /api

[src/server.js](../modules/src/server.js.md) L753 · <code>createBridgeServer</code>

등록 인수 <code>/api</code><br>[server.js:753](../../../src/server.js#L753) · 열 19


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:753](../../../src/server.js#L753) · 열 19 <code>app.use&#91;1&#93;(_req, res)</code><br>↳ <code>createBridgeServer L72 · 열 8</code> | <code>754 res.status(404).json({error: "Unknown API route."})</code> | — | — | — |


<a id="r62"></a>

## USE 격리 모드 ["/runs", "/approvals"]

[src/server.js](../modules/src/server.js.md) L756 · <code>createBridgeServer</code>

등록 인수 <code>격리 모드 &#91;"/runs", "/approvals"&#93;</code><br>[server.js:756](../../../src/server.js#L756) · 열 36


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:756](../../../src/server.js#L756) · 열 36 <code>app.use&#91;1&#93;(_req, res)</code><br>↳ <code>createBridgeServer L72 · 열 8</code> | <code>757 res.status(503).json({error: LIVE_ORCHESTRATION_UNAVAILABLE})</code> | — | — | — |


<a id="r63"></a>

## GET /favicon.ico

[src/server.js](../modules/src/server.js.md) L759 · <code>createBridgeServer</code>

등록 인수 <code>/favicon.ico</code><br>[server.js:759](../../../src/server.js#L759) · 열 27


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:759](../../../src/server.js#L759) · 열 27 <code>app.get&#91;1&#93;(_req, res)</code><br>↳ <code>createBridgeServer L72 · 열 8</code> | <code>759 res.status(204).end()</code> | <code>res.status(204).end()</code> | — | — |


<a id="r64"></a>

## USE express.static(publicDir)

[src/server.js](../modules/src/server.js.md) L760 · <code>createBridgeServer</code>

등록 인수 <code>express.static(publicDir)</code>

위임 <code>express.static(publicDir)</code> · [src/server.js](../modules/src/server.js.md) · [src/server.js](../modules/src/server.js.md)


<a id="r65"></a>

## USE L761 · 열 11

[src/server.js](../modules/src/server.js.md) L761 · <code>createBridgeServer</code>

등록 인수 [server.js:761](../../../src/server.js#L761) · 열 11


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server.js:761](../../../src/server.js#L761) · 열 11 <code>app.use&#91;0&#93;(req, res)</code><br>↳ <code>createBridgeServer L72 · 열 8</code><br><code>req.method</code> | <code>763 res.status(404).json({error: "Unknown route."})</code><br><code>766 res.sendFile(path.join(publicDir, "index.html"))</code><br><code>766 path.join(publicDir, "index.html")</code> | <code>764 undefined</code> | — | <code>762 if ((req.method !== "GET") &amp;&amp; (req.method !== "HEAD"))</code> |
