---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/server-watchdog.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/server-watchdog.mjs)


[구현](../../../../scripts/server-watchdog.mjs) · <code>SHA-256 a7e223d3b00abb4b4fc9a686588ada4fbd9807a62e807d82861fddc6aa6d7c76</code>

**외부 공개 이름** <code>watchServerProcess</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:perf_hooks</code> | <code>import { performance }</code> | <code>performance → watchServerProcess L5 · 열 8, message L13 · 열 3, setInterval&#91;0&#93;@66.29</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/diagnose-server.mjs](diagnose-server.mjs.md) | 7 | <code>import { watchServerProcess }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [server-watchdog.mjs:1](../../../../scripts/server-watchdog.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [server-watchdog.mjs:5](../../../../scripts/server-watchdog.mjs#L5) · 열 8 <code>watchServerProcess(child, record, { intervalMs=250, staleMs=1500, onHeartbeat } = {})</code> | <code>6 silenceSince ← performance.now()</code><br><code>11 lastTick ← performance.now()</code><br><code>56 child.on("message", message)</code><br><code>66 timer ← setInterval(L66 · 열 29, intervalMs)</code> | <code>77 L77 · 열 10</code> | <code>7 starting = true</code><br><code>8 missing = null</code><br><code>9 startupWarning = null</code><br><code>10 lastStage = "process.starting"</code><br><code>12 request = {}</code><br><code>57 observerDelayed = false</code> | — |
| [server-watchdog.mjs:13](../../../../scripts/server-watchdog.mjs#L13) · 열 3 <code>message(event)</code><br>↳ <code>watchServerProcess L5 · 열 8</code><br><code>event.type</code><br><code>event.loopDelayMs</code><br><code>event.monotonicMs</code><br><code>event.requestId</code><br><code>event.route</code> | <code>18 now ← performance.now()</code><br><code>19 checkSilence(now)</code><br><code>29 now ← performance.now()</code><br><code>31 checkSilence(now)</code><br><code>33 onHeartbeat?.(event)</code><br><code>35 record({type: "watchdog.resumed", silenceMs: ((warning.endedAt ?? now) - warning.since), loopDelayMs: event.loopDelayMs, deliveryLagMs: (Number.isFinite(event.monotonicMs) ? Math.max(0, ((performance.timeOrigin + now) - event.monotonicMs)) : null), ...warning.context})</code><br><code>36 Number.isFinite(event.monotonicMs)</code><br><code>36 Math.max(0, ((performance.timeOrigin + now) - event.monotonicMs))</code><br><code>39 record({type: "event-loop.delay", loopDelayMs: event.loopDelayMs, lastStage, ...request})</code><br><code>50 /^(?:runtime&#124;preparation)\.initialization\.&#124;^preparation\.mutation\.&#124;^state\.&#124;^persistence\./u.test(event.type)</code><br><code>54 record(event)</code> | <code>14 undefined</code><br><code>43 undefined</code> | <code>21 startupWarning = (missing &amp;&amp; {...missing, endedAt: now})</code><br><code>22 missing = null</code><br><code>23 starting = false</code><br><code>24 silenceSince = now</code><br><code>25 lastStage = event.type</code><br><code>28 starting = false</code><br><code>32 observerDelayed = false</code><br><code>41 startupWarning = missing = null</code><br><code>41 missing = null</code><br><code>42 silenceSince = now</code><br><code>45 starting = false</code><br><code>47 lastStage = event.type</code><br><code>48 request = {requestId: event.requestId, route: event.route}</code><br><code>51 lastStage = event.type</code><br><code>52 request = {requestId: event.requestId, route: event.route}</code> | <code>14 if (!event &#124;&#124; (typeof event.type !== "string")) → Return</code><br><code>17 if ((event.type === "server.listening") &amp;&amp; starting)</code><br><code>27 if (event.type === "heartbeat")</code><br><code>31 if (!observerDelayed &#124;&#124; (event.loopDelayMs &gt;= staleMs))</code><br><code>34 ForOf const warning of &#91;startupWarning, missing&#93;</code><br><code>35 if warning</code><br><code>38 if (!missing &amp;&amp; (event.loopDelayMs &gt;= staleMs))</code><br><code>45 if (event.requestId !== undefined)</code><br><code>46 if ((event.type === "request.received") &#124;&#124; (event.type === "request.express"))</code><br><code>50 if /^(?:runtime&#124;preparation)\.initialization\.&#124;^preparation\.mutation\.&#124;^state\.&#124;^persistence\./u.test(event.type)</code><br><code>52 if (event.requestId !== undefined)</code> |
| [server-watchdog.mjs:58](../../../../scripts/server-watchdog.mjs#L58) · 열 3 <code>checkSilence(now)</code><br>↳ <code>watchServerProcess L5 · 열 8</code> | <code>63 record({type: "watchdog.unresponsive", silenceMs, ...missing.context})</code> | — | <code>59 silenceMs = (now - silenceSince)</code><br><code>62 missing = {since: silenceSince, context: {lastStage, ...request}}</code> | <code>60 if (!missing &amp;&amp; (silenceMs &gt;= staleMs))</code> |
| [server-watchdog.mjs:66](../../../../scripts/server-watchdog.mjs#L66) · 열 29 <code>setInterval&#91;0&#93;()</code><br>↳ <code>watchServerProcess L5 · 열 8</code> | <code>67 now ← performance.now()</code><br><code>69 Math.max(intervalMs, (staleMs - intervalMs))</code><br><code>71 record({type: "watchdog.observerDelayed", silenceMs: (now - silenceSince), watchdogTickDelayMs: Math.max(0, (gap - intervalMs)), lastStage, ...request})</code><br><code>71 Math.max(0, (gap - intervalMs))</code><br><code>75 checkSilence(now)</code> | <code>72 undefined</code> | <code>67 gap = (now - lastTick)</code><br><code>68 lastTick = now</code><br><code>70 observerDelayed = true</code><br><code>74 observerDelayed = false</code> | <code>69 if ((!missing &amp;&amp; ((now - silenceSince) &gt;= staleMs)) &amp;&amp; (gap &gt;= Math.max(intervalMs, (staleMs - intervalMs))))</code> |
| [server-watchdog.mjs:77](../../../../scripts/server-watchdog.mjs#L77) · 열 10 <code>λ()</code><br>↳ <code>watchServerProcess L5 · 열 8</code> | <code>77 clearInterval(timer)</code><br><code>77 child.off("message", message)</code> | — | — | — |
