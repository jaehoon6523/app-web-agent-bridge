(function watchComposerEdits(root) {
  if (root.BridgeComposerEditGuard || document.readyState !== "loading" || document.body) return;
  let edited = false;
  let editor;
  let replaced = false;
  const selector = "textarea, [contenteditable='true'], [role='textbox']";
  const observe = records => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (node === editor || node.contains?.(editor ?? null)
          || node.matches?.(selector) || node.querySelector?.(selector)) replaced = true;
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
      editor ??= element;
      return edited ? "COMPOSER_USER_EDITED"
        : replaced || editor !== element || !element.isConnected ? "COMPOSER_EDITOR_CHANGED" : null;
    },
  });
})(globalThis);
