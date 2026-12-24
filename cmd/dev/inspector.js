const storageKey = "kitsune:inspector";

export function createInspector(root, launcher, openInitially) {
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "/_kitsune/dev/inspector.css";
  root.append(stylesheet);

  const pane = document.createElement("aside");
  pane.id = "kitsune-inspector";
  pane.setAttribute("aria-label", "Kitsune DevTools");
  pane.hidden = true;
  pane.innerHTML = `
    <header class="inspector-heading">
      <div><h2>DevTools</h2><p id="inspector-build" role="status"></p></div>
      <button type="button" class="close" aria-label="Close DevTools">×</button>
    </header>
    <div class="inspector-path"><code id="inspector-path"></code></div>
    <nav class="inspector-tabs" aria-label="DevTools views">
      <button type="button" data-view="route" aria-pressed="true">Route</button>
      <button type="button" data-view="requests" aria-pressed="false">Requests</button>
    </nav>
    <div class="inspector-content">
      <div id="inspector-route" aria-live="polite"></div>
      <div id="inspector-requests" hidden>
        <p id="inspector-requests-status"></p>
        <table aria-label="Requests to this route">
          <thead><tr><th>Request</th><th>Status</th><th>Cache</th><th>Time</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
    </div>
    <footer class="inspector-controls">
      <button type="button" id="inspector-refresh">Refresh page</button>
      <button type="button" id="inspector-rebuild">Rebuild</button>
      <a href="/_kitsune/dev/">Full dashboard</a>
    </footer>`;
  root.append(pane);

  const field = (id) => pane.querySelector("#inspector-" + id);
  const pathField = field("path");
  const route = field("route");
  const requests = field("requests");
  const requestStatus = field("requests-status");
  const tbody = requests.querySelector("tbody");
  const close = pane.querySelector(".close");
  const rebuild = field("rebuild");
  const tabs = [...pane.querySelectorAll("[data-view]")];
  let view = "route";
  let pathname = "";
  let routeJob;
  let requestJob;
  let requestTimer;
  let buildPending = false;
  let startingBuild;
  let state;

  async function json(name, path, signal) {
    const endpoint = new URL("/_kitsune/dev/" + name + ".json", location.origin);
    endpoint.searchParams.set("path", path);
    const response = await fetch(endpoint, { signal, cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  function routeDetails(info) {
    const list = document.createElement("dl");
    const rows = [
      ["Pattern", info.path], ["Source", info.source], ["Rendering", info.rendering], ["Destination", info.destination],
      ["Loader", info.module], ["Actions", info.actions?.join(", ")], ["Parameters", info.params?.join(", ")],
      ["Cache query", info.query?.join(", ")], ["Loading view", info.loading], ["Static only", info.staticOnly && "Yes"],
    ];
    for (const layout of info.layouts || []) rows.push(["Layout", layout]);
    for (const [label, value] of rows) {
      if (!value) continue;
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      list.append(dt, dd);
    }
    route.replaceChildren(list);
    if (!info.source && !info.destination) {
      const note = document.createElement("p");
      note.textContent = info.path ? "This URL is matched by an HTTP handler." : "No file route matches this URL.";
      route.append(note);
    }
  }

  async function readRoute(path) {
    routeJob?.abort();
    const job = routeJob = new AbortController();
    route.textContent = "Reading the current route…";
    try {
      const info = await json("route", path, job.signal);
      if (!job.signal.aborted) routeDetails(info);
    } catch {
      if (!job.signal.aborted) route.textContent = "Route details are unavailable. Check the dev server and reopen DevTools.";
    }
  }

  async function readRequests() {
    if (pane.hidden || view !== "requests" || document.hidden || requestJob) return;
    const job = requestJob = new AbortController();
    try {
      const entries = await json("requests", pathname, job.signal);
      if (job.signal.aborted) return;
      requestStatus.textContent = entries.length ? "Recent requests to this path and its actions" : "No requests recorded for this path yet.";
      tbody.replaceChildren(...entries.map((entry) => {
        const row = document.createElement("tr");
        for (const value of [entry.method + " " + entry.path, entry.status, entry.cache || "—", entry.elapsedMs + " ms"]) {
          row.insertCell().textContent = value;
        }
        if (entry.status >= 400) row.dataset.error = "";
        return row;
      }));
    } catch {
      if (!job.signal.aborted) requestStatus.textContent = "Request history unavailable. Retrying…";
    } finally {
      if (requestJob === job) requestJob = null;
    }
  }

  function stopRequests() {
    clearInterval(requestTimer);
    requestJob?.abort();
    requestJob = null;
  }

  function sync() {
    if (pane.hidden) return;
    const next = location.pathname;
    pathField.textContent = next + location.search;
    if (next === pathname) return;
    pathname = next;
    tbody.replaceChildren();
    requestStatus.textContent = "";
    requestJob?.abort();
    requestJob = null;
    void readRoute(next);
    void readRequests();
  }

  function switchView(next) {
    view = next;
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.view === view));
    route.hidden = view !== "route";
    requests.hidden = view !== "requests";
    stopRequests();
    if (view === "requests") {
      void readRequests();
      requestTimer = setInterval(readRequests, 1250);
    }
  }

  function setOpen(open, focus = true) {
    pane.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    try { sessionStorage.setItem(storageKey, open ? "open" : "closed"); } catch {}
    if (open) {
      pathname = "";
      sync();
      switchView(view);
      if (focus) close.focus();
    } else {
      routeJob?.abort();
      stopRequests();
      if (focus) launcher.focus();
    }
  }

  close.onclick = () => setOpen(false);
  pane.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
    }
  });
  field("refresh").onclick = () => location.reload();
  for (const tab of tabs) tab.onclick = () => switchView(tab.dataset.view);

  function setState(next) {
    state = next;
    if (buildPending && next.build > startingBuild) buildPending = false;
    rebuild.disabled = buildPending || next.status === "building" || next.status === "starting";
    field("build").textContent = buildPending ? "Rebuild queued" : next.build
      ? "Build " + next.build + " / " + next.status + (next.elapsedMs ? " / " + next.elapsedMs + " ms" : "")
      : "Waiting for the first build";
  }

  rebuild.onclick = async () => {
    if (!state) return;
    startingBuild = state.build;
    buildPending = true;
    setState(state);
    try {
      const response = await fetch("/_kitsune/dev/rebuild", { method: "POST", headers: { "X-Kitsune-Dev": "rebuild" } });
      if (!response.ok) throw new Error();
    } catch {
      buildPending = false;
      setState(state);
      field("build").textContent = "Could not request a rebuild";
    }
  };

  if (openInitially) setOpen(true, false);
  return { sync, setState, toggle: () => setOpen(pane.hidden) };
}
