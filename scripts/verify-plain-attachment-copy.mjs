import path from "node:path";
import { lstat } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { recordPlainAttachmentCopy } from "../src/plain-run-history.js";

const [root, runId, role, turnId, downloadedFile, option, ...extra] = process.argv.slice(2);
if (extra.length || (option !== undefined && option !== "--wait")
  || !path.isAbsolute(root ?? "") || !path.isAbsolute(downloadedFile ?? "")) {
  console.error("Usage: node scripts/verify-plain-attachment-copy.mjs <absolute-run-root> <run-id> <JUDGE|CRITIC> <turn-id> <absolute-download-path> [--wait]");
  process.exitCode = 2;
} else {
  try {
    if (option === "--wait") {
      const exists = async () => Boolean(await lstat(downloadedFile).catch(error => {
        if (error.code === "ENOENT") return null;
        throw error;
      }));
      if (await exists()) throw new Error("A file already exists at the expected download path.");
      const deadline = Date.now() + 180_000;
      while (!(await exists())) {
        if (Date.now() >= deadline) throw new Error("Timed out waiting for the exact turn's download.");
        await delay(500);
      }
    }
    console.log(JSON.stringify(await recordPlainAttachmentCopy(root, { runId, turnId, role, downloadedFile }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
