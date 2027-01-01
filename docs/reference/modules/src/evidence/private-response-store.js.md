---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/evidence/private-response-store.js

[모듈 색인](../../README.md) · [소스](../../../../../src/evidence/private-response-store.js)


[구현](../../../../../src/evidence/private-response-store.js) · <code>SHA-256 b647d5c264f261908dab822e2c2cd2349acf235f1bb37c5a4cf5ef726318e189</code>

**외부 공개 이름** <code>putPrivateResponse</code><br><code>readPrivateResponse</code><br><code>removePrivateResponseIfUnreferenced</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → directory L10 · 열 1, putPrivateResponse L26 · 열 8, readPrivateResponse L46 · 열 8, removePrivateResponseIfUnreferenced L54 · 열 8</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → directory L10 · 열 1, filename L19 · 열 1, putPrivateResponse L26 · 열 8, removePrivateResponseIfUnreferenced L54 · 열 8</code> |
| 3 | <code>node:crypto</code> | <code>import { createHash }</code> | <code>createHash → digest L7 · 열 16</code> |
| 4 | [src/domain/canonical-json.js](../domain/canonical-json.js.md) | <code>import { canonicalJson }</code> | <code>canonicalJson → putPrivateResponse L26 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/evidence/artifact-store.js](artifact-store.js.md) | 4 | <code>import { putPrivateResponse, readPrivateResponse, removePrivateResponseIfUnreferenced }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [private-response-store.js:1](../../../../../src/evidence/private-response-store.js#L1) · 열 1 <code>module</code> | — | — | <code>STORAGE = "PRIVATE_WEB_RESPONSE_V1"</code> | — |
| [private-response-store.js:7](../../../../../src/evidence/private-response-store.js#L7) · 열 16 <code>digest(content)</code> | <code>7 createHash("sha256").update(content).digest("hex")</code> | <code>&#96;sha256:${createHash("sha256").update(content).digest("hex")}&#96;</code> | — | — |
| [private-response-store.js:8](../../../../../src/evidence/private-response-store.js#L8) · 열 14 <code>fail(code)</code> | <code>8 Object.assign(new Error("Private response evidence is unavailable or invalid."), {code})</code><br><code>8 new Error("Private response evidence is unavailable or invalid.")</code> | <code>throw 8 Object.assign(new Error("Private response evidence is unavailable or invalid."), {code})</code> | — | — |
| [private-response-store.js:10](../../../../../src/evidence/private-response-store.js#L10) · 열 1 <code>directory(root, create = false)</code> | <code>11 target ← path.join(root, "private-web-responses")</code><br><code>12 fs.mkdirSync(target, {recursive: true, mode: 0o700})</code><br><code>13 stat ← fs.lstatSync(target)</code><br><code>14 stat.isDirectory()</code><br><code>14 stat.isSymbolicLink()</code><br><code>14 fail("PRIVATE_RESPONSE_STORAGE_INVALID")</code><br><code>15 fs.chmodSync(target, 0o700)</code> | <code>16 target</code> | — | <code>12 if create</code><br><code>14 if (!stat.isDirectory() &#124;&#124; stat.isSymbolicLink())</code><br><code>15 if (create &amp;&amp; (process.platform !== "win32"))</code> |
| [private-response-store.js:19](../../../../../src/evidence/private-response-store.js#L19) · 열 1 <code>filename(root, ref)</code> | <code>20 /^sha256:&#91;a-f0-9&#93;{64}$/u.test(ref.sha256)</code><br><code>21 fail("PRIVATE_RESPONSE_REFERENCE_INVALID")</code><br><code>23 path.join(directory(root), ref.sha256.slice(7))</code><br><code>23 directory(root)</code><br><code>23 ref.sha256.slice(7)</code> | <code>23 path.join(directory(root), ref.sha256.slice(7))</code> | — | <code>20 if (((ref?.storage !== STORAGE) &#124;&#124; (ref.redacted !== false)) &#124;&#124; !/^sha256:&#91;a-f0-9&#93;{64}$/u.test(ref.sha256))</code> |
| [private-response-store.js:26](../../../../../src/evidence/private-response-store.js#L26) · 열 8 <code>putPrivateResponse(root, record)</code> | <code>27 content ← Buffer.from(canonicalJson(record), "utf8")</code><br><code>27 canonicalJson(record)</code><br><code>28 digest(content)</code><br><code>30 target ← path.join(directory(root, true), ref.sha256.slice(7))</code><br><code>30 directory(root, true)</code><br><code>30 ref.sha256.slice(7)</code><br><code>33 fs.openSync(target, "wx", 0o600)</code><br><code>34 fs.writeFileSync(descriptor, content)</code><br><code>35 fs.fsyncSync(descriptor)</code><br><code>38 readPrivateResponse(root, ref)</code><br><code>40 fs.closeSync(descriptor)</code><br><code>42 fs.chmodSync(target, 0o600)</code><br><code>43 Object.freeze(ref)</code> | <code>43 Object.freeze(ref)</code><br><code>throw 37 error</code> | <code>28 ref = {storage: STORAGE, sha256: digest(content), size: content.length, mimeType: "application/json", redacted: false}</code><br><code>33 descriptor = fs.openSync(target, "wx", 0o600)</code> | <code>36 Catch error</code><br><code>37 if (error.code !== "EEXIST") → Throw</code><br><code>40 if (descriptor !== undefined)</code><br><code>42 if (process.platform !== "win32")</code> |
| [private-response-store.js:46](../../../../../src/evidence/private-response-store.js#L46) · 열 8 <code>readPrivateResponse(root, ref)</code> | <code>47 target ← filename(root, ref)</code><br><code>47 stat ← fs.lstatSync(target)</code><br><code>48 stat.isFile()</code><br><code>48 stat.isSymbolicLink()</code><br><code>48 fail("PRIVATE_RESPONSE_STORAGE_INVALID")</code><br><code>49 content ← fs.readFileSync(target)</code><br><code>50 digest(content)</code><br><code>50 fail("PRIVATE_RESPONSE_HASH_MISMATCH")</code><br><code>51 JSON.parse(content.toString("utf8"))</code><br><code>51 content.toString("utf8")</code> | <code>51 JSON.parse(content.toString("utf8"))</code> | — | <code>48 if (!stat.isFile() &#124;&#124; stat.isSymbolicLink())</code><br><code>50 if ((digest(content) !== ref.sha256) &#124;&#124; (content.length !== ref.size))</code> |
| [private-response-store.js:54](../../../../../src/evidence/private-response-store.js#L54) · 열 8 <code>removePrivateResponseIfUnreferenced(root, sha256, referenced)</code> | <code>55 /^sha256:&#91;a-f0-9&#93;{64}$/u.test(sha256)</code><br><code>55 fail("PRIVATE_RESPONSE_REFERENCE_INVALID")</code><br><code>56 referenced.has(sha256)</code><br><code>57 fs.unlinkSync(path.join(directory(root), sha256.slice(7)))</code><br><code>57 path.join(directory(root), sha256.slice(7))</code><br><code>57 directory(root)</code><br><code>57 sha256.slice(7)</code> | <code>56 false</code><br><code>57 true</code><br><code>58 false</code><br><code>throw 58 error</code> | — | <code>55 if !/^sha256:&#91;a-f0-9&#93;{64}$/u.test(sha256)</code><br><code>56 if referenced.has(sha256) → Return</code><br><code>58 Catch error</code><br><code>58 if (error.code === "ENOENT") → Return</code> |
