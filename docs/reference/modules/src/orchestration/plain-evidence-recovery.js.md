---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/plain-evidence-recovery.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/plain-evidence-recovery.js)


[구현](../../../../../src/orchestration/plain-evidence-recovery.js) · <code>SHA-256 4920bc9aca63911b3fc26eee9f166864bbcb374b97760712c71814dc996e904d</code>

**외부 공개 이름** <code>createPlainEvidenceRecoveryScope</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/server.js](../server.js.md) | 27 | <code>import { createPlainEvidenceRecoveryScope }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [plain-evidence-recovery.js:1](../../../../../src/orchestration/plain-evidence-recovery.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [plain-evidence-recovery.js:1](../../../../../src/orchestration/plain-evidence-recovery.js#L1) · 열 8 <code>createPlainEvidenceRecoveryScope()</code> | — | <code>3 {current: L4 · 열 16, run: L5 · 열 14}</code> | <code>2 current = null</code> | — |
| [plain-evidence-recovery.js:4](../../../../../src/orchestration/plain-evidence-recovery.js#L4) · 열 16 <code>current()</code><br>↳ <code>createPlainEvidenceRecoveryScope L1 · 열 8</code> | — | <code>4 current</code> | — | — |
| [plain-evidence-recovery.js:5](../../../../../src/orchestration/plain-evidence-recovery.js#L5) · 열 14 <code>async run(record, action)</code><br>↳ <code>createPlainEvidenceRecoveryScope L1 · 열 8</code> | <code>6 Object.assign(new Error("Plain evidence recovery is already active."), {code: "EVIDENCE_RECOVERY_BUSY"})</code><br><code>6 new Error("Plain evidence recovery is already active.")</code><br><code>8 await action()</code> | <code>8 await action()</code><br><code>throw 6 Object.assign(new Error("Plain evidence recovery is already active."), {code: "EVIDENCE_RECOVERY_BUSY"})</code> | <code>7 current = record</code><br><code>9 current = null</code> | <code>6 if current → Throw</code> |
