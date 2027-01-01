---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/web/extension-pairing.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/web/extension-pairing.js)


[구현](../../../../../../src/runtime/web/extension-pairing.js) · <code>SHA-256 16f7ef244160cb8899ff005698c80b7f7141b4fa176a69c8bd036037e39b8f78</code>

**외부 공개 이름** <code>createExtensionIdentityPairing</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:crypto</code> | <code>import { createHmac, randomUUID }</code> | <code>createHmac → createExtensionIdentityPairing L12 · 열 8</code><br><code>randomUUID → approve L34 · 열 12</code> |
| 2 | <code>node:fs</code> | <code>import fs</code> | <code>fs → createExtensionIdentityPairing L12 · 열 8, audit L27 · 열 3, approve L34 · 열 12</code> |
| 3 | <code>node:path</code> | <code>import path</code> | <code>path → createExtensionIdentityPairing L12 · 열 8, audit L27 · 열 3</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/server.js](../../server.js.md) | 15 | <code>import { createExtensionIdentityPairing }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [extension-pairing.js:1](../../../../../../src/runtime/web/extension-pairing.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [extension-pairing.js:5](../../../../../../src/runtime/web/extension-pairing.js#L5) · 열 1 <code>failure(code, message)</code> | <code>5 Object.assign(new Error(message), {code})</code><br><code>5 new Error(message)</code> | <code>5 Object.assign(new Error(message), {code})</code> | — | — |
| [extension-pairing.js:6](../../../../../../src/runtime/web/extension-pairing.js#L6) · 열 1 <code>identity(value)</code> | <code>7 /^&#91;\w-&#93;{1,128}$/u.test(value)</code><br><code>7 failure("PAIRING_IDENTITY_INVALID", "A valid extension identity is required.")</code> | <code>8 value</code><br><code>throw 7 failure("PAIRING_IDENTITY_INVALID", "A valid extension identity is required.")</code> | — | <code>7 if ((typeof value !== "string") &#124;&#124; !/^&#91;\w-&#93;{1,128}$/u.test(value)) → Throw</code> |
| [extension-pairing.js:12](../../../../../../src/runtime/web/extension-pairing.js#L12) · 열 8 <code>createExtensionIdentityPairing({ directory, configuredIdentity, sharedSecret, now = () =&gt; new Date() })</code> | <code>13 identity(configuredIdentity)</code><br><code>14 fingerprint ← createHmac("sha256", sharedSecret).update(("extension-pairing-v1\0" + configuredIdentity)).digest("hex")</code><br><code>15 filename ← path.join(directory, "extension-pairing.json")</code><br><code>16 auditFile ← path.join(directory, "extension-pairing", "events.jsonl")</code><br><code>19 saved ← JSON.parse(fs.readFileSync(filename, "utf8"))</code><br><code>19 fs.readFileSync(filename, "utf8")</code><br><code>21 failure("PAIRING_RECORD_INVALID", "The extension pairing record is invalid.")</code><br><code>23 identity(saved.identity)</code> | <code>32 {identity: L33 · 열 17, approve: L34 · 열 12}</code><br><code>throw 21 failure("PAIRING_RECORD_INVALID", "The extension pairing record is invalid.")</code><br><code>throw 25 error</code> | <code>17 currentIdentity = configuredIdentity</code><br><code>23 currentIdentity = identity(saved.identity)</code> | <code>20 if (((saved.schemaVersion !== 1) &#124;&#124; (typeof saved.fingerprint !== "string")) &#124;&#124; (typeof saved.identity !== "string")) → Throw</code><br><code>23 if (saved.fingerprint === fingerprint)</code><br><code>24 Catch error</code><br><code>25 if (error.code !== "ENOENT") → Throw</code> |
| [extension-pairing.js:12](../../../../../../src/runtime/web/extension-pairing.js#L12) · 열 101 <code>λ()</code><br>↳ <code>createExtensionIdentityPairing L12 · 열 8</code> | <code>12 new Date()</code> | <code>new Date()</code> | — | — |
| [extension-pairing.js:27](../../../../../../src/runtime/web/extension-pairing.js#L27) · 열 3 <code>audit(phase, candidate, previousIdentity, code = null)</code><br>↳ <code>createExtensionIdentityPairing L12 · 열 8</code> | <code>28 fs.mkdirSync(path.dirname(auditFile), {recursive: true, mode: 0o700})</code><br><code>28 path.dirname(auditFile)</code><br><code>29 fs.appendFileSync(auditFile, (JSON.stringify({phase, candidateIdentity: candidate, previousIdentity, code, at: now().toISOString()}) + "\n"), {mode: 0o600})</code><br><code>29 JSON.stringify({phase, candidateIdentity: candidate, previousIdentity, code, at: now().toISOString()})</code><br><code>30 now().toISOString()</code> | — | — | — |
| [extension-pairing.js:33](../../../../../../src/runtime/web/extension-pairing.js#L33) · 열 17 <code>identity()</code><br>↳ <code>createExtensionIdentityPairing L12 · 열 8</code> | — | <code>33 currentIdentity</code> | — | — |
| [extension-pairing.js:34](../../../../../../src/runtime/web/extension-pairing.js#L34) · 열 12 <code>approve(candidate, expectedCurrentIdentity)</code><br>↳ <code>createExtensionIdentityPairing L12 · 열 8</code> | <code>35 identity(candidate)</code><br><code>36 failure("PAIRING_CHANGED", "The expected extension identity changed; inspect again.")</code><br><code>39 audit("STARTED", candidate, previousIdentity)</code><br><code>40 randomUUID()</code><br><code>42 fs.mkdirSync(directory, {recursive: true, mode: 0o700})</code><br><code>43 file ← fs.openSync(temporary, "wx", 0o600)</code><br><code>45 fs.writeFileSync(file, (JSON.stringify({schemaVersion: 1, fingerprint, identity: candidate}) + "\n"))</code><br><code>45 JSON.stringify({schemaVersion: 1, fingerprint, identity: candidate})</code><br><code>46 fs.fsyncSync(file)</code><br><code>47 fs.closeSync(file)</code><br><code>48 fs.renameSync(temporary, filename)</code><br><code>50 fs.unlinkSync(temporary)</code><br><code>51 audit("FAILED", candidate, previousIdentity, "PAIRING_STORAGE_FAILED")</code><br><code>52 failure("PAIRING_STORAGE_FAILED", "The approved extension identity could not be stored.")</code><br><code>56 audit("COMPLETED", candidate, previousIdentity)</code> | <code>37 {identity: currentIdentity, idempotent: true}</code><br><code>57 {identity: currentIdentity, idempotent: false, auditConfirmed}</code><br><code>throw 36 failure("PAIRING_CHANGED", "The expected extension identity changed; inspect again.")</code><br><code>throw 52 failure("PAIRING_STORAGE_FAILED", "The approved extension identity could not be stored.")</code> | <code>38 previousIdentity = currentIdentity</code><br><code>40 temporary = (((filename + ".") + randomUUID()) + ".tmp")</code><br><code>54 currentIdentity = candidate</code><br><code>55 auditConfirmed = true</code><br><code>56 auditConfirmed = false</code> | <code>36 if (expectedCurrentIdentity !== currentIdentity) → Throw</code><br><code>37 if (candidate === currentIdentity) → Return</code><br><code>49 Catch error</code><br><code>50 Catch </code><br><code>51 Catch </code><br><code>56 Catch </code> |
