---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/artifact-references.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/artifact-references.js)


[구현](../../../../../src/persistence/artifact-references.js) · <code>SHA-256 8724599914c27614494888f6d05fcb31f89e824247e965ee1d4d027c57b07f29</code>

**외부 공개 이름** <code>listArtifactHashesEntity</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 81 | <code>import { listArtifactHashesEntity }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [artifact-references.js:1](../../../../../src/persistence/artifact-references.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [artifact-references.js:1](../../../../../src/persistence/artifact-references.js#L1) · 열 1 <code>collect(value, hashes)</code> | <code>2 /^sha256:&#91;0-9a-f&#93;{64}$/u.test(value)</code><br><code>2 hashes.add(value)</code><br><code>3 Array.isArray(value)</code><br><code>3 value.forEach(L3 · 열 48)</code><br><code>4 Object.values(value).forEach(L4 · 열 77)</code> | — | — | <code>2 if ((typeof value === "string") &amp;&amp; /^sha256:&#91;0-9a-f&#93;{64}$/u.test(value))</code><br><code>3 if Array.isArray(value)</code><br><code>4 if (value &amp;&amp; (typeof value === "object"))</code> |
| [artifact-references.js:3](../../../../../src/persistence/artifact-references.js#L3) · 열 48 <code>value.forEach&#91;0&#93;(item)</code><br>↳ <code>collect L1 · 열 1</code> | <code>3 collect(item, hashes)</code> | <code>collect(item, hashes)</code> | — | — |
| [artifact-references.js:4](../../../../../src/persistence/artifact-references.js#L4) · 열 77 <code>Object.values&#91;0&#93;(item)</code><br>↳ <code>collect L1 · 열 1</code> | <code>4 collect(item, hashes)</code> | <code>collect(item, hashes)</code> | — | — |
| [artifact-references.js:7](../../../../../src/persistence/artifact-references.js#L7) · 열 8 <code>listArtifactHashesEntity(database, runId = null)</code> | <code>9 database.prepare("SELECT payload_json FROM domain_events").all()</code><br><code>10 database.prepare("SELECT payload_json FROM domain_events WHERE run_id = ?").all(runId)</code><br><code>11 hashes ← new Set()</code><br><code>12 collect(JSON.parse(row.payload_json), hashes)</code><br><code>12 JSON.parse(row.payload_json)</code> | <code>13 hashes</code> | <code>8 rows = ((runId === null) ? database.prepare("SELECT payload_json FROM domain_events").all() : database.prepare("SELECT payload_json FROM domain_events WHERE run_id = ?").all(runId))</code> | <code>12 ForOf const row of rows</code> |
