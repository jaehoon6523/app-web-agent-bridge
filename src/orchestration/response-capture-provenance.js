import { createHash } from "node:crypto";

export function responseCaptureProvenance(rawText, evidence = {}) {
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) evidence = {};
  const declaredSource = evidence.responseTextSource ?? evidence.source;
  const source = declaredSource === "PROVIDER_COPY_BUTTON" ? "PROVIDER_COPY_BUTTON"
    : declaredSource === "DOM_TEXT_ONLY" ? "DOM_TEXT_ONLY" : "UNKNOWN";
  const observed = typeof rawText === "string" ? { utf8Bytes:Buffer.byteLength(rawText),
    sha256:createHash("sha256").update(rawText).digest("hex") } : null;
  const observedBody = source === "DOM_TEXT_ONLY" && (evidence.responseTextAccess === "OBSERVED_BODY"
    || evidence.sourceAttribution === "OBSERVED_BODY");
  const fingerprint = evidence.responseFingerprint ?? evidence.providerFingerprint;
  const fingerprintStatus = !observed || !fingerprint ? "UNAVAILABLE"
    : fingerprint.utf8Bytes === observed.utf8Bytes && fingerprint.sha256 === observed.sha256 ? "MATCHED" : "MISMATCHED";
  const accessMethod = evidence.responseTextAccess ?? evidence.accessMethod;
  return { source, observed,
    ...(typeof accessMethod === "string" && accessMethod ? { accessMethod } : {}),
    providerFingerprint:source === "PROVIDER_COPY_BUTTON" && fingerprintStatus === "MATCHED" ? fingerprint : null,
    fingerprintStatus,
    fingerprintMatched:source === "PROVIDER_COPY_BUTTON" && fingerprintStatus === "MATCHED",
    sourceAttribution:source === "PROVIDER_COPY_BUTTON" ? "BUTTON_CLICKED_SINGLE_CAPTURED_WRITE"
      : source === "DOM_TEXT_ONLY" ? observedBody ? "OBSERVED_BODY" : "DOM_FALLBACK" : "UNKNOWN",
    unrelatedClipboardWriteExcluded:source === "PROVIDER_COPY_BUTTON" ? false : null,
    fallbackReason:source === "DOM_TEXT_ONLY" && !observedBody ? String(evidence.responseTextUnavailable ?? evidence.fallbackReason
      ?? "COPY_CAPTURE_UNAVAILABLE").slice(0,120) : null };
}
