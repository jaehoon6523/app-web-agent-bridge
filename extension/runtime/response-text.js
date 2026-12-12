(function exposeResponseText(root) {
  async function receivedDiff(text) {
    const value = String(text ?? "");
    const startMarker = "--- Git Diff 시작 ---\n";
    const endMarker = "--- Git Diff 끝 ---";
    const start = value.indexOf(startMarker);
    const end = value.indexOf(endMarker, start + startMarker.length);
    if (start < 0 || end < start || value.indexOf(startMarker, start + startMarker.length) >= 0
      || value.indexOf(endMarker, end + endMarker.length) >= 0) return null;
    const bytes = new TextEncoder().encode(value.slice(start + startMarker.length, end));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return { utf8Bytes: bytes.length, sha256: [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("") };
  }

  function isBarePreparationProposal(text) {
    if (!text.startsWith("{")) return false;
    try { return JSON.parse(text).type === "REQUIREMENTS_PROPOSAL"; }
    catch { return false; }
  }

  function elementText(element, selectors, selectorTelemetry) {
    let best = "";
    let bestSelector = null;
    for (const selector of selectors) {
      const matches = element.matches?.(selector) ? [element] : element.querySelectorAll?.(selector) ?? [];
      for (const preferred of matches) {
        if (!(preferred instanceof HTMLElement)) continue;
        const candidate = (preferred.innerText || preferred.textContent || "").trim();
        if (candidate.length > best.length) {
          best = candidate;
          bestSelector = selector;
        }
      }
    }
    const containerText = (element.innerText || element.textContent || "").trim();
    if (containerText.length > best.length && (containerText.includes("CONTROLLER_PACKET_BEGIN")
      || /^답변시작\r?$/mu.test(containerText) || isBarePreparationProposal(containerText))) {
      selectorTelemetry.set("messageContent", "messageContainer:packet");
      return containerText;
    }
    if (bestSelector) selectorTelemetry.set("messageContent", bestSelector);
    return best || containerText;
  }

  root.ChatGptBridgeResponseText = Object.freeze({ elementText, receivedDiff });
})(globalThis);
