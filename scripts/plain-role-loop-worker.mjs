import { createHash } from "node:crypto";

// The standalone plain CLI must use the same unstructured response contract as the dashboard.
export async function submitPlainCliWorkerTurn(worker, text) {
  const handle = await worker.submitTurn({ text });
  const result = await handle.completion;
  const answer = result.text;
  if (typeof answer !== "string" || !answer.trim()) throw new Error("Worker returned no answer.");
  return { result, answer };
}

// Use the exact captured artifact, never a re-encoded approximation of the Diff.
export function plainCliReviewResult(answer, capture, artifactStore, initial) {
  const diffSha256 = capture.artifact.sha256;
  const diffBytes = artifactStore.read(diffSha256);
  if (!Buffer.isBuffer(diffBytes) || `sha256:${createHash("sha256").update(diffBytes).digest("hex")}` !== diffSha256) {
    throw new Error("The Worker Diff artifact failed verification.");
  }
  const diff = diffBytes.toString("utf8");
  if (initial && (!diffBytes.length || !Buffer.from(diff, "utf8").equals(diffBytes))) {
    throw new Error("The Worker must produce a nonempty UTF-8 Git Diff.");
  }
  return { received:answer, diff, diffBytes, diffSha256 };
}
