import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bridgeRoot = path.join(repoRoot, ".agent-controller", "code-review-live-3cbb342");
const verificationDir = path.join(bridgeRoot, "data-review", "verification");
const sourceRoot = path.join(repoRoot, ".agent-controller", "plain-worker-8ed695aa-0246-4e5d-aa9e-746b5185fd26", "worktree");
const runId = "plain_7a78e5ed-c83c-49a7-ba98-8fdf33f94f84";
const baseCommit = "56de271d8ed9bf3b492dffdf4e3cf180f3e88b16";
const validationPath = path.join(verificationDir, "BATCH_07_ISOLATED_API_VALIDATION_20261206.json");
const snapshotPath = path.join(bridgeRoot, "data-review", "server-startup-snapshot.json");
const candidateRoot = path.join(bridgeRoot, "data-review", "deployments", "batch07-cross-review-plain_7a78e5ed-20261206");
const manifestPath = path.join(verificationDir, "BATCH_07_DEPLOYMENT_MANIFEST_20261206.json");

function sha256(bytes) { return createHash("sha256").update(bytes).digest("hex"); }
async function walk(directory, relative = "") {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes:true })) {
    if (entry.name === ".git" || entry.name === ".agent-controller" || entry.name === "node_modules") continue;
    const rel = path.posix.join(relative, entry.name);
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full, rel));
    else if (entry.isFile()) files.push(rel);
  }
  return files;
}

const evidence = JSON.parse(await readFile(validationPath, "utf8"));
assert.equal(evidence.status, "ISOLATED_FUNCTIONAL_VERIFICATION_COMPLETE");
assert.equal(evidence.runId, runId);
assert.equal(evidence.checks?.httpRead?.runStatus, "COMPLETED");
assert.equal(evidence.checks?.httpRead?.evidenceStatus, "VERIFIED");
assert.equal(evidence.checks?.directCrossReviewSourceAccepted, true);
assert.equal(evidence.checks?.crossReviewPost?.submissions, 1);
assert.equal(evidence.externalReviewerCalls, 0);
let startupSnapshot = null;
try { startupSnapshot = JSON.parse(await readFile(snapshotPath, "utf8")); }
catch (error) { if (error.code !== "ENOENT") throw error; }
const baselineStatus = startupSnapshot ? "SNAPSHOT_PRESENT_REQUIRES_BINDING_VALIDATION" : "BASELINE_UNVERIFIED";

const { stdout:headText } = await execFileAsync("git", ["-C", sourceRoot, "rev-parse", "HEAD"]);
assert.equal(headText.trim(), baseCommit, "verified isolated source HEAD changed");
const { stdout:modifiedText } = await execFileAsync("git", ["-C", sourceRoot, "diff", "--name-only", "HEAD"]);
const { stdout:untrackedText } = await execFileAsync("git", ["-C", sourceRoot, "ls-files", "--others", "--exclude-standard"]);
const changedPaths = [...new Set([...modifiedText.split(/\r?\n/u), ...untrackedText.split(/\r?\n/u)]
  .map(x => x.trim()).filter(Boolean))].sort();
assert.ok(changedPaths.length, "deployment source unexpectedly has no changes from baseline");

try { await access(candidateRoot); throw new Error("Deployment directory already exists; refusing to overwrite it."); }
catch (error) { if (error.code !== "ENOENT") throw error; }
await mkdir(path.dirname(candidateRoot), { recursive:true });
await cp(sourceRoot, candidateRoot, { recursive:true, errorOnExist:true, filter:source => {
  const relative = path.relative(sourceRoot, source).split(path.sep);
  return !relative.some(segment => [".git", ".agent-controller", "node_modules"].includes(segment));
} });

const startScript = String.raw`$ErrorActionPreference = "Stop"
$deploymentRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$bridgeRoot = [IO.Path]::GetFullPath((Join-Path $deploymentRoot "..\..\.."))
$repoRoot = [IO.Path]::GetFullPath((Join-Path $bridgeRoot "..\.."))
$configPath = Join-Path $bridgeRoot "local-bridge-config.json"
$credentials = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
$env:HOST = "127.0.0.1"
$env:PORT = "56527"
$env:WORKSPACE = Join-Path $repoRoot ".agent-controller\code-review-target-3cbb342"
$env:CONTROLLER_DATA_DIR = Join-Path $bridgeRoot "data-review"
$env:DEMO_MODE = "false"
$env:BRIDGE_ISOLATED_PLAIN_WORKER = "1"
$env:BRIDGE_PRESERVE_PENDING_DELIVERIES = "1"
$env:WEB_EXTENSION_SHARED_SECRET = $credentials.extensionSecret
$env:WEB_EXTENSION_EXPECTED_IDENTITY = $credentials.initialExpectedIdentity
Push-Location $deploymentRoot
try { & node (Join-Path $deploymentRoot "src\server.js"); exit $LASTEXITCODE }
finally { Pop-Location }
`;
const rollbackDoc = `# Batch 07 deployment rollback preparation

Deployment root: \`${candidateRoot}\`

The package does not copy or rewrite Bridge data. If a future approved cutover fails before any cross-review POST, stop the candidate with Ctrl+C and allow its graceful shutdown. Then relaunch the existing wrapper from the repository root:

\`\`\`powershell
node .agent-controller/code-review-live-3cbb342/server.mjs
\`\`\`

Keep the original \`data-review\` directory and all browser drafts/pending deliveries in place. Compare the saved pre/post preservation snapshots before any cross-review action. If a snapshot differs or is incomplete, stop and do not submit. This rollback returns to the wrapper's current on-disk source path; because the original process's startup module hashes are unavailable, it cannot prove byte-for-byte restoration of the prior process image.
`;
const readme = `# Batch 07 isolated deployment package

Base commit: \`${baseCommit}\` (the source worktree also contains uncommitted changes listed in the external manifest).

This package was copied from the exact isolated source named in \`${path.relative(repoRoot, validationPath).replace(/\\/gu, "/")}\`. The previously recorded functional verification is reused; no Worker, Critic, Judge, or endpoint checks are rerun by this builder. Target Run: \`${runId}\`.

## Start command

\`\`\`powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\\start-batch07.ps1"
\`\`\`

The launcher reads credentials from the existing external \`local-bridge-config.json\`; no secret is copied into this package. It binds 56527 and uses the existing workspace and data directory. Do not run until the separate cutover approval is given.

## Scope and status

This is a full snapshot of the dirty isolated source tree, not a recovery-patch-only deployment. Baseline: \`${baselineStatus}\`. Candidate deployment is sealed pending review/approval; no 56527 process was changed.
`;
await Promise.all([
  writeFile(path.join(candidateRoot, "start-batch07.ps1"), startScript),
  writeFile(path.join(candidateRoot, "DEPLOYMENT.md"), readme),
  writeFile(path.join(candidateRoot, "ROLLBACK.md"), rollbackDoc),
  writeFile(path.join(candidateRoot, "changed-files.txt"), changedPaths.join("\n") + "\n"),
]);

const packageFiles = (await walk(candidateRoot)).sort();
const fileHashes = {};
let totalBytes = 0;
for (const relative of packageFiles) {
  const bytes = await readFile(path.join(candidateRoot, relative));
  fileHashes[relative] = sha256(bytes);
  totalBytes += bytes.length;
}
const relevantFiles = ["src/server.js", "src/plain-run-history.js", "src/orchestration/plain-worker-loop.js", "public/app.js"];
const existingCrossReviewRunId = "plain_4e51e632-9115-2661-3b50-9d467be11d82";
const manifest = {
  status:"SEALED_PENDING_CUTOVER_APPROVAL",
  baselineStatus,
  targetRunId:runId,
  sourceRoot,
  baseCommit,
  sourceChangedPathCount:changedPaths.length,
  changedPaths,
  relevantCrossReviewFiles:relevantFiles.map(file => ({ path:file, sha256:fileHashes[file] ?? null })),
  includedFileCount:packageFiles.length,
  includedBytes:totalBytes,
  includedFiles:fileHashes,
  excludedPaths:[".git", ".agent-controller", "node_modules"],
  routeVerificationReusedFrom:evidence.evidencePath,
  routeVerification:{ tabPreflight:true, runRead:true, crossReviewPost:true,
    runGet:"COMPLETED / VERIFIED", sourceReader:"accepted", postDuplicate:"single test send" },
  startCommand:"powershell -NoProfile -ExecutionPolicy Bypass -File .\\start-batch07.ps1",
  externalReviewerCalls:0,
  isolatedTestCrossReviewRunId:existingCrossReviewRunId,
  live56527Applied:false,
  cutoverApprovalRequired:true,
  cutoverBlockedBy:[baselineStatus === "BASELINE_UNVERIFIED" ? "56527 startup source fingerprint unavailable" : "snapshot requires runtime binding validation",
    "full dirty isolated source snapshot exceeds recovery-only patch scope"],
  protectedStateProcedure:{
    beforeAndAfterRequired:["Batch 01", "existing drafts", "pending sends"],
    mustMatchBeforeCrossReview:true,
    sourceDataDirectoryUnchanged:true,
    rollbackDocument:"ROLLBACK.md",
  },
};
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ status:manifest.status, baselineStatus, candidateRoot,
  baseCommit, changedPathCount:changedPaths.length, relevantFiles:manifest.relevantCrossReviewFiles,
  includedFileCount:packageFiles.length, includedBytes:totalBytes, startCommand:manifest.startCommand,
  manifestPath, noCutover:true })}\n`);
