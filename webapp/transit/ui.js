/* Popups and toasts for the admin pages, in place of the browser's confirm(), alert() and prompt().
   A plain script: it sets window.ui, so both the module pages and the classic ones can use it.

   await ui.confirm("Delete this?", { title: "Delete the station", ok: "Delete", danger: true })  -> true / false
   await ui.alert("It could not be saved.", { title: "Not saved" })                                -> undefined
   await ui.prompt("Web address", { value: "https://", placeholder: "…" })                         -> text / null
   ui.toast("Plan deleted.", { kind: "ok" | "error" | "info", ms: 3500 })                          */
(() => {
  const css = `
  .ui-pop { border: 0; padding: 0; border-radius: 12px; width: min(440px, calc(100vw - 32px)); background: #fff; color: #14213a;
    box-shadow: 0 24px 60px rgba(10, 20, 40, 0.28), 0 2px 8px rgba(10, 20, 40, 0.12); font: 15px/1.5 Inter, "Noto Sans Thai", system-ui, sans-serif; }
  .ui-pop::backdrop { background: rgba(10, 20, 40, 0.42); backdrop-filter: blur(2px); }
  .ui-pop[open] { animation: ui-in 0.16s ease-out; }
  .ui-pop { max-height: 90dvh; overflow: auto; }
  .ui-pop .ui-head > div:last-child { min-width: 0; overflow-wrap: anywhere; }
  @keyframes ui-in { from { opacity: 0; transform: translateY(8px) scale(0.98); } }
  .ui-pop form { display: grid; gap: 16px; padding: 22px 24px 20px; margin: 0; }
  .ui-pop .ui-head { display: flex; gap: 14px; align-items: flex-start; }
  .ui-pop .ui-ic { flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font-size: 17px; background: #e8effc; color: #1d4fb8; }
  .ui-pop.danger .ui-ic { background: #fdecea; color: #b3261e; }
  .ui-pop h2 { margin: 6px 0 4px; font-size: 18px; font-weight: 700; line-height: 1.3; }
  .ui-pop .ui-msg { margin: 0; color: #4a5568; white-space: pre-line; overflow-wrap: anywhere; }
  .ui-pop .ui-msg b { color: #14213a; }
  .ui-pop input { font: inherit; width: 100%; box-sizing: border-box; padding: 9px 11px; border: 1px solid #c9d2e0; border-radius: 7px; }
  .ui-pop input:focus { outline: 2px solid #1d4fb8; outline-offset: 0; border-color: transparent; }
  .ui-pop .ui-acts { display: flex; justify-content: flex-end; gap: 10px; }
  .ui-pop button { font: inherit; font-weight: 600; font-size: 14px; padding: 8px 16px; border-radius: 7px; cursor: pointer; border: 1px solid #c9d2e0; background: #fff; color: #14213a; }
  .ui-pop button:hover { background: #f2f5fa; }
  .ui-pop button.ui-ok { background: #1d4fb8; border-color: #1d4fb8; color: #fff; }
  .ui-pop button.ui-ok:hover { background: #173f94; }
  .ui-pop.danger button.ui-ok { background: #b3261e; border-color: #b3261e; }
  .ui-pop.danger button.ui-ok:hover { background: #8f1e18; }
  .ui-pop button:focus-visible { outline: 2px solid #1d4fb8; outline-offset: 2px; }
  .ui-toasts { position: fixed; z-index: 2147483000; right: 20px; bottom: 20px; display: grid; gap: 10px; justify-items: end; pointer-events: none; }
  .ui-toast { pointer-events: auto; display: flex; gap: 10px; align-items: flex-start; max-width: min(420px, calc(100vw - 40px)); padding: 11px 12px 11px 14px;
    border-radius: 9px; background: #14213a; color: #fff; font: 14.5px/1.45 Inter, "Noto Sans Thai", system-ui, sans-serif;
    box-shadow: 0 12px 32px rgba(10, 20, 40, 0.3); border-left: 4px solid #6c9cf0; animation: ui-toast-in 0.2s ease-out; }
  .ui-toast.ok { border-left-color: #4cc27f; }
  .ui-toast.error { border-left-color: #f06b60; }
  .ui-toast.out { opacity: 0; transform: translateY(6px); transition: 0.2s; }
  .ui-toast i { margin-top: 3px; }
  .ui-toast.ok i { color: #4cc27f; } .ui-toast.error i { color: #f06b60; } .ui-toast.info i { color: #6c9cf0; }
  .ui-toast span { flex: 1; white-space: pre-line; overflow-wrap: anywhere; max-height: 35vh; overflow: auto; }
  .ui-toast button { all: unset; cursor: pointer; opacity: 0.6; padding: 0 4px; font-size: 18px; line-height: 1; }
  .ui-toast button:hover { opacity: 1; }
  @keyframes ui-toast-in { from { opacity: 0; transform: translateY(10px); } }
  @media (prefers-reduced-motion: reduce) { .ui-pop[open], .ui-toast { animation: none; } }`;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ICON = { confirm: "fa-circle-question", danger: "fa-triangle-exclamation", alert: "fa-circle-info", error: "fa-circle-exclamation", prompt: "fa-pen" };

  // one popup at a time: a second one waits for the first to close
  let queue = Promise.resolve();
  function pop(kind, message, o = {}) {
    const run = () => new Promise((done) => {
      const d = document.createElement("dialog");
      d.className = "ui-pop" + (o.danger ? " danger" : "");
      const icon = o.icon || ICON[o.danger ? "danger" : o.error ? "error" : kind];
      const title = o.title || { confirm: "Are you sure?", alert: "Note", prompt: "Enter a value" }[kind];
      d.innerHTML = `<form method="dialog">
        <div class="ui-head"><div class="ui-ic" aria-hidden="true"><i class="fa-solid ${icon}"></i></div>
          <div><h2>${esc(title)}</h2>${message ? `<p class="ui-msg">${o.html ? message : esc(message)}</p>` : ""}</div></div>
        ${kind === "prompt" ? `<input type="text" value="${esc(o.value || "")}" placeholder="${esc(o.placeholder || "")}" spellcheck="false" aria-label="${esc(title)}" />` : ""}
        <div class="ui-acts">
          ${kind === "alert" ? "" : `<button type="submit" value="cancel" class="ui-cancel">${esc(o.cancel || "Cancel")}</button>`}
          <button type="submit" value="ok" class="ui-ok">${esc(o.ok || (kind === "alert" ? "OK" : kind === "prompt" ? "OK" : "Continue"))}</button>
        </div></form>`;
      document.body.appendChild(d);
      const input = d.querySelector("input");
      d.setAttribute("aria-label", title);
      if (input) {
        const submit = d.querySelector(".ui-ok");
        if (o.required) {
          const validate = () => { submit.disabled = !input.value.trim(); };
          input.addEventListener("input", validate);
          validate();
        }
        input.addEventListener("keydown", e => {
          if (e.key !== "Enter" || e.isComposing) return;
          e.preventDefault();
          submit.click();
        });
      }
      d.addEventListener("close", () => {
        const yes = d.returnValue === "ok";
        d.remove();
        done(kind === "confirm" ? yes : kind === "prompt" ? (yes ? input.value : null) : undefined);
      });
      d.showModal();
      // a risky choice starts on Cancel, so Enter does not delete by accident
      (input || d.querySelector(o.danger ? ".ui-cancel" : ".ui-ok")).focus();
      if (input) input.select();
    });
    const p = queue.then(run);
    queue = p.catch(() => {});
    return p;
  }

  let box;
  function toast(message, o = {}) {
    if (!box) { box = document.createElement("div"); box.className = "ui-toasts"; box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
    const kind = o.kind || "info";
    const t = document.createElement("div");
    t.className = "ui-toast " + kind;
    t.innerHTML = `<i class="fa-solid ${{ ok: "fa-circle-check", error: "fa-circle-exclamation", info: "fa-circle-info" }[kind]}" aria-hidden="true"></i><span>${esc(message)}</span><button type="button" aria-label="Dismiss">×</button>`;
    const close = () => { t.classList.add("out"); setTimeout(() => t.remove(), 200); };
    t.querySelector("button").addEventListener("click", close);
    box.appendChild(t);
    const ms = o.ms ?? (kind === "error" ? 7000 : 3500);
    if (ms > 0) {
      let timer = setTimeout(close, ms);
      t.addEventListener("mouseenter", () => clearTimeout(timer));
      t.addEventListener("mouseleave", () => (timer = setTimeout(close, 1500)));
    }
    return close;
  }

  /* Leaving with unsaved changes. A reload, closing the tab or typing an address can only get the browser's own
     "Leave site?" box (pages are not allowed to style it), but links on the page get this popup instead.
     ui.guard(() => dirty) once per page; the page's own beforeunload should skip when ui.leaving is true. */
  function guard(isDirty) {
    window.ui.hasUnsavedChanges = isDirty;
    document.addEventListener("click", async (e) => {
      const a = e.target.closest?.("a[href]");
      if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (a.target && a.target !== "_self") return;
      if (a.hasAttribute("download")) return;
      const to = new URL(a.href, location.href);
      if (to.origin !== location.origin) return;
      if (to.pathname === location.pathname && to.search === location.search) return; // only the # changes: the page stays
      if (!isDirty()) return;
      e.preventDefault();
      const go = await pop("confirm", "The changes you have not saved will be lost.", { title: "Leave without saving?", ok: "Leave", cancel: "Stay", danger: true });
      if (!go) return;
      window.ui.leaving = true;
      location.href = to.href;
    });
  }

  window.ui = {
    confirm: (m, o) => pop("confirm", m, o),
    alert: (m, o) => pop("alert", m, o),
    prompt: (m, o) => pop("prompt", m, o),
    toast,
    reload(message) {
      try { sessionStorage.setItem("fs2-feedback", message); } catch {}
      window.ui.leaving = true;
      location.reload();
    },
    guard,
    hasUnsavedChanges: () => false,
    leaving: false,
  };
  try {
    const message = sessionStorage.getItem("fs2-feedback");
    sessionStorage.removeItem("fs2-feedback");
    if (message) toast(message, {kind:"ok"});
  } catch {}
})();
