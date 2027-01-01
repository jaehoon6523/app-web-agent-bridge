---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/reconnect.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/reconnect.js)


[구현](../../../../../extension/runtime/reconnect.js) · <code>SHA-256 9f52e06af1082391b0b8abee226b4739ae3129a0301a3ae77472b1db46d99e06</code>

**외부 공개 이름** <code>createReconnectController</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 33 | <code>import { createReconnectController }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [reconnect.js:1](../../../../../extension/runtime/reconnect.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [reconnect.js:1](../../../../../extension/runtime/reconnect.js#L1) · 열 8 <code>createReconnectController({ connect, connected, onError, wake = undefined, setTimer = setTimeout, clearTimer = clearTimeout })</code> | — | <code>51 controller</code> | <code>2 timer = null</code><br><code>3 attempts = 0</code><br><code>4 blocked = false</code><br><code>5 pairingAttempts = 0</code><br><code>6 controller = {cancel: L7 · 열 11, accepted: L12 · 열 13, requested: L15 · 열 14, schedulePairing: L21 · 열 20, schedule: L32 · 열 13}</code> | — |
| [reconnect.js:7](../../../../../extension/runtime/reconnect.js#L7) · 열 11 <code>cancel()</code><br>↳ <code>createReconnectController L1 · 열 8</code> | <code>8 clearTimer(timer)</code><br><code>10 wake?.cancel()</code> | — | <code>9 timer = null</code> | <code>8 if (timer !== null)</code> |
| [reconnect.js:12](../../../../../extension/runtime/reconnect.js#L12) · 열 13 <code>accepted()</code><br>↳ <code>createReconnectController L1 · 열 8</code> | <code>13 controller.requested()</code> | — | — | — |
| [reconnect.js:15](../../../../../extension/runtime/reconnect.js#L15) · 열 14 <code>requested()</code><br>↳ <code>createReconnectController L1 · 열 8</code> | <code>19 controller.cancel()</code> | — | <code>16 blocked = false</code><br><code>17 attempts = 0</code><br><code>18 pairingAttempts = 0</code> | — |
| [reconnect.js:21](../../../../../extension/runtime/reconnect.js#L21) · 열 20 <code>schedulePairing()</code><br>↳ <code>createReconnectController L1 · 열 8</code> | <code>22 connected()</code><br><code>25 wake?.schedule()</code><br><code>26 setTimer(L26 · 열 24, 30_000)</code> | <code>22 undefined</code> | <code>23 blocked = false</code><br><code>24 pairingAttempts++</code><br><code>26 timer = setTimer(L26 · 열 24, 30_000)</code> | <code>22 if (((timer !== null) &#124;&#124; connected()) &#124;&#124; (pairingAttempts &gt;= 10)) → Return</code> |
| [reconnect.js:26](../../../../../extension/runtime/reconnect.js#L26) · 열 24 <code>async setTimer&#91;0&#93;()</code><br>↳ <code>schedulePairing L21 · 열 20</code> | <code>28 await connect()</code><br><code>29 onError(error)</code><br><code>29 controller.schedulePairing()</code> | — | <code>27 timer = null</code> | <code>29 Catch error</code> |
| [reconnect.js:32](../../../../../extension/runtime/reconnect.js#L32) · 열 13 <code>schedule(closeCode)</code><br>↳ <code>createReconnectController L1 · 열 8</code> | <code>35 controller.cancel()</code><br><code>37 connected()</code><br><code>38 delay ← Math.min(30_000, (2_000 * (2 ** Math.min(attempts++, 4))))</code><br><code>38 Math.min(attempts++, 4)</code><br><code>39 wake?.schedule()</code><br><code>40 setTimer(L40 · 열 24, delay)</code> | <code>35 undefined</code><br><code>37 undefined</code> | <code>35 blocked = true</code><br><code>38 attempts++</code><br><code>40 timer = setTimer(L40 · 열 24, delay)</code> | <code>34 if ((closeCode === 4403) &#124;&#124; (closeCode === 4409))</code><br><code>37 if ((blocked &#124;&#124; (timer !== null)) &#124;&#124; connected()) → Return</code> |
| [reconnect.js:40](../../../../../extension/runtime/reconnect.js#L40) · 열 24 <code>async setTimer&#91;0&#93;()</code><br>↳ <code>schedule L32 · 열 13</code> | <code>42 await connect()</code><br><code>45 onError(error)</code><br><code>46 controller.schedule(0)</code> | <code>44 undefined</code> | <code>41 timer = null</code> | <code>43 Catch error</code><br><code>44 if blocked → Return</code> |
