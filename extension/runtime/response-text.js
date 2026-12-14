(function exposeResponseText(root) {
  function isBarePreparationProposal(text) {
    if (!text.startsWith("{")) return false;
    try { return JSON.parse(text).type === "REQUIREMENTS_PROPOSAL"; }
    catch { return false; }
  }

  function elementText(element, selectors, selectorTelemetry) {
    let matchedSelector = null;
    for (const selector of selectors) {
      if (element.matches?.(selector) || element.querySelector?.(selector)) { matchedSelector = selector; break; }
    }
    const containerText = element.textContent ?? "";
    // readMessages() has already bound this node to one provider-identified message body.
    // Preserve its exact text-node sequence; never trim or choose a longest nested fragment.
    selectorTelemetry.set("messageContent", matchedSelector ?? "messageContainer:textContent");
    if (containerText.includes("CONTROLLER_PACKET_BEGIN") || /^답변시작\r?$/mu.test(containerText)
      || isBarePreparationProposal(containerText)) selectorTelemetry.set("messageContent", "messageContainer:packet");
    return containerText;
  }

  async function receivedDiff(text) {
    const value = String(text ?? "");
    const starts = [...value.matchAll(/^--- Git Diff \uc2dc\uc791 ---\r?\n/gmu)];
    const ends = [...value.matchAll(/^--- Git Diff \ub05d ---\r?$/gmu)];
    if (starts.length !== 1 || ends.length !== 1) return null;
    const from = starts[0].index + starts[0][0].length, to = ends[0].index;
    const diff = to > from ? value.slice(from, to) : "";
    return diff ? utf8Fingerprint(diff) : null;
  }

  async function utf8Fingerprint(text) {
    const bytes = new TextEncoder().encode(text);
    const digest = new Uint8Array(await root.crypto.subtle.digest("SHA-256", bytes));
    return { utf8Bytes:bytes.length, sha256:[...digest].map(byte => byte.toString(16).padStart(2, "0")).join("") };
  }

  root.ChatGptBridgeResponseText = Object.freeze({ elementText, receivedDiff, utf8Fingerprint });
})(globalThis);
