export function aggregate(self, failureKind, children, code) {
  if (self === "FAIL") return { state: "FAIL", failureKind, failure: code };
  if (self === "PENDING" || children.some(c => c.state === "PENDING")) return { state: "PENDING" };
  const failed = children.filter(c => c.state === "FAIL" && c.critical !== false);
  const cause = failed.find(c => c.failureKind === "DEFECT") ?? failed[0];
  if (cause) return { state: "FAIL", failureKind: cause.failureKind, failure: cause.failure, causeStepId: cause.stepId };
  return { state: children.some(c => c.state !== "SUCCESS") ? "PARTIAL" : "SUCCESS" };
}
