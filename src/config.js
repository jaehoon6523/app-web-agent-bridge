import { DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, MIN_CONFIGURED_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS } from "./domain/dashboard-read-policy.js";
import path from "node:path";
import process from "node:process";
import dotenv from "dotenv";
import { isLoopbackHost } from "./security/local-auth.js";
import { requireStrongSharedSecret } from "./security/shared-secret.js";

dotenv.config({ quiet: true });

function integer(env, name, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!/^[+-]?\d+$/u.test(raw.trim()) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}. Received: ${raw}`);
  }
  return value;
}

function boolean(env, name, fallback) {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  if (["1", "true", "yes", "on"].includes(raw.toLowerCase())) return true;
  if (["0", "false", "no", "off"].includes(raw.toLowerCase())) return false;
  throw new Error(`${name} must be true or false. Received: ${raw}`);
}

function requiredString(env, name) {
  const value = env[name];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} is required outside demo mode.`);
  }
  return value.trim();
}

function jsonStringArray(env, name, fallback = []) {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return Object.freeze([...fallback]);
  let value;
  try { value = JSON.parse(raw); }
  catch { throw new Error(`${name} must be a JSON string array.`); }
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${name} must be a JSON string array.`);
  }
  return Object.freeze([...value]);
}

function executableReference(cwd, value) {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return /[\\/]/u.test(trimmed) || path.isAbsolute(trimmed)
    ? path.resolve(cwd, trimmed)
    : trimmed;
}

function workerProvider(env) {
  const value = (env.CODE_WORKER_PROVIDER || "codex").trim().toLowerCase();
  if (!["codex", "deepseek", "claude", "qwen", "gemini"].includes(value)) {
    throw new Error("CODE_WORKER_PROVIDER must be codex, deepseek, claude, qwen, or gemini.");
  }
  return value;
}

function optionalStrongToken(env, name) {
  const value = env[name];
  if (value === undefined || value.trim() === "") return null;
  const token = requireStrongSharedSecret(value.trim(), name);
  if (!/^[A-Za-z0-9_-]+$/u.test(token)) {
    throw new Error(`${name} must use base64url-safe characters only.`);
  }
  return token;
}

export function loadConfig({
  env = process.env,
  cwd = process.cwd(),
} = {}) {
  const outcomeMode = env.BRIDGE_OUTCOME_MODE ?? "OFF";
  if (!["OFF","DEBUG","RELEASE"].includes(outcomeMode)) throw new Error("Invalid BRIDGE_OUTCOME_MODE");
  const host = (env.HOST || "127.0.0.1").trim().toLowerCase().replace(/^\[|\]$/gu, "");
  if (!isLoopbackHost(host)) {
    throw new Error("HOST must be a loopback address; remote binding is not supported.");
  }
  const port = integer(env, "PORT", 8787, { min: 1, max: 65535 });
  const workspace = path.resolve(cwd, env.WORKSPACE || ".");
  const dataDirectory = path.resolve(workspace, env.CONTROLLER_DATA_DIR || ".agent-controller");
  const demoMode = boolean(env, "DEMO_MODE", false);
  const configuredSharedSecret = env.WEB_EXTENSION_SHARED_SECRET?.trim() || null;
  const configuredExtensionIdentity = env.WEB_EXTENSION_EXPECTED_IDENTITY?.trim() || null;
  if (
    !demoMode
    && Boolean(configuredSharedSecret) !== Boolean(configuredExtensionIdentity)
  ) {
    throw new Error(
      "WEB_EXTENSION_SHARED_SECRET and WEB_EXTENSION_EXPECTED_IDENTITY must be configured together.",
    );
  }
  const extensionEnabled = !demoMode
    && configuredSharedSecret !== null
    && configuredExtensionIdentity !== null;
  const sharedSecret = extensionEnabled
    ? requireStrongSharedSecret(configuredSharedSecret, "WEB_EXTENSION_SHARED_SECRET")
    : (demoMode ? configuredSharedSecret : null);

  return Object.freeze({
    outcomeMode,
    host,
    port,
    baseUrl: `http://${host.includes(":") ? `[${host}]` : host}:${port}`,
    workspace,
    auditProjectFile: env.AUDIT_PROJECT_FILE?.trim() ? path.resolve(cwd, env.AUDIT_PROJECT_FILE.trim()) : null,
    persistence: Object.freeze({
      databasePath: path.join(dataDirectory, "controller.sqlite"),
      artifactDirectory: path.join(dataDirectory, "artifacts"),
    }),
    codex: Object.freeze({
      executablePath: typeof env.CODEX_EXECUTABLE === "string" && env.CODEX_EXECUTABLE.trim() !== ""
        ? path.resolve(cwd, env.CODEX_EXECUTABLE.trim())
        : null,
      authPathKeys: env.CODEX_HOME?.trim() ? Object.freeze(["CODEX_HOME"]) : Object.freeze([]),
      approvalPolicy: "untrusted",
      discussionModel: env.CODEX_DISCUSSION_MODEL?.trim() || null,
    }),
    codeWorker: Object.freeze({
      provider: workerProvider(env),
      model: env.CODE_WORKER_MODEL?.trim() || null,
      executablePath: executableReference(cwd, env.CODE_WORKER_EXECUTABLE),
      args: jsonStringArray(env, "CODE_WORKER_ARGS"),
    }),
    dashboard: Object.freeze({
      token: optionalStrongToken(env, "DASHBOARD_TOKEN"),
      runtimeReadTimeoutMs: integer(env, "DASHBOARD_RUNTIME_READ_TIMEOUT_MS", DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS,
        { min:MIN_CONFIGURED_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, max:MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS }),
    }),
    demoMode,
    webExtension: Object.freeze({
      enabled: extensionEnabled,
      sharedSecret,
      expectedExtensionIdentity: demoMode
        ? configuredExtensionIdentity
        : (extensionEnabled ? configuredExtensionIdentity : null),
    }),
    relay: Object.freeze({
      webResponseTimeoutMs: integer(env, "WEB_RESPONSE_TIMEOUT_MS", 300_000, { min: 10_000 }),
    }),
  });
}
