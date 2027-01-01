(function watchComposerEdits(root) {
  if (root.BridgeComposerEditGuard || document.readyState !== "loading" || document.body) return;
  let edited = false;
  let editor;
  let observedAt = null;
  let changedAt = null;
  let reason = null;
  let ignoredBefore = 0, ignoredAfter = 0;
  const selector = "textarea, [contenteditable='true'], [role='textbox']";
  const change = cause => {
    reason ??= cause;
    changedAt ??= Date.now();
  };
  function removedDraft(node, parent) {
    // During startup the provider may not have resolved its first editor yet.
    const scope = "#prompt-textarea, [data-testid='composer'], #composer, #composer-container";
    const inComposer = parent?.closest?.(scope);
    const candidates = [node, ...node.querySelectorAll?.(selector) ?? []];
    return candidates.some(item => (item.id === "prompt-textarea"
      || (item.matches?.(selector) && (inComposer || item.closest?.(scope))))
      && (item.value || item.textContent || item.querySelector?.("img, video, input[type='file']")));
  }
  const observe = records => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (editor && node === editor) change("EDITOR_REMOVED");
        else if (editor && node.contains?.(editor)) change("ANCESTOR_REMOVED");
        else if (!editor && node.nodeType !== 3 && removedDraft(node, record.target)) change("EARLY_DRAFT_REMOVED");
        else if (node.matches?.(selector) || node.querySelector?.(selector)) {
          if (editor) ignoredAfter++;
          else ignoredBefore++;
        }
      }
    }
  };
  const observer = new MutationObserver(observe);
  observer.observe(document, { childList:true, subtree:true });
  for (const event of ["keydown", "beforeinput", "input", "paste", "cut", "drop", "compositionstart", "change", "click"]) {
    document.addEventListener(event, value => {
      if (!value.isTrusted) return;
      if (event === "keydown" && /^(?:Arrow(?:Left|Right|Up|Down)|Home|End|PageUp|PageDown|Shift|Control|Alt|Meta)$/u.test(value.key)) return;
      // A click outside the editor isn't an edit. Keep file/attachment and form actions conservative.
      if (event === "click" && !value.target?.closest?.("form, [contenteditable], [role='textbox'], input, textarea, label")
        && (value.target?.tagName === "BUTTON" || value.target?.closest?.("button, [role='button']"))) return;
      edited = true;
    }, true);
  }
  root.BridgeComposerEditGuard = Object.freeze({
    check(element) {
      observe(observer.takeRecords());
      if (!editor) {
        editor = element;
        observedAt = Date.now();
      }
      if (editor !== element) change("EDITOR_SWITCHED");
      if (!element.isConnected) change("EDITOR_DETACHED");
      return edited ? "COMPOSER_USER_EDITED"
        : reason ? "COMPOSER_EDITOR_CHANGED" : null;
    },
    diagnostics() {
      return { observedAt, changedAt, reason, ignoredBefore, ignoredAfter };
    },
  });
})(globalThis);
