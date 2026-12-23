(() => {
  const revision = document.currentScript.dataset.revision || "";
  if (window.__kitsuneDev) return;
  window.__kitsuneDev = true;

  const events = new EventSource("/_kitsune/live-reload");
  let stylesheetVersion = 0;
  let dismissedBuild = 0;
  let tools;

  function updateStyles(version) {
    for (const pending of document.querySelectorAll("link[data-kitsune-css-pending]")) {
      pending.remove();
    }
    for (const current of document.querySelectorAll('link[rel~="stylesheet"][href]')) {
      const url = new URL(current.href);
      if (url.origin !== location.origin || !url.pathname.startsWith("/public/") ||
          !url.pathname.toLowerCase().endsWith(".css")) continue;
      url.searchParams.set("kitsune-css", String(version));
      const replacement = current.cloneNode();
      replacement.href = url;
      replacement.dataset.kitsuneCssPending = "";
      replacement.addEventListener("load", () => {
        if (stylesheetVersion !== version || !replacement.isConnected) return;
        delete replacement.dataset.kitsuneCssPending;
        replacement.disabled = current.disabled;
        current.remove();
      }, { once: true });
      replacement.addEventListener("error", () => replacement.remove(), { once: true });
      current.after(replacement);
    }
  }

  function createTools() {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = [
      ":host{all:initial;font:13px system-ui;color:#e8edf3}",
      "a,button{font:inherit;color:inherit}",
      "a{position:fixed;z-index:2147483646;bottom:12px;right:12px;padding:6px 10px;border:1px solid #627588;border-radius:6px;background:#18232d;text-decoration:none}",
      "a:hover,a:focus-visible{background:#263e50}",
      "section{box-sizing:border-box;position:fixed;z-index:2147483647;right:12px;top:12px;width:min(720px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;background:#20181d;border:1px solid #b86678;border-radius:8px;padding:16px;box-shadow:0 12px 48px #0008}",
      "header{display:flex;align-items:center;justify-content:space-between;gap:1rem}",
      "h2{font-size:16px;margin:0} button{background:#372931;border:1px solid #b86678;border-radius:4px;padding:4px 8px;cursor:pointer}",
      "pre{margin:12px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font:12px ui-monospace,monospace}",
      "[hidden]{display:none}",
    ].join("");
    const link = document.createElement("a");
    link.href = "/_kitsune/dev/";
    link.setAttribute("hx-boost", "false");
    const panel = document.createElement("section");
    panel.setAttribute("aria-label", "Kitsune build error");
    panel.hidden = true;
    const header = document.createElement("header");
    const title = document.createElement("h2");
    title.textContent = "Kitsune build failed";
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.textContent = "Dismiss";
    dismiss.addEventListener("click", () => {
      dismissedBuild = Number(panel.dataset.build);
      panel.hidden = true;
    });
    const diagnostic = document.createElement("pre");
    diagnostic.setAttribute("role", "alert");
    header.append(title, dismiss);
    panel.append(header, diagnostic);
    root.append(style, link, panel);
    document.body.append(host);
    return { host, link, panel, diagnostic };
  }

  function status(state) {
    if (!state.tools) return;
    tools ||= createTools();
    if (!tools.host.isConnected) document.body.append(tools.host);
    tools.link.textContent = state.status === "failed" ? "Kitsune Dev · Build failed"
      : state.status === "ready" ? "Kitsune Dev" : "Kitsune Dev · Building";
    tools.panel.dataset.build = state.errorBuild;
    const error = state.errorBuild !== dismissedBuild ? state.error || "" : "";
    tools.panel.hidden = !error;
    if (tools.diagnostic.textContent !== error) tools.diagnostic.textContent = error;
  }

  events.onmessage = ({ data }) => {
    const state = JSON.parse(data);
    if (state.revision !== revision) {
      events.close();
      location.reload();
      return;
    }
    if (state.styles !== stylesheetVersion) {
      stylesheetVersion = state.styles;
      updateStyles(stylesheetVersion);
    }
    status(state);
  };
})();
