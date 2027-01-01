import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { loadConfig } from '../../src/config.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig();
const sha = value => createHash('sha256').update(value).digest('hex');
const expected = JSON.parse(fs.readFileSync(path.join(dir, 'H03-F02-X4-0128-preflight.json'), 'utf8')).protected;
if (expected.length !== 4) throw new Error('Expected four protected owners');
const conversations = path.join(os.homedir(), '.app-web-agent-bridge', 'data', 'conversations');
const first = expected[0];
const sourceRun = JSON.parse(fs.readFileSync(path.join(conversations, 'plain-query-' + first.runId, 'run.json'), 'utf8'));
const conversationUrl = sourceRun.roles?.CRITIC?.binding?.conversationUrl;
if (!conversationUrl) throw new Error('Protected owner conversation binding is missing');
const query = new URLSearchParams({ runId: first.runId, sessionId: first.sessionId,
  currentDeliveryId: first.deliveryId, conversationUrl });
const response = await fetch(new URL('/api/delivery-review?' + query, config.baseUrl), {
  headers: { authorization: 'Bearer ' + config.dashboard.token }, signal: AbortSignal.timeout(30000),
});
const data = await response.json();
if (!response.ok) throw new Error('Protected owner Delivery Review HTTP ' + response.status);
const visible = data.extension.otherActiveDeliveries;
if (!Array.isArray(visible)) throw new Error('Full protected owner projection is unavailable');
const rows = expected.map(owner => {
  const matches = visible.filter(scope => scope.runId === owner.runId && scope.sessionId === owner.sessionId
    && scope.deliveryId === owner.deliveryId && scope.tabId === owner.tabId);
  const scope = matches.length === 1 ? matches[0] : null;
  return { runId: owner.runId, sessionId: owner.sessionId, deliveryId: owner.deliveryId, tabId: owner.tabId,
    matchCount: matches.length, documentIdSha256: scope?.documentId ? sha(scope.documentId) : null,
    expectedDocumentIdSha256: owner.documentDigest, frameId: scope?.frameId ?? null, expectedFrameId: owner.frame,
    matches: Boolean(scope && sha(scope.documentId ?? '') === owner.documentDigest && scope.frameId === owner.frame) };
});
const out = { at: new Date().toISOString(), serverStatus: data.server.status, extensionExact: data.extension.exact,
  extensionKeys: Object.keys(data.extension), extensionError: data.extension.error ?? null,
  projectedOwnerCount: visible.length, expectedOwnerCount: expected.length, matches: rows.filter(row => row.matches).length,
  rows };
fs.writeFileSync(path.join(dir, 'H04-F02-0132-protected-owner-compare.json'), JSON.stringify(out, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(out, null, 2));
