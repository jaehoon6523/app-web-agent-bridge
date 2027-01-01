---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/code-change-history.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/code-change-history.js)


[구현](../../../../../src/persistence/code-change-history.js) · <code>SHA-256 8519edbac248add13b714987614e4a1ab2137666d40b0084fdad83c9dde22bd6</code>

**외부 공개 이름** <code>historyHash</code><br><code>verifyHistory</code><br><code>verifyHistories</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/canonical-json.js](../domain/canonical-json.js.md) | <code>import { sha256CanonicalJson, sha256Text }</code> | <code>sha256CanonicalJson → historyHash L3 · 열 8, verifyHistory L16 · 열 8</code><br><code>sha256Text → verifyHistory L16 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/persistence/code-change-history-worker.js](code-change-history-worker.js.md) | 3 | <code>import { verifyHistories }</code> |
| [src/persistence/code-change-store.js](code-change-store.js.md) | 7 | <code>import { historyHash, verifyHistory, verifyHistories }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [code-change-history.js:1](../../../../../src/persistence/code-change-history.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [code-change-history.js:3](../../../../../src/persistence/code-change-history.js#L3) · 열 8 <code>historyHash(runId, version, recordHash, previousHash)</code> | <code>4 sha256CanonicalJson({kind: "CODE_CHANGE_HISTORY", runId, version, recordHash, previousHash})</code> | <code>4 sha256CanonicalJson({kind: "CODE_CHANGE_HISTORY", runId, version, recordHash, previousHash})</code> | — | — |
| [code-change-history.js:7](../../../../../src/persistence/code-change-history.js#L7) · 열 1 <code>hasCanonicalKeyOrder(value)</code> | <code>9 Array.isArray(value)</code><br><code>9 value.every(hasCanonicalKeyOrder)</code><br><code>10 keys ← Object.keys(value)</code><br><code>11 keys.every(L11 · 열 21)</code> | <code>8 true</code><br><code>9 value.every(hasCanonicalKeyOrder)</code><br><code>11 keys.every(L11 · 열 21)</code> | — | <code>8 if ((value === null) &#124;&#124; (typeof value !== "object")) → Return</code><br><code>9 if Array.isArray(value) → Return</code> |
| [code-change-history.js:11](../../../../../src/persistence/code-change-history.js#L11) · 열 21 <code>keys.every&#91;0&#93;(key, index)</code><br>↳ <code>hasCanonicalKeyOrder L7 · 열 1</code> | <code>11 hasCanonicalKeyOrder(value&#91;key&#93;)</code> | <code>(((index === 0) &#124;&#124; (keys&#91;(index - 1)&#93; &lt; key)) &amp;&amp; hasCanonicalKeyOrder(value&#91;key&#93;))</code> | — | — |
| [code-change-history.js:16](../../../../../src/persistence/code-change-history.js#L16) · 열 8 <code>verifyHistory(database, current, {migrate = false, checkCancelled = () =&gt; {}} = {})</code> | <code>18 counts ← database.prepare(&#96;SELECT COUNT(*) AS count, SUM(entry_hash IS NULL AND previous_hash IS NULL) AS unchained FROM main.code_change_history WHERE run_id=?&#96;).get(runId)</code><br><code>21 Number(counts.count)</code><br><code>21 Number(current.version)</code><br><code>22 new Error("Code change history has missing versions.")</code><br><code>24 Number(counts.unchained)</code><br><code>24 Number(counts.count)</code><br><code>26 Object.assign(new Error("Code change history requires verified migration."), {code: "CODE_CHANGE_HISTORY_MIGRATION_REQUIRED"})</code><br><code>26 new Error("Code change history requires verified migration.")</code><br><code>29 database.prepare("UPDATE main.code_change_history SET previous_hash=?,entry_hash=? WHERE run_id=? AND version=?")</code><br><code>32 first ← database.prepare("SELECT * FROM main.code_change_history WHERE run_id=? ORDER BY version LIMIT 1")</code><br><code>33 next ← database.prepare("SELECT * FROM main.code_change_history WHERE run_id=? AND version&gt;? ORDER BY version LIMIT 1")</code><br><code>34 row ← first.get(runId)</code><br><code>34 next.get(runId, row.version)</code><br><code>35 checkCancelled()</code><br><code>37 json ← String(row.record_json)</code><br><code>37 record ← JSON.parse(json)</code><br><code>39 hasCanonicalKeyOrder(record)</code><br><code>39 JSON.stringify(record)</code><br><code>40 sha256Text(json)</code><br><code>40 sha256CanonicalJson(record)</code><br><code>41 entryHash ← historyHash(runId, version, row.record_hash, previousHash)</code><br><code>42 Number(row.version)</code><br><code>45 new Error("Code change history integrity check failed.")</code><br><code>47 update.run(previousHash, entryHash, runId, version)</code><br><code>52 Number(current.version)</code><br><code>52 new Error("Code change current record differs from history.")</code> | <code>53 {runId, version, recordHash: current.record_hash, headHash: previousHash}</code><br><code>throw 22 new Error("Code change history has missing versions.")</code><br><code>throw 26 Object.assign(new Error("Code change history requires verified migration."), {code: "CODE_CHANGE_HISTORY_MIGRATION_REQUIRED"})</code><br><code>throw 45 new Error("Code change history integrity check failed.")</code><br><code>throw 52 new Error("Code change current record differs from history.")</code> | <code>17 runId = current.run_id</code><br><code>24 legacy = (Number(counts.unchained) === Number(counts.count))</code><br><code>28 previousHash = null</code><br><code>28 version = 0</code><br><code>29 update = (legacy ? database.prepare("UPDATE main.code_change_history SET previous_hash=?,entry_hash=? WHERE run_id=? AND version=?") : null)</code><br><code>34 row = next.get(runId, row.version)</code><br><code>36 version++</code><br><code>39 recordHash = ((hasCanonicalKeyOrder(record) &amp;&amp; (JSON.stringify(record) === json)) ? sha256Text(json) : sha256CanonicalJson(record))</code><br><code>48 previousHash = entryHash</code><br><code>49 latest = row</code> | <code>21 if (!counts.count &#124;&#124; (Number(counts.count) !== Number(current.version))) → Throw</code><br><code>25 if (legacy &amp;&amp; !migrate) → Throw</code><br><code>34 For row</code><br><code>42 if ((((((row.run_id !== runId) &#124;&#124; (Number(row.version) !== version)) &#124;&#124; (record.runId !== runId)) &#124;&#124; (record.version !== version)) &#124;&#124; (recordHash !== row.record_hash)) &#124;&#124; (!legacy &amp;&amp; ((row.previous_hash !== previousHash) &#124;&#124; (row.entry_hash !== entryHash)))) → Throw</code><br><code>47 if legacy</code><br><code>51 if (((latest.record_hash !== current.record_hash) &#124;&#124; (latest.record_json !== current.record_json)) &#124;&#124; (version !== Number(current.version))) → Throw</code> |
| [code-change-history.js:16](../../../../../src/persistence/code-change-history.js#L16) · 열 85 <code>λ()</code><br>↳ <code>verifyHistory L16 · 열 8</code> | — | — | — | — |
| [code-change-history.js:56](../../../../../src/persistence/code-change-history.js#L56) · 열 8 <code>verifyHistories(database, options = {})</code> | <code>58 database.prepare("SELECT * FROM main.code_change_runs ORDER BY rowid").all()</code><br><code>59 verified.push(verifyHistory(database, current, options))</code><br><code>59 verifyHistory(database, current, options)</code> | <code>61 verified</code> | <code>57 verified = &#91;&#93;</code> | <code>58 ForOf const current of database.prepare("SELECT * FROM main.code_change_runs ORDER BY rowid").all()</code> |
