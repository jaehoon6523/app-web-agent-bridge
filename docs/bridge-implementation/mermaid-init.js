document.addEventListener("DOMContentLoaded", () => {
  if (!window.mermaid) return;
  window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
  for (const block of document.querySelectorAll("pre.mermaid")) {
    const graph = document.createElement("div");
    graph.className = "mermaid";
    graph.textContent = block.textContent;
    block.replaceWith(graph);
  }
  window.mermaid.run();
});
