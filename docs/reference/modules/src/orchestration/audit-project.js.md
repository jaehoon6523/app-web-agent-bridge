---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/audit-project.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/audit-project.js)


[구현](../../../../../src/orchestration/audit-project.js) · <code>SHA-256 70e392a70acd53666be72efce06af77af6325c84e2a8ce0cfd63fa82c2ccba53</code>

**외부 공개 이름** <code>validateAuditProject</code><br><code>readAuditProject</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → validateAuditProject L7 · 열 8, readAuditProject L20 · 열 8</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → validateAuditProject L7 · 열 8</code> |
| 3 | [src/domain/audit-contract.js](../domain/audit-contract.js.md) | <code>import { validateRequirements, validateAuditPolicy, nonempty, exactObject }</code> | <code>validateRequirements → validateAuditProject L7 · 열 8</code><br><code>validateAuditPolicy → validateAuditProject L7 · 열 8</code><br><code>nonempty → validateAuditProject L7 · 열 8</code><br><code>exactObject → validateAuditProject L7 · 열 8</code> |
| 4 | [src/evidence/candidate-evidence.js](../evidence/candidate-evidence.js.md) | <code>import { validateVerifications }</code> | <code>validateVerifications → validateAuditProject L7 · 열 8</code> |
| 5 | [src/orchestration/reviewer-settings.js](reviewer-settings.js.md) | <code>import { validateReviewerConfiguration }</code> | <code>validateReviewerConfiguration → validateAuditProject L7 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/audit-project-settings.js](audit-project-settings.js.md) | 4 | <code>import { readAuditProject, validateAuditProject }</code> |
| [src/orchestration/code-change-service.js](code-change-service.js.md) | 11 | <code>import { validateAuditProject }</code> |
| [src/runtime/live-discussion-runtime.js](../runtime/live-discussion-runtime.js.md) | 12 | <code>import { readAuditProject }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [audit-project.js:1](../../../../../src/orchestration/audit-project.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [audit-project.js:7](../../../../../src/orchestration/audit-project.js#L7) · 열 8 <code>validateAuditProject(value)</code> | <code>8 exactObject(value, &#91;"projectId", "targetRoot", "requirements", "policy", "verifications"&#93;, &#91;"reviewers"&#93;)</code><br><code>9 nonempty(value.projectId, "projectId")</code><br><code>10 path.isAbsolute(value.targetRoot)</code><br><code>10 new TypeError("Project targetRoot must be absolute.")</code><br><code>11 requirements ← validateRequirements(value.requirements)</code><br><code>11 verifications ← validateVerifications(value.verifications)</code><br><code>13 registered ← verifications.find(L13 · 열 43)</code><br><code>14 check.requiredResultFiles.some(L14 · 열 55)</code><br><code>14 new TypeError("Requirement verification or result file is not registered.")</code><br><code>16 fs.realpathSync(value.targetRoot)</code><br><code>17 validateAuditPolicy(value.policy)</code><br><code>18 validateReviewerConfiguration(value.reviewers)</code> | <code>16 {projectId: value.projectId, targetRoot: fs.realpathSync(value.targetRoot), requirements, policy: validateAuditPolicy(value.policy), verifications, reviewers: validateReviewerConfiguration(value.reviewers)}</code><br><code>throw 10 new TypeError("Project targetRoot must be absolute.")</code><br><code>throw 14 new TypeError("Requirement verification or result file is not registered.")</code> | — | <code>10 if !path.isAbsolute(value.targetRoot) → Throw</code><br><code>12 ForOf const requirement of requirements.items</code><br><code>12 ForOf const check of (requirement.verificationMethod.checks ?? &#91;&#93;)</code><br><code>14 if (!registered &#124;&#124; check.requiredResultFiles.some(L14 · 열 55)) → Throw</code> |
| [audit-project.js:13](../../../../../src/orchestration/audit-project.js#L13) · 열 43 <code>verifications.find&#91;0&#93;(v)</code><br>↳ <code>validateAuditProject L7 · 열 8</code> | — | <code>(v.verificationId === check.verificationId)</code> | — | — |
| [audit-project.js:14](../../../../../src/orchestration/audit-project.js#L14) · 열 55 <code>check.requiredResultFiles.some&#91;0&#93;(f)</code><br>↳ <code>validateAuditProject L7 · 열 8</code> | <code>14 registered.resultFiles.includes(f)</code> | <code>!registered.resultFiles.includes(f)</code> | — | — |
| [audit-project.js:20](../../../../../src/orchestration/audit-project.js#L20) · 열 8 <code>readAuditProject(filename)</code> | <code>22 validateAuditProject(JSON.parse(fs.readFileSync(filename, "utf8")))</code><br><code>22 JSON.parse(fs.readFileSync(filename, "utf8"))</code><br><code>22 fs.readFileSync(filename, "utf8")</code> | <code>21 {project: null, error: "‘프로젝트 설정’에서 대상 저장소·요구사항·검증·한도를 지정하세요."}</code><br><code>22 {project: validateAuditProject(JSON.parse(fs.readFileSync(filename, "utf8"))), error: null}</code><br><code>23 {project: null, error: &#96;감사 프로젝트 설정을 확인하세요: ${error.message}&#96;}</code> | — | <code>21 if !filename → Return</code><br><code>23 Catch error</code> |
