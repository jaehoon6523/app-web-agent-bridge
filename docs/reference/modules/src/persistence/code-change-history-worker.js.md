---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/code-change-history-worker.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/code-change-history-worker.js)


[구현](../../../../../src/persistence/code-change-history-worker.js) · <code>SHA-256 10a5426a6312b3e5311cbf726ea24d92cb6f09cc41876a105283bd681dffbc0a</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:worker_threads</code> | <code>import { parentPort, workerData }</code> | <code>parentPort → checkCancelled L23 · 열 1, module L1 · 열 1</code><br><code>workerData → module L1 · 열 1</code> |
| 2 | [src/persistence/sqlite-database.js](sqlite-database.js.md) | <code>import { DatabaseSync }</code> | <code>DatabaseSync → module L1 · 열 1</code> |
| 3 | [src/persistence/code-change-history.js](code-change-history.js.md) | <code>import { verifyHistories }</code> | <code>verifyHistories → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [code-change-history-worker.js:1](../../../../../src/persistence/code-change-history-worker.js#L1) · 열 1 <code>module</code> | <code>5 cancellation ← new Int32Array(workerData.cancellation)</code><br><code>10 fixedErrorMessages ← new Set(&#91;"Code change history has missing versions.", "Code change history requires verified migration.", "Code change history integrity check failed.", "Code change current record differs from history.", "Code change history verification cancelled."&#93;)</code><br><code>30 checkCancelled()</code><br><code>32 new DatabaseSync(workerData.filename, {readOnly: !migrate})</code><br><code>33 database.exec("PRAGMA busy_timeout=0")</code><br><code>34 database.exec("PRAGMA query_only=1")</code><br><code>35 database.exec((migrate ? "BEGIN IMMEDIATE" : "BEGIN"))</code><br><code>37 verifyHistories(database, {migrate, checkCancelled})</code><br><code>38 verifyHistories(database, {checkCancelled})</code><br><code>39 checkCancelled()</code><br><code>40 database.exec("COMMIT")</code><br><code>45 database.exec("ROLLBACK")</code><br><code>45 cleanup.push(error)</code><br><code>48 database.close()</code><br><code>51 cleanup.push(error)</code><br><code>52 errors ← &#91;failure, ...cleanup&#93;.filter(L52 · 열 47)</code><br><code>54 errors.map(safeError)</code><br><code>54 safeError(failure)</code><br><code>55 parentPort.postMessage((error ? {ok: false, error, cleanupFailed: (cleanup.length &gt; 0), databaseClosed} : {ok: true, verified}))</code><br><code>58 parentPort.close()</code> | — | <code>cancellation = new Int32Array(workerData.cancellation)</code><br><code>transaction = false</code><br><code>verifiedVersions = 0</code><br><code>databaseClosed = false</code><br><code>cleanup = &#91;&#93;</code><br><code>fixedErrorMessages = new Set(&#91;"Code change history has missing versions.", "Code change history requires verified migration.", "Code change history integrity check failed.", "Code change current record differs from history.", "Code change history verification cancelled."&#93;)</code><br><code>migrate = (workerData.migrate === true)</code><br><code>32 database = new DatabaseSync(workerData.filename, {readOnly: !migrate})</code><br><code>36 transaction = true</code><br><code>37 verified = verifyHistories(database, {migrate, checkCancelled})</code><br><code>40 transaction = false</code><br><code>41 verified = null</code><br><code>43 failure = error</code><br><code>49 databaseClosed = true</code><br><code>errors = &#91;failure, ...cleanup&#93;.filter(L52 · 열 47)</code><br><code>error = (cleanup.length ? {message: "Code change history operation and cleanup failed.", code: "CODE_CHANGE_HISTORY_CLEANUP_FAILED", errors: errors.map(safeError)} : (failure &amp;&amp; safeError(failure)))</code> | <code>34 if !migrate</code><br><code>38 if migrate</code><br><code>41 if migrate</code><br><code>42 Catch error</code><br><code>45 if transaction</code><br><code>45 Catch error</code><br><code>47 if database</code><br><code>51 Catch error</code> |
| [code-change-history-worker.js:17](../../../../../src/persistence/code-change-history-worker.js#L17) · 열 1 <code>safeError(error)</code> | <code>19 fixedErrorMessages.has(error.message)</code> | <code>21 {message, code: error.code, errcode: error.errcode}</code> | <code>19 message = (fixedErrorMessages.has(error.message) ? error.message : "Code change history verification failed.")</code> | — |
| [code-change-history-worker.js:23](../../../../../src/persistence/code-change-history-worker.js#L23) · 열 1 <code>checkCancelled()</code> | <code>24 Atomics.load(cancellation, 0)</code><br><code>25 Object.assign(new Error("Code change history verification cancelled."), {code: "CODE_CHANGE_HISTORY_CANCELLED"})</code><br><code>25 new Error("Code change history verification cancelled.")</code><br><code>27 parentPort.postMessage({progress: verifiedVersions})</code> | <code>throw 25 Object.assign(new Error("Code change history verification cancelled."), {code: "CODE_CHANGE_HISTORY_CANCELLED"})</code> | <code>27 ++verifiedVersions</code> | <code>24 if Atomics.load(cancellation, 0) → Throw</code><br><code>27 if ((++verifiedVersions % 128) === 0)</code> |
| [code-change-history-worker.js:52](../../../../../src/persistence/code-change-history-worker.js#L52) · 열 47 <code>&#91;failure, ...cleanup&#93;.filter&#91;0&#93;(error)</code> | — | <code>(error !== undefined)</code> | — | — |
