---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/helpers/artifacts.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/helpers/artifacts.mjs)


[구현](../../../../../../scripts/e2e/helpers/artifacts.mjs) · <code>SHA-256 7f153567c80f5e5440330efb84407eaf5c27e325ca919ef2d343d76a19fdbe95</code>

**외부 공개 이름** <code>addArtifactWrites</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → owner.add&#91;1&#93;@7.35</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → owner.add&#91;1&#93;@7.35</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/helpers/dashboard.mjs](dashboard.mjs.md) | 8 | <code>import { addArtifactWrites }</code> |
| [scripts/e2e/startup.mjs](../startup.mjs.md) | 10 | <code>import { addArtifactWrites }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [artifacts.mjs:1](../../../../../../scripts/e2e/helpers/artifacts.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [artifacts.mjs:5](../../../../../../scripts/e2e/helpers/artifacts.mjs#L5) · 열 8 <code>addArtifactWrites(owner, output, artifacts, phase = 90)</code> | <code>7 owner.add(&#96;artifact ${name}&#96;, L7 · 열 35, phase)</code> | — | — | <code>6 ForOf const &#91;name, content&#93; of artifacts</code> |
| [artifacts.mjs:7](../../../../../../scripts/e2e/helpers/artifacts.mjs#L7) · 열 35 <code>owner.add&#91;1&#93;(errors)</code><br>↳ <code>addArtifactWrites L5 · 열 8</code> | <code>7 fs.writeFileSync(path.join(output, name), content(errors))</code><br><code>7 path.join(output, name)</code><br><code>7 content(errors)</code> | <code>fs.writeFileSync(path.join(output, name), content(errors))</code> | — | — |
