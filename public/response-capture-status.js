const sources = new Set(["PROVIDER_COPY_BUTTON", "DOM_TEXT_ONLY", "UNKNOWN"]);
const fingerprints = new Set(["MATCHED", "MISMATCHED", "UNAVAILABLE"]);

export function responseCaptureStatus(capture) {
  const source = sources.has(capture?.source) ? capture.source : "UNKNOWN";
  const fingerprintStatus = fingerprints.has(capture?.fingerprintStatus) ? capture.fingerprintStatus
    : !capture?.observed || source !== "PROVIDER_COPY_BUTTON" ? "UNAVAILABLE"
      : capture.fingerprintMatched === true ? "MATCHED" : "MISMATCHED";
  return { source, fingerprintStatus };
}
