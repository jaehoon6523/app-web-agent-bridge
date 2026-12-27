import { fork, execFileSync } from "node:child_process";
import { readFileSync, watch } from "node:fs";
import { fileURLToPath } from "node:url";

const marker = new URL("./managed-release.json", import.meta.url);
const root = fileURLToPath(new URL("../", import.meta.url));
const entry = fileURLToPath(new URL("../src/server.js", import.meta.url));
const report = (status, fields = {}) => console.log("[bridge.update]", JSON.stringify({status, ...fields}));
const key = release => release.version + "/" + release.buildId;
const readRelease = () => JSON.parse(readFileSync(marker, "utf8"));

// Recompute from disk, including the actual scripts, before requesting or verifying a reload.
function validate(release) {
  execFileSync(process.execPath, ["scripts/sync-provider-catalog.mjs","--check-published"],
    {cwd:root, stdio:"pipe", windowsHide:true, timeout:15000});
  if (key(readRelease()) !== key(release)) throw new Error("Publication changed during verification.");
  return release;
}

let child, active, requested, replacement, timer, stopping = false, lastWait, awaiting = false;
const attempted = new Set();
function schedule(delay = 5000) {
  clearTimeout(timer);
  if (!stopping) timer = setTimeout(check, delay);
}

function check() {
  if (stopping || !child?.connected || requested || replacement || awaiting) return;
  awaiting = true;
  child.send({type:"bridge.release"});
}

function inspectPeer(peer) {
  awaiting = false;
  if (stopping || requested || replacement || peer.serverProcessId !== child.pid) return;
  if (!peer.runtimeReady || !peer.extensionBootId || !peer.extensionBuildId || !peer.extensionVersion) return schedule();
  try {
    const published = readRelease();
    if (active.verifiedBoot === peer.extensionBootId && key(active) === key(published)
      && peer.serverVersion === active.version && peer.extensionVersion === active.version
      && peer.extensionBuildId === active.buildId) return schedule(30000);
    const release = validate(published);
    const { version, buildId } = release;
    if (version.localeCompare(active.version,"en",{numeric:true}) < 0
      || version.localeCompare(peer.extensionVersion,"en",{numeric:true}) < 0) {
      return report("DEFERRED",{version,reason:"DOWNGRADE_BLOCKED"});
    }
    if (key(active) === key(release) && peer.serverVersion === version
      && (!attempted.has(key(release)) || active.expectedBootId || active.verifiedBoot)
      && peer.extensionVersion === version && peer.extensionBuildId === buildId) {
      if (active.expectedBootId && peer.extensionBootId !== active.expectedBootId) {
        return report("FAILED",{version,buildId,reason:"BOOT_MISMATCH"});
      }
      active.expectedBootId = null;
      active.verifiedBoot = peer.extensionBootId;
      schedule(30000);
      report("VERIFIED",{version,buildId,pid:child.pid,extensionBootId:peer.extensionBootId});
      return;
    }
    if (attempted.has(key(release))) return report("FAILED",{version,buildId,reason:"RELOAD_ALREADY_ATTEMPTED"});
    active.verifiedBoot = null;
    requested = {...release,previousBootId:peer.extensionBootId};
    attempted.add(key(release));
    child.send({type:"bridge.update",version,buildId,...(process.env.BRIDGE_PRESERVE_PENDING_DELIVERIES === "1"
      ? {expectedParkedBuildId:buildId} : {})});
  } catch (error) {
    if (lastWait !== "UNPUBLISHED") report("DEFERRED",{reason:"UNPUBLISHED",detail:error.message});
    lastWait = "UNPUBLISHED";
    schedule();
  }
}

function launch(release, expectedBootId = null) {
  const {version,buildId} = release;
  active = {version,buildId,expectedBootId};
  requested = replacement = lastWait = null;
  awaiting = false;
  const proc = fork(entry, [], {
    cwd:root,
    execArgv:["--experimental-sqlite"],
    env:{...process.env, BRIDGE_MANAGED_RELEASE:version},
    stdio:["ignore", "inherit", "inherit", "ipc"],
  });
  child = proc;
  report("SERVER_STARTING", {version, pid:proc.pid});
  proc.on("message", message => {
    if (child !== proc || stopping) return;
    if (message.type === "bridge.release.status" && awaiting) return inspectPeer(message);
    if (message.type !== "bridge.update.result" || !requested || key(message) !== key(requested)) return;
    const target = requested;
    requested = null;
    if (message.status === "RELOADED" && message.bootId && message.bootId !== target.previousBootId
      && (process.env.BRIDGE_PRESERVE_PENDING_DELIVERIES !== "1" || message.parkedDeliveriesVerified === true)) {
      replacement = target;
      replacement.bootId = message.bootId;
      report("EXTENSION_RECONNECTED",{version:target.version,buildId:target.buildId,extensionBootId:message.bootId});
    } else if (message.status === "BUSY") {
      attempted.delete(key(target));
      if (lastWait !== message.reason) report("DEFERRED",{version:target.version,reason:message.reason});
      lastWait = message.reason;
      schedule();
    } else {
      report("FAILED",{version:target.version,buildId:target.buildId,reason:message.reason ?? "RECONNECT_UNVERIFIED"});
      schedule();
    }
  });
  proc.once("error", error => report("PROCESS_ERROR", {reason:error.message}));
  proc.once("exit", (code, signal) => {
    clearTimeout(timer);
    if (!stopping && code === 0 && replacement) {
      launch(replacement, replacement.bootId);
      return;
    }
    watcher.close();
    if (!stopping) report("SERVER_STOPPED", {code, signal});
    process.exitCode = code ?? 1;
  });
  schedule();
}

const initial = validate(readRelease());
const watcher = watch(new URL("./",import.meta.url), (_, filename) => {
  if (filename == null || filename === "managed-release.json") schedule();
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    stopping = true;
    clearTimeout(timer);
    watcher.close();
    if (child?.connected) child.send({type:"bridge.shutdown"});
  });
}
launch(initial);
