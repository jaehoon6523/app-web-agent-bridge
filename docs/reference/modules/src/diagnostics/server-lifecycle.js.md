---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/diagnostics/server-lifecycle.js

[모듈 색인](../../README.md) · [소스](../../../../../src/diagnostics/server-lifecycle.js)


[구현](../../../../../src/diagnostics/server-lifecycle.js) · <code>SHA-256 b246f214ae9905d1f0fd3edcf07bfb0b573d1716e7571ed98a63c93f9adf4f56</code>

**외부 공개 이름** <code>installServerLifecycle</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:process</code> | <code>import process</code> | <code>process → setTimeout&#91;0&#93;@10.35, async &#91;-1&#93;@7.24, onProcessMessage L42 · 열 28, bridge.prepareUpdate&#91;0&#93;@47.145, bridge.prepareUpdate&#91;0&#93;@50.16, bridge.prepareManagedRelease&#91;0&#93;@53.48, bridge.prepareManagedRelease&#91;0&#93;@54.16, installServerLifecycle L3 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/server.js](../server.js.md) | 1 | <code>import { installServerLifecycle }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server-lifecycle.js:1](../../../../../src/diagnostics/server-lifecycle.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [server-lifecycle.js:3](../../../../../src/diagnostics/server-lifecycle.js#L3) · 열 8 <code>installServerLifecycle(bridge, report, pendingStages, failedStages)</code> | <code>57 process.once("SIGINT", onSigint)</code><br><code>58 process.once("SIGTERM", onSigterm)</code><br><code>59 process.on("message", onProcessMessage)</code> | — | — | <code>59 if process.connected</code> |
| [server-lifecycle.js:5](../../../../../src/diagnostics/server-lifecycle.js#L5) · 열 3 <code>gracefulShutdown(reason)</code><br>↳ <code>installServerLifecycle L3 · 열 8</code> | <code>7 L7 · 열 24()</code> | <code>6 shutdownPromise</code><br><code>38 shutdownPromise</code> | <code>7 shutdownPromise = L7 · 열 24()</code> | <code>6 if shutdownPromise → Return</code> |
| [server-lifecycle.js:7](../../../../../src/diagnostics/server-lifecycle.js#L7) · 열 24 <code>async async &#91;-1&#93;()</code><br>↳ <code>gracefulShutdown L5 · 열 3</code> | <code>8 console.log(&#96;\nReceived ${reason}; shutting down.&#96;)</code><br><code>10 failsafe ← setTimeout(L10 · 열 35, 5000)</code><br><code>19 failsafe.unref()</code><br><code>21 await bridge.close()</code><br><code>22 report({type: "shutdown.bridge.done"})</code><br><code>25 console.error("Shutdown error:", error)</code><br><code>29 process.off("SIGINT", onSigint)</code><br><code>30 process.off("SIGTERM", onSigterm)</code><br><code>31 process.off("message", onProcessMessage)</code><br><code>33 report({type: "shutdown.ipc.start", connected: (process.connected ?? false)})</code><br><code>34 process.disconnect()</code><br><code>35 report({type: "shutdown.ipc.done"})</code> | — | <code>23 process.exitCode = 0</code><br><code>26 process.exitCode = 1</code> | <code>24 Catch error</code><br><code>34 if process.connected</code> |
| [server-lifecycle.js:10](../../../../../src/diagnostics/server-lifecycle.js#L10) · 열 35 <code>setTimeout&#91;0&#93;()</code><br>↳ <code>async &#91;-1&#93;@7.24</code> | <code>11 console.error("Graceful shutdown deadline exceeded.")</code><br><code>12 report({type: "shutdown.http.inventory", ...bridge.socketInventory("deadline")})</code><br><code>12 bridge.socketInventory("deadline")</code><br><code>13 report({type: "shutdown.deadline", pendingStages: &#91;...pendingStages&#93;, failedStages: &#91;...failedStages&#93;, activeResources: process.getActiveResourcesInfo().reduce(L14 · 열 67, {})})</code><br><code>14 process.getActiveResourcesInfo().reduce(L14 · 열 67, {})</code><br><code>17 process.exit(1)</code> | — | — | — |
| [server-lifecycle.js:14](../../../../../src/diagnostics/server-lifecycle.js#L14) · 열 67 <code>process.getActiveResourcesInfo&#91;0&#93;(counts, type)</code><br>↳ <code>setTimeout&#91;0&#93;@10.35</code> | — | <code>15 counts</code> | <code>15 counts&#91;type&#93; = ((counts&#91;type&#93; ?? 0) + 1)</code> | — |
| [server-lifecycle.js:40](../../../../../src/diagnostics/server-lifecycle.js#L40) · 열 20 <code>onSigint()</code><br>↳ <code>installServerLifecycle L3 · 열 8</code> | <code>40 gracefulShutdown("SIGINT")</code> | <code>void gracefulShutdown("SIGINT")</code> | — | — |
| [server-lifecycle.js:41](../../../../../src/diagnostics/server-lifecycle.js#L41) · 열 21 <code>onSigterm()</code><br>↳ <code>installServerLifecycle L3 · 열 8</code> | <code>41 gracefulShutdown("SIGTERM")</code> | <code>void gracefulShutdown("SIGTERM")</code> | — | — |
| [server-lifecycle.js:42](../../../../../src/diagnostics/server-lifecycle.js#L42) · 열 28 <code>onProcessMessage(message)</code><br>↳ <code>installServerLifecycle L3 · 열 8</code><br><code>message.type</code><br><code>process.env.BRIDGE_MANAGED_RELEASE</code><br><code>message.version</code><br><code>message.expectedParkedBuildId</code><br><code>message.buildId</code> | <code>43 gracefulShutdown("IPC")</code><br><code>46 /^\d+(?:\.\d+){1,3}$/u.test(message.version)</code><br><code>47 bridge.prepareUpdate(message.version, {expectedParkedBuildId: message.expectedParkedBuildId, expectedBuildId: message.buildId}).then(L47 · 열 145).catch(L50 · 열 16)</code><br><code>53 bridge.prepareManagedRelease().then(L53 · 열 48).catch(L54 · 열 16)</code> | <code>44 undefined</code> | — | <code>43 if (((message &amp;&amp; (typeof message === "object")) &amp;&amp; ("type" in message)) &amp;&amp; (message.type === "bridge.shutdown"))</code><br><code>44 if ((!process.env.BRIDGE_MANAGED_RELEASE &#124;&#124; !message) &#124;&#124; (typeof message !== "object")) → Return</code><br><code>45 if (((message.type === "bridge.update") &amp;&amp; (typeof message.version === "string")) &amp;&amp; /^\d+(?:\.\d+){1,3}$/u.test(message.version))</code><br><code>52 if (message.type === "bridge.release")</code> |
| [server-lifecycle.js:47](../../../../../src/diagnostics/server-lifecycle.js#L47) · 열 145 <code>bridge.prepareUpdate&#91;0&#93;(result)</code><br>↳ <code>onProcessMessage L42 · 열 28</code><br><code>message.version</code><br><code>message.buildId</code> | <code>48 process.send?.({type: "bridge.update.result", version: message.version, buildId: message.buildId, ...result})</code><br><code>49 gracefulShutdown("UPDATE")</code> | — | — | <code>49 if (result.status === "RELOADED")</code> |
| [server-lifecycle.js:50](../../../../../src/diagnostics/server-lifecycle.js#L50) · 열 16 <code>bridge.prepareUpdate&#91;0&#93;(error)</code><br>↳ <code>onProcessMessage L42 · 열 28</code><br><code>message.version</code><br><code>message.buildId</code> | <code>50 process.send?.({type: "bridge.update.result", version: message.version, buildId: message.buildId, status: "FAILED", reason: error.message})</code> | <code>process.send?.({type:"bridge.update.result", version:message.version, buildId:message.buildId, status:"FAILED", reason:error.message})</code> | — | — |
| [server-lifecycle.js:53](../../../../../src/diagnostics/server-lifecycle.js#L53) · 열 48 <code>bridge.prepareManagedRelease&#91;0&#93;()</code><br>↳ <code>onProcessMessage L42 · 열 28</code> | <code>53 process.send?.({type: "bridge.release.status", ...bridge.releaseStatus()})</code><br><code>53 bridge.releaseStatus()</code> | <code>process.send?.({type:"bridge.release.status", ...bridge.releaseStatus()})</code> | — | — |
| [server-lifecycle.js:54](../../../../../src/diagnostics/server-lifecycle.js#L54) · 열 16 <code>bridge.prepareManagedRelease&#91;0&#93;()</code><br>↳ <code>onProcessMessage L42 · 열 28</code> | <code>54 process.send?.({type: "bridge.release.status", ...bridge.releaseStatus()})</code><br><code>54 bridge.releaseStatus()</code> | <code>process.send?.({type:"bridge.release.status", ...bridge.releaseStatus()})</code> | — | — |
