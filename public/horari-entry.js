// Standalone hosting pages retain their URL throughout startup and reset.
window.addEventListener("load", () => {
  if (window.parent !== window) return;
  let saved;
  try { saved = localStorage.getItem("yurachi-theme"); } catch {}
  if (saved === "light" || saved === "dark") {
    void window.studioPageReveal?.(() => {});
    return;
  }
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "เลือกธีม Yurachi Hosting");
  dialog.style.cssText = "position:fixed;inset:0;width:100vw;max-width:none;height:100dvh;max-height:none;margin:0;border:0;background:var(--paper);color:var(--ink);text-align:center;padding:30vh 24px 24px;";
  const title = document.createElement("h2");
  title.textContent = "เลือกบรรยากาศที่ชอบ";
  dialog.append(title);
  for (const [theme, label] of [["light", "☀ White theme"], ["dark", "☾ Dark theme"]]) {
    const button = document.createElement("button");
    button.textContent = label;
    button.style.cssText = "margin:12px;padding:18px 28px;border:1px solid var(--line);border-radius:18px;background:var(--paper);color:var(--ink);cursor:pointer;";
    button.addEventListener("click", async () => {
      dialog.close();
      dialog.remove();
      if (window.studioThemeTransition) await window.studioThemeTransition(theme);
      else { document.documentElement.dataset.theme = theme; try { localStorage.setItem("yurachi-theme", theme); } catch {} }
      window.dispatchEvent(new StorageEvent("storage", { key: "yurachi-theme", newValue: theme }));
    });
    dialog.append(button);
  }
  dialog.addEventListener("cancel", event => event.preventDefault());
  document.body.append(dialog);
  dialog.showModal();
}, { once: true });
