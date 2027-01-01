---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/canonical-record.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/canonical-record.js)


[구현](../../../../../src/persistence/canonical-record.js) · <code>SHA-256 d87c8077409c20cdc36fd3be2330a3ed851f15aaa31edfd2e028f71e1e8d1b43</code>

**외부 공개 이름** <code>decodeCanonicalJson</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/canonical-json.js](../domain/canonical-json.js.md) | <code>import { canonicalJson }</code> | <code>canonicalJson → decodeCanonicalJson L4 · 열 8</code> |
| 2 | [src/persistence/errors.js](errors.js.md) | <code>import { EventChainIntegrityError }</code> | <code>EventChainIntegrityError → decodeCanonicalJson L4 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 7 | <code>import { decodeCanonicalJson }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [canonical-record.js:1](../../../../../src/persistence/canonical-record.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [canonical-record.js:4](../../../../../src/persistence/canonical-record.js#L4) · 열 8 <code>decodeCanonicalJson(text, context)</code> | <code>5 new EventChainIntegrityError(&#96;${context} is not stored as JSON text&#96;)</code><br><code>7 JSON.parse(text)</code><br><code>8 new EventChainIntegrityError(&#96;${context} contains invalid JSON&#96;, {cause})</code><br><code>10 canonicalJson(parsed)</code><br><code>11 new EventChainIntegrityError(&#96;${context} is not canonical JSON data&#96;, {cause})</code><br><code>12 new EventChainIntegrityError(&#96;${context} is not stored in canonical JSON form&#96;)</code> | <code>13 parsed</code><br><code>throw 5 new EventChainIntegrityError(&#96;${context} is not stored as JSON text&#96;)</code><br><code>throw 8 new EventChainIntegrityError(&#96;${context} contains invalid JSON&#96;, {cause})</code><br><code>throw 11 new EventChainIntegrityError(&#96;${context} is not canonical JSON data&#96;, {cause})</code><br><code>throw 12 new EventChainIntegrityError(&#96;${context} is not stored in canonical JSON form&#96;)</code> | <code>7 parsed = JSON.parse(text)</code><br><code>10 encoded = canonicalJson(parsed)</code> | <code>5 if (typeof text !== "string") → Throw</code><br><code>8 Catch cause</code><br><code>11 Catch cause</code><br><code>12 if (encoded !== text) → Throw</code> |
