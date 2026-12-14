import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export function assertReviewerRelay(text, judge, critic) {
  const digest = bytes => createHash("sha256").update(bytes).digest("hex");
  let cursor = 0;
  for (const [role,raw] of [["Judge",judge],["Critic",critic]]) {
    const start = "--- " + role + " 의견 시작 ---\n";
    const end = "\n--- " + role + " 의견 끝 ---";
    const offset = text.indexOf(start,cursor);
    assert.ok(offset >= cursor, role+" missing or out of order");
    if (cursor) assert.equal(text.slice(cursor,offset).trim(),"");
    else assert.doesNotMatch(text.slice(0,offset),/--- (Judge|Critic) 의견 시작 ---/u);
    const from = offset + start.length;
    const bytes = Buffer.from(text.slice(from,from+raw.length));
    assert.deepEqual(bytes,Buffer.from(raw));
    assert.equal(digest(bytes),digest(Buffer.from(raw)));
    assert.ok(text.startsWith(end,from+raw.length));
    cursor = from+raw.length+end.length;
  }
  const instruction = text.slice(cursor);
  assert.doesNotMatch(instruction,/--- (Judge|Critic) 의견 시작 ---/u);
  assert.match(instruction,/작업\s*공간.*확인/u);
  assert.match(instruction,/수정.*적용/u);
  assert.match(instruction,/충돌.*근거.*(비교|대조)/u);
  assert.match(instruction,/불필요.*이유/u);
}
