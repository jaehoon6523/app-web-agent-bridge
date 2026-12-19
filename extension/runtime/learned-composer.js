(function registerLearnedComposer(root) {
  const key = providerId => `bridge.learnedComposer.${providerId}`;
  const selectors = /^[a-z]+\[data-testid="[a-zA-Z0-9_-]+"\]$/u;
  const digest = async value => Array.from(new Uint8Array(await root.crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(value))), byte => byte.toString(16).padStart(2, "0")).join("");

  function discover(document, isVisible) {
    const matches = [...document.querySelectorAll("main textarea[data-testid], main [contenteditable='true'][data-testid]")]
      .filter(element => isVisible(element) && !element.closest("dialog, [role='dialog'], [aria-hidden='true']")
        && !element.matches(":disabled, [readonly], [aria-disabled='true']"));
    if (matches.length !== 1) return null;
    const element = matches[0];
    const selector = `${element.localName}[data-testid="${element.getAttribute("data-testid")}"]`;
    return selectors.test(selector) && document.querySelectorAll(selector).length === 1 ? selector : null;
  }

  function create(providerId, storage, { failureLimit = 3, locks = root.navigator?.locks } = {}) {
    const storageKey = key(providerId);
    const read = async () => (await storage.get(storageKey))[storageKey] ?? { versions:[], history:[] };
    const write = value => storage.set({ [storageKey]:value });
    function mutate(operation) {
      if (!locks?.request) throw new Error("COMPOSER_STORAGE_LOCK_UNAVAILABLE");
      return locks.request(storageKey, operation);
    }
    async function stage(selector, sourceHash, verify) {
      if (!selectors.test(selector) || !/^[a-f0-9]{64}$/u.test(sourceHash)) throw new Error("INVALID_COMPOSER_CANDIDATE");
      const version = await digest(JSON.stringify([providerId, selector, sourceHash]));
      const receipt = await verify({ providerId, version, selector, sourceHash });
      if (receipt?.version !== version || receipt.fixturePassed !== true || receipt.livePairVerified !== true
        || typeof receipt.evidenceRef !== "string" || !receipt.evidenceRef.trim()) throw new Error("COMPOSER_VERIFICATION_REQUIRED");
      await mutate(async () => {
        const state = await read();
        if (!state.versions.some(rule => rule.version === version)) {
          state.versions.push({ providerId, version, rules:{ composer:[selector] }, sourceHash,
            verifiedAt:new Date().toISOString(), evidenceRef:receipt.evidenceRef, status:"AWAITING_APPROVAL", failures:0 });
          await write(state);
        }
      });
      return version;
    }
    async function approve(version) {
      return mutate(async () => {
        const state = await read();
        const candidate = state.versions.find(rule => rule.version === version && rule.status === "AWAITING_APPROVAL");
        if (!candidate) throw new Error("COMPOSER_APPROVAL_UNAVAILABLE");
        for (const rule of state.versions) if (rule.status === "ACTIVE") rule.status = "SUPERSEDED";
        candidate.status = "ACTIVE";
        await write(state);
      });
    }
    async function active() {
      const rule = (await read()).versions.find(item => item.status === "ACTIVE");
      return rule?.providerId === providerId && selectors.test(rule.rules?.composer?.[0]) ? rule : null;
    }
    async function recordAttempt(version, attemptId, matched) {
      return mutate(async () => {
        const state = await read();
        const rule = state.versions.find(item => item.version === version && item.status === "ACTIVE");
        if (!rule || typeof attemptId !== "string" || !attemptId) return;
        const observed = rule.observedAttemptIds ?? (rule.lastAttemptId ? [rule.lastAttemptId] : []);
        if (observed.includes(attemptId)) return;
        rule.observedAttemptIds = [...observed, attemptId];
        delete rule.lastAttemptId;
        rule.failures = matched ? 0 : rule.failures + 1;
        if (rule.failures >= failureLimit) {
          rule.status = "ROLLED_BACK";
          const previous = state.versions.findLast(item => item.status === "SUPERSEDED");
          if (previous) { previous.status = "ACTIVE"; previous.failures = 0; }
          state.history.push({ at:new Date().toISOString(), version, restored:previous?.version ?? null,
            reason:"COMPOSER_MISSING_OR_AMBIGUOUS" });
        }
        await write(state);
      });
    }
    return { stage, approve, active, recordAttempt };
  }
  function installAttemptWriter(chromeApi) {
    let pending = Promise.resolve();
    const locks = { request(_name, operation) {
      const result = pending.then(operation);
      pending = result.catch(() => {});
      return result;
    } };
    const manager = create("CLAUDE_WEB", chromeApi.storage.local, { locks });
    chromeApi.runtime.onMessage.addListener((message, sender, respond) => {
      if (message?.type !== "bridge.claude.composer-attempt") return;
      let origin;
      try { origin = new URL(sender.url).origin; } catch { /* Unknown sender. */ }
      if (sender.id !== chromeApi.runtime.id || sender.frameId !== 0 || !Number.isInteger(sender.tab?.id)
        || origin !== "https://claude.ai" || !/^[a-f0-9]{64}$/u.test(message.version ?? "")
        || typeof message.attemptId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(message.attemptId)
        || typeof message.matched !== "boolean") {
        respond({ok:false, code:"COMPOSER_ATTEMPT_INVALID"}); return;
      }
      void manager.recordAttempt(message.version, message.attemptId, message.matched).then(
        () => respond({ok:true}), () => respond({ok:false, code:"COMPOSER_STORAGE_WRITE_FAILED"}));
      return true;
    });
  }
  root.BridgeLearnedComposer = Object.freeze({ create, discover, installAttemptWriter });
})(globalThis);
