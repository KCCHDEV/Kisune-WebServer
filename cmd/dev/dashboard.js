(() => {
  const buildStatus = document.querySelector("#build-status");
  const diagnostic = document.querySelector("#diagnostic");
  const changed = document.querySelector("#files");
  const filter = document.querySelector("#route-filter");
  const tbody = document.querySelector("#routes");
  const routeStatus = document.querySelector("#route-status");
  const requestTable = document.querySelector("#requests");
  const requestStatus = document.querySelector("#request-status");
  const events = new EventSource("/_kitsune/live-reload");
  let revision = "";
  let routeIndex = [];

  function renderRoutes() {
    const needle = filter.value.trim().toLowerCase();
    const routes = routeIndex.filter((route) =>
      [route.path, route.source, route.module, route.rendering, route.query?.join(" ")]
        .some((value) => value?.toLowerCase().includes(needle))
    );
    tbody.replaceChildren(...routes.map((route) => {
      const row = document.createElement("tr");
      const path = row.insertCell();
      if (route.path.startsWith("/") && !route.path.startsWith("//") && !route.path.includes("{")) {
        const link = document.createElement("a");
        link.href = route.path;
        link.textContent = route.path;
        path.append(link);
      } else {
        path.textContent = route.path;
      }
      row.insertCell().textContent = route.source;
      const module = [route.module, route.actions?.join(", ")].filter(Boolean);
      row.insertCell().textContent = module.join(" · ");
      const rendering = [route.rendering, route.query?.join(", ")].filter(Boolean);
      row.insertCell().textContent = rendering.join(" \u00b7 ");
      return row;
    }));
    routeStatus.textContent = `${routes.length} of ${routeIndex.length} routes`;
  }

  async function loadRoutes(next) {
    revision = next;
    try {
      const response = await fetch("/_kitsune/dev/routes.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const routes = await response.json();
      if (revision !== next) return;
      routeIndex = routes;
      renderRoutes();
    } catch (error) {
      if (revision !== next) return;
      revision = "";
      routeStatus.textContent = `Could not load routes (${error.message}).`;
    }
  }

  async function loadRequests() {
    if (!document.hidden) {
      try {
        const response = await fetch("/_kitsune/dev/requests.json", { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const requests = await response.json();
        requestTable.replaceChildren(...requests.map((request) => {
          const row = document.createElement("tr");
          for (const text of [request.method, request.path, request.status, `${request.elapsedMs} ms`]) {
            row.insertCell().textContent = text;
          }
          return row;
        }));
        requestStatus.textContent = requests.length ? "" : "Waiting for requests.";
      } catch {
        requestStatus.textContent = "Request history unavailable. Retrying…";
      }
    }
    window.setTimeout(loadRequests, 1500);
  }

  events.onmessage = ({ data }) => {
    const s = JSON.parse(data);
    const timing = s.elapsedMs ? ` · ${s.elapsedMs} ms` : "";
    const css = s.styles ? ` · ${s.styles} CSS updates` : "";
    buildStatus.textContent = s.build ? `Build ${s.build} · ${s.status}${timing}${css}` : "Waiting for a build.";
    diagnostic.hidden = !s.error;
    diagnostic.textContent = s.error || "";
    changed.hidden = !s.fileCount;
    changed.firstElementChild.textContent = `${s.fileCount} changed files`;
    changed.lastElementChild.replaceChildren(...s.files.map((file) => {
      const item = document.createElement("li");
      item.textContent = file;
      return item;
    }));
    if (s.revision && s.revision !== revision) void loadRoutes(s.revision);
  };
  events.onerror = () => { buildStatus.textContent = "Disconnected. Reconnecting…"; };
  filter.addEventListener("input", renderRoutes);
  void loadRequests();
})();
