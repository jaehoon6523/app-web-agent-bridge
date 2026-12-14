export function crossReviewAction({ existingRun = null, requestState = "NOT_SENT", preflightPassed = false, apiReady = false }) {
  if (existingRun) return "READ_EXISTING";
  if (requestState !== "NOT_SENT") return "LOOKUP_ONLY";
  if (!apiReady) return "BLOCK_API_NOT_READY";
  return preflightPassed ? "SUBMIT_ONCE" : "BLOCK_PREFLIGHT";
}
