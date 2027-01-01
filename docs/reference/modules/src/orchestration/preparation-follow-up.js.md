---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/preparation-follow-up.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/preparation-follow-up.js)


[구현](../../../../../src/orchestration/preparation-follow-up.js) · <code>SHA-256 324eb39a17b810a563054b95f8bc6ba21d3f7b7a6499c6a7b5d84f49995a7754</code>

**외부 공개 이름** <code>followUpHandoffNotes</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/preparation-service.js](preparation-service.js.md) | 19 | <code>import { followUpHandoffNotes }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [preparation-follow-up.js:1](../../../../../src/orchestration/preparation-follow-up.js#L1) · 열 1 <code>module</code> | — | — | <code>MAX_FOLLOW_UP_HANDOFF_NOTES = 20</code><br><code>MAX_FOLLOW_UP_HANDOFF_CHARS = 12_000</code> | — |
| [preparation-follow-up.js:3](../../../../../src/orchestration/preparation-follow-up.js#L3) · 열 8 <code>followUpHandoffNotes(prior)</code> | <code>4 valid ← (Array.isArray(prior?.operatorNotes) ? prior.operatorNotes : &#91;&#93;).filter(L5 · 열 13).map(L7 · 열 10)</code><br><code>4 Array.isArray(prior?.operatorNotes)</code><br><code>20 selected.push(note)</code><br><code>23 selected.reverse()</code><br><code>27 Math.max(0, (valid.length - selected.length))</code> | <code>24 {items: selected, totalCount: valid.length, omittedCount: Math.max(0, (valid.length - selected.length))}</code> | <code>15 selected = &#91;&#93;</code><br><code>16 chars = 0</code><br><code>17 index = (valid.length - 1)</code><br><code>17 index--</code><br><code>18 note = valid&#91;index&#93;</code><br><code>21 chars += note.text.length</code> | <code>17 For ((index &gt;= 0) &amp;&amp; (selected.length &lt; MAX_FOLLOW_UP_HANDOFF_NOTES))</code><br><code>19 if ((chars + note.text.length) &gt; MAX_FOLLOW_UP_HANDOFF_CHARS) → Break</code> |
| [preparation-follow-up.js:5](../../../../../src/orchestration/preparation-follow-up.js#L5) · 열 13 <code>&#91;0&#93;(note)</code><br>↳ <code>followUpHandoffNotes L3 · 열 8</code> | <code>5 &#91;"NOTE", "DECISION"&#93;.includes(note?.kind)</code><br><code>6 note.text.trim()</code> | <code>((&#91;"NOTE", "DECISION"&#93;.includes(note?.kind) &amp;&amp; (typeof note?.text === "string")) &amp;&amp; note.text.trim())</code> | — | — |
| [preparation-follow-up.js:7](../../../../../src/orchestration/preparation-follow-up.js#L7) · 열 10 <code>&#91;0&#93;(note)</code><br>↳ <code>followUpHandoffNotes L3 · 열 8</code> | <code>10 note.text.trim()</code> | <code>{noteId: ((typeof note.noteId === "string") ? note.noteId : null), kind: note.kind, text: note.text.trim(), phase: ((typeof note.phase === "string") ? note.phase : null), candidateId: ((typeof note.candidateId === "string") ? note.candidateId : null), createdAt: ((typeof note.createdAt === "string") ? note.createdAt : null)}</code> | — | — |
