---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/blind-input.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/blind-input.mjs)


[구현](../../../../scripts/blind-input.mjs) · <code>SHA-256 70ef0caa394b94700b50549f14492a5abb1d7d1c938e89379cdcae0d9569e7e9</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/orchestration/blind-input.js](../src/orchestration/blind-input.js.md) | <code>import { buildBlindInput }</code> | <code>buildBlindInput → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [blind-input.mjs:1](../../../../scripts/blind-input.mjs#L1) · 열 1 <code>module</code> | <code>2 &#91;root,base,target&#93; ← process.argv.slice(2)</code><br><code>3 console.log(JSON.stringify(buildBlindInput(root, base, target).manifest, null, 2))</code><br><code>3 JSON.stringify(buildBlindInput(root, base, target).manifest, null, 2)</code> | — | <code>&#91;root,base,target&#93; = process.argv.slice(2)</code> | — |
