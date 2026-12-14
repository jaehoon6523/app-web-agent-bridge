import assert from "node:assert/strict";
import test from "node:test";
import { responseCaptureStatus } from "../../public/response-capture-status.js";

test("response provenance displays source and fingerprint states without collapsing mismatches", () => {
  assert.deepEqual(responseCaptureStatus({ source:"PROVIDER_COPY_BUTTON", observed:{ utf8Bytes:1 }, fingerprintMatched:true }),
    { source:"PROVIDER_COPY_BUTTON", fingerprintStatus:"MATCHED" });
  assert.deepEqual(responseCaptureStatus({ source:"PROVIDER_COPY_BUTTON", observed:{ utf8Bytes:1 }, fingerprintMatched:false }),
    { source:"PROVIDER_COPY_BUTTON", fingerprintStatus:"MISMATCHED" });
  assert.deepEqual(responseCaptureStatus({ source:"PROVIDER_COPY_BUTTON", fingerprintStatus:"UNAVAILABLE" }),
    { source:"PROVIDER_COPY_BUTTON", fingerprintStatus:"UNAVAILABLE" });
  assert.deepEqual(responseCaptureStatus({ source:"DOM_TEXT_ONLY", observed:{ utf8Bytes:1 }, fingerprintMatched:false }),
    { source:"DOM_TEXT_ONLY", fingerprintStatus:"UNAVAILABLE" });
  assert.deepEqual(responseCaptureStatus({ source:"UNKNOWN" }),
    { source:"UNKNOWN", fingerprintStatus:"UNAVAILABLE" });
});
