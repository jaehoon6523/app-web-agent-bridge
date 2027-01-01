---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# public/plain-review-tab-state.js

[모듈 색인](../README.md) · [소스](../../../../public/plain-review-tab-state.js)


[구현](../../../../public/plain-review-tab-state.js) · <code>SHA-256 26d549dacdb91eae13e4e044d89025cad54c86fe328323d528e90ec2cf0e1390</code>

**외부 공개 이름** <code>applyClosedPlainTabReceipts</code><br><code>isCurrentPlainTabListRead</code><br><code>filterClosedPlainTabCandidates</code><br><code>isCurrentPlainTabPreflight</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [public/app.js](app.js.md) | 20 | <code>import { applyClosedPlainTabReceipts, filterClosedPlainTabCandidates, isCurrentPlainTabListRead, isCurrentPlainTabPreflight }</code> |
| [public/plain-workspace.js](plain-workspace.js.md) | 2 | <code>import { applyClosedPlainTabReceipts, filterClosedPlainTabCandidates, isCurrentPlainTabListRead, isCurrentPlainTabPreflight }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [plain-review-tab-state.js:1](../../../../public/plain-review-tab-state.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [plain-review-tab-state.js:1](../../../../public/plain-review-tab-state.js#L1) · 열 8 <code>applyClosedPlainTabReceipts(state, turns)</code> | <code>2 tabs ← new Map(state.tabs)</code><br><code>3 closedTabIds ← new Map((state.closedTabIds ?? &#91;&#93;))</code><br><code>12 Number.isSafeInteger(turn.tabId)</code><br><code>13 id ← String(turn.tabId)</code><br><code>14 candidate ← tabs.get(id)</code><br><code>15 alreadyClosed ← closedTabIds.has(id)</code><br><code>17 closedTabIds.set(id, (candidate?.documentId ?? ((preflight?.tabId === turn.tabId) ? preflight.documentId : null)))</code><br><code>19 tabs.delete(id)</code> | <code>25 {tabs, closedTabIds, selectedTabId, preflight, revision, listRead, changed}</code> | <code>4 selectedTabId = (state.selectedTabId ?? "")</code><br><code>5 preflight = (state.preflight ?? null)</code><br><code>6 revision = (state.revision ?? 0)</code><br><code>7 listRead = (state.listRead ?? 0)</code><br><code>8 changed = false</code><br><code>20 selectedTabId = ""</code><br><code>21 preflight = null</code><br><code>22 listRead += 1</code><br><code>23 changed = true</code> | <code>10 ForOf const turn of (turns ?? &#91;&#93;)</code><br><code>11 if (((turn?.receipt !== "TAB_CLEANUP") &#124;&#124; (turn.status !== "CLOSED")) &#124;&#124; !Number.isSafeInteger(turn.tabId)) → Continue</code><br><code>16 if (((alreadyClosed &amp;&amp; !candidate) &amp;&amp; (selectedTabId !== id)) &amp;&amp; (preflight?.tabId !== turn.tabId)) → Continue</code><br><code>20 if (selectedTabId === id)</code><br><code>21 if (preflight?.tabId === turn.tabId)</code> |
| [plain-review-tab-state.js:28](../../../../public/plain-review-tab-state.js#L28) · 열 8 <code>isCurrentPlainTabListRead({ requestRead, currentRead, requestRevision, currentRevision })</code> | — | <code>29 ((requestRead === currentRead) &amp;&amp; (requestRevision === currentRevision))</code> | — | — |
| [plain-review-tab-state.js:32](../../../../public/plain-review-tab-state.js#L32) · 열 8 <code>filterClosedPlainTabCandidates(tabs, closedTabIds)</code> | <code>33 next ← new Map()</code><br><code>34 pending ← new Map((closedTabIds ?? &#91;&#93;))</code><br><code>36 pending.has(id)</code><br><code>37 next.set(id, tab)</code><br><code>40 closedDocumentId ← pending.get(id)</code><br><code>43 pending.delete(id)</code><br><code>48 pending.delete(id)</code><br><code>49 next.set(id, tab)</code> | <code>51 {tabs: next, closedTabIds: pending}</code> | — | <code>35 ForOf const &#91;id, tab&#93; of tabs</code><br><code>36 if !pending.has(id)</code><br><code>41 if (closedDocumentId === null)</code><br><code>46 if (closedDocumentId === tab.documentId) → Continue</code> |
| [plain-review-tab-state.js:54](../../../../public/plain-review-tab-state.js#L54) · 열 8 <code>isCurrentPlainTabPreflight({ tab, selectedTabId, currentTab, requestRevision, currentRevision })</code> | <code>56 String(selectedTabId)</code><br><code>56 String(tab?.tabId)</code> | <code>55 ((((requestRevision === currentRevision) &amp;&amp; (String(selectedTabId) === String(tab?.tabId))) &amp;&amp; (currentTab?.tabId === tab?.tabId)) &amp;&amp; (currentTab?.documentId === tab?.documentId))</code> | — | — |
