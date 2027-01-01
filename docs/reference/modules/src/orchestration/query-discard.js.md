---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/query-discard.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/query-discard.js)


[구현](../../../../../src/orchestration/query-discard.js) · <code>SHA-256 180e13edafab0a5ce32738f9c5f82b6e5f5bebeb4c82d772cba773ac9de3b2ee</code>

**외부 공개 이름** <code>activeQueries</code><br><code>queryDiscardLedger</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs/promises</code> | <code>import { readFile }</code> | <code>readFile → lookup L16 · 열 3</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → activeQueries L5 · 열 8, lookup L16 · 열 3</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/plain-sequential-query.js](plain-sequential-query.js.md) | 4 | <code>import { queryDiscardLedger, activeQueries }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [query-discard.js:1](../../../../../src/orchestration/query-discard.js#L1) · 열 1 <code>module</code> | <code>4 locks ← new Map()</code> | — | <code>locks = new Map()</code> | — |
| [query-discard.js:5](../../../../../src/orchestration/query-discard.js#L5) · 열 8 <code>activeQueries(root)</code> | <code>6 key ← path.resolve(root)</code><br><code>7 locks.has(key)</code><br><code>7 locks.set(key, new Set())</code><br><code>7 new Set()</code><br><code>8 locks.get(key)</code> | <code>8 locks.get(key)</code> | — | <code>7 if !locks.has(key)</code> |
| [query-discard.js:11](../../../../../src/orchestration/query-discard.js#L11) · 열 1 <code>reject(code)</code> | <code>12 Object.assign(new Error("Query delivery changed or is in use."), {code})</code><br><code>12 new Error("Query delivery changed or is in use.")</code> | <code>throw 12 Object.assign(new Error("Query delivery changed or is in use."), {code})</code> | — | — |
| [query-discard.js:15](../../../../../src/orchestration/query-discard.js#L15) · 열 8 <code>queryDiscardLedger({ readRun, saveRun, directory, roles, validRunId })</code> | — | <code>70 {findAbandonableQueryDelivery, recordQueryDiscard}</code> | — | — |
| [query-discard.js:16](../../../../../src/orchestration/query-discard.js#L16) · 열 3 <code>async lookup(root, owner)</code><br>↳ <code>queryDiscardLedger L15 · 열 8</code><br><code>event.turnId</code><br><code>event.runId</code><br><code>event.event</code><br><code>event.documentId</code> | <code>17 validRunId.test(owner.runId)</code><br><code>18 run ← await readRun(root, owner.runId)</code><br><code>19 &#91;"RECOVERY_REQUIRED", "RECOVERY_DISCARDED"&#93;.includes(run?.status)</code><br><code>20 matches ← roles.filter(L20 · 열 34)</code><br><code>30 log ← await readFile(path.join(directory(root, owner.runId), "transcript.jsonl"), "utf8").catch(L31 · 열 14)</code><br><code>30 path.join(directory(root, owner.runId), "transcript.jsonl")</code><br><code>30 directory(root, owner.runId)</code><br><code>32 log.split(/\r?\n/u)</code><br><code>33 line.trim()</code><br><code>34 event ← JSON.parse(line)</code><br><code>36 &#91;"RESPONSE_SAVED", "BROWSER_RECEIPT_PERSISTED", "ACK_CONFIRMED"&#93;.includes(event.event)</code> | <code>17 null</code><br><code>19 null</code><br><code>21 null</code><br><code>28 null</code><br><code>37 null</code><br><code>42 {run, entry, record}</code> | <code>22 role = matches&#91;0&#93;</code><br><code>22 entry = run.roles&#91;role&#93;</code><br><code>22 binding = entry.binding</code><br><code>23 done = (entry.discardIntent?.confirmed === true)</code><br><code>39 record = {kind: "QUERY", runStatus: run.status, role, runId: run.runId, sessionId: entry.sessionId, deliveryId: entry.turnId, conversationUrl: binding.conversationUrl, active: !done, state: (done ? "RECOVERY_DISCARDED" : "UNRESOLVED"), processingState: null, responseStored: false, tabId: binding.tabId, frameId: binding.frameId, documentId: binding.documentId}</code> | <code>17 if !validRunId.test(owner.runId) → Return</code><br><code>19 if !&#91;"RECOVERY_REQUIRED", "RECOVERY_DISCARDED"&#93;.includes(run?.status) → Return</code><br><code>21 if (matches.length !== 1) → Return</code><br><code>24 if ((((((((!done &amp;&amp; ((run.status !== "RECOVERY_REQUIRED") &#124;&#124; (entry.state !== "SUBMITTING"))) &#124;&#124; entry.response) &#124;&#124; entry.browserReceipt) &#124;&#124; (entry.sessionId !== owner.sessionId)) &#124;&#124; !binding) &#124;&#124; (binding.conversationUrl !== owner.conversationUrl)) &#124;&#124; (binding.runId &amp;&amp; (binding.runId !== owner.runId))) &#124;&#124; (binding.sessionId &amp;&amp; (binding.sessionId !== owner.sessionId))) → Return</code><br><code>32 ForOf const line of log.split(/\r?\n/u)</code><br><code>33 if !line.trim() → Continue</code><br><code>35 if ((event.turnId !== entry.turnId) &#124;&#124; (event.runId !== run.runId)) → Continue</code><br><code>36 if (&#91;"RESPONSE_SAVED", "BROWSER_RECEIPT_PERSISTED", "ACK_CONFIRMED"&#93;.includes(event.event) &#124;&#124; (((event.event === "UI_SEND_ATTEMPT_CONFIRMED") &amp;&amp; event.documentId) &amp;&amp; (event.documentId !== binding.documentId))) → Return</code> |
| [query-discard.js:20](../../../../../src/orchestration/query-discard.js#L20) · 열 34 <code>roles.filter&#91;0&#93;(name)</code><br>↳ <code>lookup L16 · 열 3</code> | — | <code>(run.roles?.&#91;name&#93;?.turnId === owner.currentDeliveryId)</code> | — | — |
| [query-discard.js:31](../../../../../src/orchestration/query-discard.js#L31) · 열 14 <code>readFile&#91;0&#93;(error)</code><br>↳ <code>lookup L16 · 열 3</code> | — | <code>31 ""</code><br><code>throw 31 error</code> | — | <code>31 if (error.code === "ENOENT") → Return</code> |
| [query-discard.js:45](../../../../../src/orchestration/query-discard.js#L45) · 열 3 <code>async findAbandonableQueryDelivery(root, owner)</code><br>↳ <code>queryDiscardLedger L15 · 열 8</code> | <code>46 await lookup(root, owner)</code> | <code>46 ((await lookup(root, owner))?.record ?? null)</code> | — | — |
| [query-discard.js:49](../../../../../src/orchestration/query-discard.js#L49) · 열 3 <code>async recordQueryDiscard(root, owner, confirmed)</code><br>↳ <code>queryDiscardLedger L15 · 열 8</code> | <code>50 active ← activeQueries(root)</code><br><code>51 active.has(owner.runId)</code><br><code>51 reject("WEB_SESSION_BUSY")</code><br><code>52 active.add(owner.runId)</code><br><code>54 found ← await lookup(root, owner)</code><br><code>55 &#91;"tabId", "documentId", "frameId"&#93;.some(L55 · 열 61)</code><br><code>56 reject("DELIVERY_RECOVERY_MISMATCH")</code><br><code>60 at ← new Date().toISOString()</code><br><code>67 await saveRun(root, run)</code><br><code>68 active.delete(owner.runId)</code> | <code>59 undefined</code> | <code>58 { run, entry } = found</code><br><code>61 entry.discardIntent = {confirmed, reason: (entry.discardIntent?.reason ?? owner.reason), at: (entry.discardIntent?.at ?? at)}</code><br><code>63 entry.discardIntent.confirmedAt = at</code><br><code>64 entry.state = run.state = run.status = "RECOVERY_DISCARDED"</code><br><code>64 run.state = run.status = "RECOVERY_DISCARDED"</code><br><code>64 run.status = "RECOVERY_DISCARDED"</code><br><code>65 run.completedAt = at</code> | <code>51 if active.has(owner.runId)</code><br><code>55 if (!found &#124;&#124; &#91;"tabId", "documentId", "frameId"&#93;.some(L55 · 열 61))</code><br><code>59 if (entry.discardIntent?.confirmed &#124;&#124; (entry.discardIntent &amp;&amp; !confirmed)) → Return</code><br><code>62 if confirmed</code> |
| [query-discard.js:55](../../../../../src/orchestration/query-discard.js#L55) · 열 61 <code>&#91;"tabId", "documentId", "frameId"&#93;.some&#91;0&#93;(key)</code><br>↳ <code>recordQueryDiscard L49 · 열 3</code> | — | <code>(found.record&#91;key&#93; !== owner.ownerSnapshot?.&#91;key&#93;)</code> | — | — |
