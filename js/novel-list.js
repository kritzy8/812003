// Chapter list popup for the novel chapter pages.
// The middle button (and any "Chapters" button) opens a popup instead of leaving the chapter.
// The list is read from the novel's main page, so there is nothing to keep in sync by hand.
(function () {
  const novel = location.pathname.split("/").filter(Boolean)[0];
  if (!novel) return;
  // On the server the main page is the clean address /novel. A plain local server (Live Server)
  // knows nothing about clean addresses, so there the real file is used.
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const file = "/" + novel + "/" + novel + ".html";
  const main = local ? file : "/" + novel;
  const current = location.pathname.replace(/\.html$/, "").replace(/\/$/, "");

  let dialog = null;
  let loading = null;

  function esc(t) {
    const d = document.createElement("div");
    d.textContent = t;
    return d.innerHTML;
  }

  function build(rows) {
    dialog = document.createElement("dialog");
    dialog.className = "chlist";
    dialog.setAttribute("aria-label", "Chapters");
    let items = "";
    rows.forEach((r) => {
      const cur = r.href && r.href.replace(/\.html$/, "").replace(/\/$/, "") === current;
      const label = `<span class="mono chlist-no">${esc(r.no)}</span><span class="chlist-title">${esc(r.title)}</span>`;
      if (r.href) {
        items += `<a class="chlist-row${cur ? " current" : ""}" href="${r.href}"${cur ? ' aria-current="page"' : ""}>${label}</a>`;
      } else {
        items += `<span class="chlist-row closed">${label}<i class="fa-regular fa-eye-slash"></i></span>`;
      }
    });
    dialog.innerHTML =
      `<div class="chlist-head"><span class="mono">/ chapters</span>` +
      `<button class="chlist-x" type="button" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>` +
      `<div class="chlist-body">${items}</div>` +
      `<div class="chlist-foot"><a class="btn primary" href="${main}"><i class="fa-solid fa-house"></i> Back to main page</a></div>`;
    document.body.appendChild(dialog);
    dialog.querySelector(".chlist-x").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close(); // click on the dimmed area
    });
  }

  function load() {
    if (loading) return loading;
    loading = fetch(file)
      .then((r) => {
        if (!r.ok) throw new Error(r.status);
        return r.text();
      })
      .then((html) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const rows = [...doc.querySelectorAll("#chapter-list .row")].map((row) => {
          const a = row.querySelector("a.cover");
          return {
            no: ((row.querySelector(".when") || {}).childNodes[0] || {}).textContent.trim(),
            title: (row.querySelector("h3") || {}).textContent.trim(),
            href: a ? new URL(a.getAttribute("href"), location.origin).pathname : null,
          };
        });
        if (!rows.length) throw new Error("empty");
        build(rows);
      });
    return loading;
  }

  function open() {
    load()
      .then(() => {
        dialog.showModal();
        const cur = dialog.querySelector(".current");
        if (cur) cur.scrollIntoView({ block: "center" });
      })
      .catch(() => {
        location.href = main + "#chapter-list"; // fall back to the main page
      });
  }

  document.querySelectorAll('a[href$="#chapter-list"]').forEach((a) => {
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || !window.HTMLDialogElement) return;
      e.preventDefault();
      open();
    });
  });
})();
