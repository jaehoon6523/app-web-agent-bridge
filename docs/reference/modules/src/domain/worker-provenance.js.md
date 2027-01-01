---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/domain/worker-provenance.js

[모듈 색인](../../README.md) · [소스](../../../../../src/domain/worker-provenance.js)


[구현](../../../../../src/domain/worker-provenance.js) · <code>SHA-256 4fd4b0c1ba6609c96193c08de32cfc9da35fd4a9f9ca008f25085590ba12fa56</code>

**외부 공개 이름** <code>workerProvenance</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/code-change-service.js](../orchestration/code-change-service.js.md) | 23 | <code>import { workerProvenance }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [worker-provenance.js:1](../../../../../src/domain/worker-provenance.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [worker-provenance.js:2](../../../../../src/domain/worker-provenance.js#L2) · 열 8 <code>workerProvenance(requested, completed)</code> | <code>3 completed.provider.trim()</code><br><code>4 completed.model.trim()</code> | <code>5 {requested: {provider: (requested?.provider ?? null), model: (requested?.model ?? null)}, reported: {provider: reportedProvider, model: reportedModel}, evidence: {provider: (reportedProvider ? "RUNTIME_REPORTED" : "CONFIGURED_ONLY"), model: (reportedModel ? "RUNTIME_REPORTED" : "CONFIGURED_ONLY")}}</code> | <code>3 reportedProvider = (((typeof completed?.provider === "string") &amp;&amp; completed.provider.trim()) ? completed.provider : null)</code><br><code>4 reportedModel = (((typeof completed?.model === "string") &amp;&amp; completed.model.trim()) ? completed.model : null)</code> | — |
