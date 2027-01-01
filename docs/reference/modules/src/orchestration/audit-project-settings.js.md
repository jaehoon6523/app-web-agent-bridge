---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/audit-project-settings.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/audit-project-settings.js)


[구현](../../../../../src/orchestration/audit-project-settings.js) · <code>SHA-256 2cda492ce26f97562f14a599ea8b5e70546dae6c0ccdce6dcce1f1769485124f</code>

**외부 공개 이름** <code>AuditProjectSettings</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 8 | <code>AuditProjectSettings</code> | <code>—</code> | <code>constructor</code><br><code>snapshot</code><br><code>save</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → AuditProjectSettings.constructor L9 · 열 14, AuditProjectSettings.save L16 · 열 7</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → AuditProjectSettings.save L16 · 열 7</code> |
| 3 | <code>node:crypto</code> | <code>import { randomUUID }</code> | <code>randomUUID → AuditProjectSettings.save L16 · 열 7</code> |
| 4 | [src/orchestration/audit-project.js](audit-project.js.md) | <code>import { readAuditProject, validateAuditProject }</code> | <code>readAuditProject → AuditProjectSettings.constructor L9 · 열 14</code><br><code>validateAuditProject → AuditProjectSettings.save L16 · 열 7</code> |
| 5 | [src/domain/canonical-json.js](../domain/canonical-json.js.md) | <code>import { sha256CanonicalJson }</code> | <code>sha256CanonicalJson → AuditProjectSettings.snapshot L13 · 열 11, AuditProjectSettings.save L16 · 열 7</code> |
| 6 | [src/repository/git-change-workspace.js](../repository/git-change-workspace.js.md) | <code>import { GitChangeWorkspace }</code> | <code>GitChangeWorkspace → AuditProjectSettings.save L16 · 열 7</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/server.js](../server.js.md) | 30 | <code>import { AuditProjectSettings }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [audit-project-settings.js:1](../../../../../src/orchestration/audit-project-settings.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [audit-project-settings.js:9](../../../../../src/orchestration/audit-project-settings.js#L9) · 열 14 <code>AuditProjectSettings.constructor({ filename, fallbackFile })</code> | <code>11 readAuditProject((fs.existsSync(filename) ? filename : fallbackFile))</code><br><code>11 fs.existsSync(filename)</code> | — | <code>10 this.filename = filename</code><br><code>11 this.current = readAuditProject((fs.existsSync(filename) ? filename : fallbackFile))</code> | — |
| [audit-project-settings.js:13](../../../../../src/orchestration/audit-project-settings.js#L13) · 열 11 <code>AuditProjectSettings.snapshot()</code> | <code>14 structuredClone(this.current)</code><br><code>14 sha256CanonicalJson(this.current)</code> | <code>14 {...structuredClone(this.current), version: sha256CanonicalJson(this.current)}</code> | — | — |
| [audit-project-settings.js:16](../../../../../src/orchestration/audit-project-settings.js#L16) · 열 7 <code>AuditProjectSettings.save(project, expectedVersion)</code> | <code>18 Object.assign(new Error("설정이 변경됐습니다. 다시 불러온 뒤 저장하세요."), {code: "PROJECT_VERSION_CONFLICT"})</code><br><code>18 new Error("설정이 변경됐습니다. 다시 불러온 뒤 저장하세요.")</code><br><code>20 validated ← validateAuditProject(project)</code><br><code>21 target ← GitChangeWorkspace.inspectTarget(validated.targetRoot)</code><br><code>26 sha256CanonicalJson(previous)</code><br><code>26 sha256CanonicalJson(validated.requirements)</code><br><code>27 new Error("요구사항을 변경했다면 기준 버전도 변경하세요.")</code><br><code>29 fs.mkdirSync(path.dirname(this.filename), {recursive: true})</code><br><code>29 path.dirname(this.filename)</code><br><code>30 randomUUID()</code><br><code>32 fs.writeFileSync(temporary, &#96;${JSON.stringify(validated, null, 2)}\n&#96;, {flag: "wx"})</code><br><code>32 JSON.stringify(validated, null, 2)</code><br><code>33 fs.renameSync(temporary, this.filename)</code><br><code>35 fs.existsSync(temporary)</code><br><code>35 fs.unlinkSync(temporary)</code><br><code>38 this.snapshot()</code> | <code>38 this.snapshot()</code><br><code>throw 18 Object.assign(new Error("설정이 변경됐습니다. 다시 불러온 뒤 저장하세요."), {code: "PROJECT_VERSION_CONFLICT"})</code><br><code>throw 27 new Error("요구사항을 변경했다면 기준 버전도 변경하세요.")</code> | <code>22 validated.targetRoot = target.targetRoot</code><br><code>23 previous = this.current.project?.requirements</code><br><code>30 temporary = &#96;${this.filename}.${randomUUID()}.tmp&#96;</code><br><code>37 this.current = {project: validated, error: null}</code> | <code>17 if (expectedVersion !== this.snapshot().version) → Throw</code><br><code>24 if (((previous &amp;&amp; (previous.requirementsId === validated.requirements.requirementsId)) &amp;&amp; (previous.revision === validated.requirements.revision)) &amp;&amp; (sha256CanonicalJson(previous) !== sha256CanonicalJson(validated.requirements))) → Throw</code><br><code>35 if fs.existsSync(temporary)</code> |
