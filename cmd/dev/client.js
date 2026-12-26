(() => {
  const revision = document.currentScript.dataset.revision || "";
  if (window.__kitsuneDev) return;
  window.__kitsuneDev = true;

  const events = new EventSource("/_kitsune/live-reload");
  let stylesheetVersion = 0;
  let dismissedBuild = 0;
  let tools;
  let currentState;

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
      "button.launcher{position:fixed;z-index:2147483646;bottom:12px;right:12px;padding:6px 10px;border:1px solid #627588;border-radius:6px;background:#182434;color:#edf4fb;cursor:pointer}",
      "button.launcher:hover,button.launcher:focus-visible{background:#263e50;outline:2px solid #9ee5ce;outline-offset:2px}",
      "section{box-sizing:border-box;position:fixed;z-index:2147483647;right:12px;top:12px;width:min(720px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;background:#20181d;border:1px solid #b86678;border-radius:8px;padding:16px;box-shadow:0 12px 48px #0008}",
      "header{display:flex;align-items:center;justify-content:space-between;gap:1rem}",
      "h2{font-size:16px;margin:0} button{background:#372931;border:1px solid #b86678;border-radius:4px;padding:4px 8px;cursor:pointer}",
      "pre{margin:12px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font:12px ui-monospace,monospace}",
      "[hidden]{display:none}",
    ].join("");
    const launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "launcher";
    launcher.setAttribute("aria-controls", "kitsune-inspector");
    launcher.setAttribute("aria-expanded", "false");
    let inspector;
    let loading;
    async function initInspector(restore) {
      if (!loading) {
        loading = import("/_kitsune/dev/inspector.js").then(({ createInspector }) => {
          inspector = createInspector(root, launcher, restore);
          if (currentState) inspector.setState(currentState);
          return inspector;
        }).catch(() => {
          loading = null;
          return null;
        });
      }
      return loading;
    }
    launcher.onclick = async () => {
      const tools = await initInspector(false);
      if (tools) tools.toggle();
      else location.assign("/_kitsune/dev/");
    };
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
    root.append(style, launcher, panel);
    document.body.append(host);
    try {
      if (sessionStorage.getItem("kitsune:inspector") === "open") void initInspector(true);
    } catch {}
    return {
      host, launcher, panel, diagnostic,
      sync: () => inspector?.sync(),
      setState: (state) => inspector?.setState(state),
    };
  }

  function status(state) {
    if (!state.tools) return;
    currentState = state;
    tools ||= createTools();
    if (!tools.host.isConnected) document.body.append(tools.host);
    tools.launcher.textContent = state.status === "failed" ? "Kitsune Dev · Build failed"
      : state.status === "ready" ? "Kitsune Dev" : "Kitsune Dev · Building";
    tools.panel.dataset.build = state.errorBuild;
    const error = state.errorBuild !== dismissedBuild ? state.error || "" : "";
    tools.panel.hidden = !error;
    if (tools.diagnostic.textContent !== error) tools.diagnostic.textContent = error;
    tools.setState(state);
  }

  function pageChanged() {
    if (!tools) return;
    if (!tools.host.isConnected) document.body.append(tools.host);
    tools.sync();
  }

  document.addEventListener("htmx:load", pageChanged);
  document.addEventListener("htmx:afterSwap", pageChanged);
  window.addEventListener("popstate", pageChanged);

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
