---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/verification-gui-contract.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/verification-gui-contract.mjs)


[구현](../../../../scripts/verification-gui-contract.mjs) · <code>SHA-256 7900658c8dde9e654bfb3d68314a6d3398332354afb2bbe244669fc4c06723e0</code>

**외부 공개 이름** <code>requiredGuiScenarios</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/preparation-tab-ux-browser.mjs](preparation-tab-ux-browser.mjs.md) | 1 | <code>import {requiredGuiScenarios}</code> |
| [scripts/verification-plan.mjs](verification-plan.mjs.md) | 1 | <code>import {requiredGuiScenarios}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [verification-gui-contract.mjs:1](../../../../scripts/verification-gui-contract.mjs#L1) · 열 1 <code>module</code> | <code>2 requiredGuiScenarios ← Object.freeze(&#91;'tab-explicit-selection', 'tab-stale-hint-unknown-result', 'controller-responsive-states', 'transmission-progress', 'popup-window-recovery', 'popup-diagnostic-export', 'controller-offline-export', 'detached-popup-layout'&#93;)</code> | — | <code>requiredGuiScenarios = Object.freeze(&#91;'tab-explicit-selection', 'tab-stale-hint-unknown-result', 'controller-responsive-states', 'transmission-progress', 'popup-window-recovery', 'popup-diagnostic-export', 'controller-offline-export', 'detached-popup-layout'&#93;)</code> | — |
