/*
  kz8(review): static, database-free review hub. Vanilla ES6+, no build step.
  Data: /webapp/review/reviews.json (falls back to a small inline seed, e.g. on file://).
  Local previews: localStorage "kz8.review.localEntries". Draft: "kz8.review.wip".
*/

// Replace this hash with the built-in generator output.
const ADMIN_SHA256 = "9d51537959ed17a8e30a8f9054809ec5dbb57b8e2eb342e521b9a073a4d29149";
const SHARE_PUBLIC = false;

/* Adds the four square corner handles to every .box, once. */
function addCorners(root = document) {
  root.querySelectorAll(".box").forEach((box) => {
    if (box.querySelector(":scope > .corner")) return;
    ["tl", "tr", "bl", "br"].forEach((c) => {
      const i = document.createElement("i");
      i.className = "corner " + c;
      box.appendChild(i);
    });
  });
}
window.addCorners = addCorners;

(() => {
  "use strict";

  const K = {
    wip: "kz8.review.wip",
    local: "kz8.review.localEntries",
    omdb: "kz8.review.omdbKey",
    deleted: "kz8.review.deletedIds",
    adminAuth: "kz8.review.adminAuth",
  };

  /* ---------------------------------------------------------------- helpers */

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const g = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v == null ? d : JSON.parse(v);
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {}
    },
    raw(k) {
      try {
        return localStorage.getItem(k) || "";
      } catch {
        return "";
      }
    },
    setRaw(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch {}
    },
  };
  const slug = (s) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "");
  const cmpStr = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: "base" });
  const fmtRating = (r) => (r == null || isNaN(r) ? "" : Number.isInteger(r) ? String(r) : r.toFixed(1));
  const pad2 = (n) => String(n).padStart(2, "0");
  const normKey = (s) => String(s || "").toLowerCase().replace(/[’'`]/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
  const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

  function safeUrl(u) {
    try {
      const x = new URL(String(u || "").trim());
      return /^https?:$/.test(x.protocol) ? x.href : "";
    } catch {
      return "";
    }
  }
  function normImdb(v) {
    v = String(v || "").trim();
    if (/^tt\d{6,}$/i.test(v)) return `https://www.imdb.com/title/${v.toLowerCase()}/`;
    const m = v.match(/imdb\.com\/title\/(tt\d+)/i);
    if (m) return `https://www.imdb.com/title/${m[1]}/`;
    return v;
  }
  async function copyText(s) {
    try {
      await navigator.clipboard.writeText(s);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = s;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {}
      ta.remove();
      return ok;
    }
  }
  function download(name, blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  /* ---------------------------------------------------------- toasts (top layer) */

  // The toast host is a manual popover, so it lives in the browser's top layer. It is re-promoted whenever a
  // toast appears or any dialog opens, and it is parked inside the topmost open modal so that modal's
  // inertness does not block its dismiss button.
  const TOAST_MAX = 4, TOAST_MS = 2800;
  const TONES = { ok: "fa-check", error: "fa-triangle-exclamation", info: "fa-terminal" };
  const toasts = [];
  let dialogStack = [];

  function promoteToasts() {
    const wrap = g("toast");
    if (!wrap) return;
    dialogStack = dialogStack.filter((d) => d.open);
    const host = dialogStack[dialogStack.length - 1] || document.body;
    const canPop = typeof wrap.showPopover === "function";
    if (!canPop) wrap.classList.add("rv-nopop");
    if (wrap.parentNode !== host) {
      try { wrap.hidePopover(); } catch {}
      host.appendChild(wrap);
    }
    if (!canPop) return;
    try { wrap.hidePopover(); } catch {}
    if (toasts.length) { try { wrap.showPopover(); } catch {} }
  }
  const nativeShowModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () {
    nativeShowModal.call(this);
    dialogStack = dialogStack.filter((d) => d !== this && d.open);
    dialogStack.push(this);
    promoteToasts();
  };
  // "close" does not bubble, but it can be caught on the way down, before any dialog's own close handler wipes its HTML
  document.addEventListener("close", (ev) => { if (ev.target && ev.target.tagName === "DIALOG") promoteToasts(); }, true);

  function dismissToast(it) {
    clearTimeout(it.timer);
    it.el.remove();
    const i = toasts.indexOf(it);
    if (i >= 0) toasts.splice(i, 1);
    promoteToasts();
  }
  function armToast(it) {
    clearTimeout(it.timer);
    it.started = Date.now();
    it.timer = setTimeout(() => dismissToast(it), it.remaining);
  }
  function toast(message, tone = "info") {
    const wrap = g("toast");
    if (!wrap) return;
    if (!TONES[tone]) tone = "info";
    const el = document.createElement("div");
    el.className = "rv-toast-item mono " + tone;
    el.setAttribute("role", tone === "error" ? "alert" : "status");
    const ic = document.createElement("i");
    ic.className = "fa-solid " + TONES[tone];
    const tx = document.createElement("span");
    tx.className = "rv-toast-text";
    tx.textContent = message;
    const x = document.createElement("button");
    x.type = "button";
    x.className = "rv-toast-x";
    x.setAttribute("aria-label", "Dismiss");
    x.textContent = "×";
    el.append(ic, tx, x);
    const it = { el, timer: 0, started: 0, remaining: TOAST_MS };
    x.addEventListener("click", () => dismissToast(it));
    el.addEventListener("mouseenter", () => { clearTimeout(it.timer); it.remaining = Math.max(600, it.remaining - (Date.now() - it.started)); });
    el.addEventListener("mouseleave", () => armToast(it));
    wrap.appendChild(el);
    toasts.push(it);
    while (toasts.length > TOAST_MAX) dismissToast(toasts[0]);
    armToast(it);
    promoteToasts();
  }

  /* ------------------------------------------- popups: uiConfirm / uiAlert / uiPrompt */

  const dlgState = { resolve: null, cancelValue: false, mode: "confirm" };
  function finishDialog(value) {
    const r = dlgState.resolve;
    dlgState.resolve = null;
    if (r) r(value);
    const d = g("rv-dialog");
    if (d.open) d.close();
  }
  function uiDialog(mode, o) {
    return new Promise((resolve) => {
      const d = g("rv-dialog");
      if (dlgState.resolve) { const prev = dlgState.resolve; dlgState.resolve = null; prev(dlgState.cancelValue); }
      dlgState.resolve = resolve;
      dlgState.mode = mode;
      dlgState.cancelValue = mode === "alert" ? true : mode === "prompt" ? null : false;
      g("rv-dlg-kicker").textContent = o.kicker;
      g("rv-dlg-title").textContent = o.title || "";
      g("rv-dlg-msg").textContent = o.message || "";
      const field = g("rv-dlg-field"), input = g("rv-dlg-input");
      field.hidden = mode !== "prompt";
      input.value = o.defaultValue || "";
      input.placeholder = o.placeholder || "";
      input.setAttribute("aria-label", o.title || "Value");
      g("rv-dlg-cancel").hidden = mode === "alert";
      g("rv-dlg-cancel").textContent = o.cancelText || "CANCEL";
      const ok = g("rv-dlg-ok");
      ok.textContent = o.okText;
      ok.className = "btn " + (o.danger ? "danger-fill" : "primary");
      if (!d.open) d.showModal();
      (mode === "prompt" ? input : o.danger && mode === "confirm" ? g("rv-dlg-cancel") : ok).focus();
    });
  }
  const uiConfirm = ({ kicker = "CONFIRM // ACTION", title = "Are you sure?", message = "", okText = "CONFIRM", cancelText = "CANCEL", danger = false } = {}) =>
    uiDialog("confirm", { kicker, title, message, okText, cancelText, danger });
  const uiAlert = ({ kicker = "NOTICE // SYSTEM", title = "Notice", message = "", okText = "OK", danger = false } = {}) =>
    uiDialog("alert", { kicker, title, message, okText, danger });
  const uiPrompt = ({ kicker = "INPUT // REQUIRED", title = "Input", message = "", placeholder = "", defaultValue = "", okText = "SUBMIT", cancelText = "CANCEL" } = {}) =>
    uiDialog("prompt", { kicker, title, message, placeholder, defaultValue, okText, cancelText });

  // a click on the dim area closes the dialog, but only when the press also started there
  // (so selecting text and letting go outside does not close it)
  function wireBackdrop(dlg) {
    let down = false;
    dlg.addEventListener("mousedown", (ev) => { down = ev.target === dlg; });
    dlg.addEventListener("click", (ev) => {
      if (ev.target === dlg && down) { ev.stopPropagation(); dlg.close(); }
      down = false;
    });
  }
  function bindDialogs() {
    ["reader", "studio", "share", "admin-login", "admin-manager", "rv-dialog"].forEach((id) => wireBackdrop(g(id)));
    const d = g("rv-dialog");
    // Escape or backdrop on the popup closes only the popup, never the modal underneath it
    d.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") ev.stopPropagation();
      if (ev.key === "Enter" && ev.target.id === "rv-dlg-input") { ev.preventDefault(); finishDialog(g("rv-dlg-input").value); }
    });
    d.addEventListener("close", () => { if (dlgState.resolve) { const r = dlgState.resolve; dlgState.resolve = null; r(dlgState.cancelValue); } });
    g("rv-dlg-close").addEventListener("click", () => finishDialog(dlgState.cancelValue));
    g("rv-dlg-cancel").addEventListener("click", () => finishDialog(dlgState.cancelValue));
    g("rv-dlg-ok").addEventListener("click", () => finishDialog(dlgState.mode === "prompt" ? g("rv-dlg-input").value : true));
    addCorners(d);
  }
  // swap a dialog's HTML without losing the toast host that may be parked inside it
  function setDialogHtml(dlg, html) {
    const wrap = g("toast");
    if (wrap && dlg.contains(wrap)) document.body.appendChild(wrap);
    dlg.innerHTML = html;
    promoteToasts();
  }

  /* ------------------------------------------------------------------- i18n */

  const I18N = {
    en: {
      kicker: "ARCHIVE // ENTERTAINMENT LOG", compose: "COMPOSE / JSON STUDIO",
      tab_all: "ALL", tab_music: "MUSIC", tab_book: "BOOKS", tab_movie: "MOVIES", tab_backlog: "UP NEXT",
      tag_music: "MUSIC", tag_book: "BOOK", tag_movie: "MOVIE",
      ph_search: "Search title, creator, genre, tag…", all_genres: "ALL GENRES", all_tags: "ALL TAGS",
      sort_recent: "RECENTLY REVIEWED", sort_high: "HIGHEST RATED", sort_low: "LOWEST RATED", sort_year: "RELEASE YEAR", sort_title: "TITLE A–Z",
      c_reviews: "REVIEWS", c_music: "MUSIC", c_books: "BOOKS", c_movies: "MOVIES", c_upnext: "UP NEXT",
      row1: "RECENTLY REVIEWED", row1s: "latest", row2: "HALL OF FAME", row2s: "rated 9.5+",
      row3: "SOUNDTRACKS & ALBUMS", row3s: "music", row4: "BOOKSHELF", row4s: "books",
      row5: "SCREENING ROOM", row5s: "movies", row6: "UP NEXT", row6s: "backlog",
      entries: "ENTRIES", results: "RESULTS", clear: "CLEAR FILTERS", empty: "NOTHING HERE YET", nomatch: "NO MATCHES",
      r_applemusic: "LISTEN ON APPLE MUSIC", r_imdb: "VIEW ON IMDB", r_booklink: "BOOK LINK", r_embed: "EMBED PLAYER", r_embed_hide: "HIDE PLAYER",
      r_share: "SHARE CARD / SOCIAL", r_edit: "EDIT IN STUDIO", r_copy: "COPY LINK", copied: "COPIED", copyfail: "COPY FAILED",
      spoiler_warn: "SPOILER WARNING", spoiler_text: "This review contains spoilers.", spoiler_show: "SHOW REVIEW",
      tracklist: "TRACKLIST BREAKDOWN", tracks_n: "TRACKS", overall: "OVERALL SUMMARY", essay: "REVIEW", queued: "WHY IT'S QUEUED",
      f_subtype: "SUBTYPE", f_year: "YEAR", f_reviewed: "REVIEWED", f_artist: "ARTIST", f_author: "AUTHOR", f_director: "DIRECTOR",
      fav: "★ FAV", nocover: "NO COVER", close: "Close", notfound: "REVIEW NOT FOUND", up_next: "UP NEXT",
      s_title: "COMPOSE / JSON STUDIO", s_g_basics: "BASICS", s_g_media: "MEDIA LOOKUP & LINK", s_g_writing: "WRITING", s_g_export: "EXPORT",
      s_type: "Type", s_subtype: "Subtype", s_status: "Status", s_apple_search: "Apple Music search, album link or album ID (no API key)", s_search: "SEARCH",
      s_omdb: "OMDb API KEY (OPTIONAL)", s_omdb_hint: "Saved only in this browser. Without a key everything still works manually.", s_omdb_fetch: "FETCH FROM IMDB",
      s_ext_music: "Apple Music URL or album ID", s_ext_movie: "IMDb URL or ID", s_ext_book: "Book link URL", s_link_label: "Link label (optional)",
      s_title_f: "Title", s_creator: "Artist / Author / Director", s_year: "Year", s_rating: "Rating (1.0–10.0)", s_date: "Date reviewed",
      s_cover: "Cover URL", s_genres: "Genres (comma separated)", s_tags: "Tags (comma separated)", s_summary: "Short summary",
      s_backlog: "Backlog note (why it is queued)", s_spoilers: "Spoiler warning (hide review until revealed)",
      s_raw: "Raw draft (intro, “- Track: thoughts” bullets, summary)", s_parse: "PARSE RAW DRAFT", s_intro: "Intro",
      s_tracklist: "TRACKLIST BUILDER", s_addtrack: "ADD TRACK", s_body: "Body (overall summary / essay)", s_id: "ID (auto from type + creator + title)",
      s_preview: "PREVIEW ON SITE", s_copyjson: "COPY ENTRY JSON", s_download: "DOWNLOAD UPDATED reviews.json", s_new: "NEW ENTRY", s_clearlocal: "CLEAR LOCAL PREVIEWS",
      sh_title: "SOCIAL SHARE CARD", sh_style: "Style", sh_format: "Format", sh_upload: "UPLOAD LOCAL COVER IMAGE", sh_download: "DOWNLOAD PNG", sh_caption: "Caption",
      sh_append: "Append external link (Apple Music / IMDb / Book URL)", sh_copy: "COPY CAPTION",
      sh_warn: "The cover host blocked canvas access. Use “Upload local cover image” so the PNG can be exported.",
    },

  };

  const state = { tab: "all", q: "", genre: "", tag: "", sort: "recent", readerId: null };
  let adminUnlocked = false, visitorPreview = false, IMPORT_PREVIEW = null;
  let DELETED = store.get(K.deleted, []);
  const isAdminUnlocked = () => adminUnlocked && !visitorPreview;
  const adminToken = () => { try { return sessionStorage.getItem(K.adminAuth) || localStorage.getItem(K.adminAuth) || ""; } catch { return ""; } };
  const secureDigestAvailable = () => !!(window.crypto && crypto.subtle && window.isSecureContext);
  async function sha256(value) {
    if (!secureDigestAvailable()) throw new Error("SHA-256 requires HTTPS or localhost (crypto.subtle unavailable).");
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  function localChanged() { return LOCAL.length > 0 || DELETED.length > 0; }
  function saveDeleted() { store.set(K.deleted, DELETED); }
  function setAdminUI() {
    const unlocked = isAdminUnlocked();
    g("admin-band").hidden = !unlocked;
    g("open-studio").hidden = !unlocked;
    const preview = g("admin-preview");
    if (preview) preview.textContent = visitorPreview ? "EXIT VISITOR PREVIEW" : "VIEW AS VISITOR";
    const status = g("admin-change-status");
    if (status) status.textContent = localChanged() ? `${LOCAL.length + DELETED.length} UNPUBLISHED CHANGES` : "SYNCED WITH JSON";
  }
  function unlockAdmin(remember) {
    adminUnlocked = true; visitorPreview = false;
    try { (remember ? sessionStorage : localStorage).removeItem(K.adminAuth); (remember ? localStorage : sessionStorage).setItem(K.adminAuth, ADMIN_SHA256); } catch {}
    setAdminUI(); render();
    toast("ADMIN UNLOCKED", "ok");
  }
  function lockAdmin() {
    adminUnlocked = false; visitorPreview = false;
    try { localStorage.removeItem(K.adminAuth); sessionStorage.removeItem(K.adminAuth); } catch {}
    ["admin-login", "admin-manager", "studio", "share"].forEach(id => { const d = g(id); if (d && d.open) d.close(); });
    if (location.hash === "#studio") history.replaceState(null, "", location.pathname + location.search);
    setAdminUI(); render();
    toast("ADMIN LOCKED", "info");
  }
  function requestAdmin() {
    const dlg = g("admin-login");
    if (!dlg.open) dlg.showModal();
    g("admin-passcode").focus();
  }
  const t = (k) => I18N.en[k] || k;

  function applyLang() {
    document.documentElement.lang = "en";
    $$("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    $$("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  }

  /* ------------------------------------------------------------------- data */

  const TYPES = {
    music: { ratio: "sq", icon: "fa-brands fa-itunes-note" },
    book: { ratio: "pt", icon: "fa-solid fa-arrow-up-right-from-square" },
    movie: { ratio: "pt", icon: "fa-brands fa-imdb" },
  };
  const SUBTYPES = {
    music: ["album", "ep", "single"],
    book: ["novel", "non-fiction", "manga", "short-story"],
    movie: ["film", "series", "documentary", "animation"],
  };

  const SEED_TRACKS = ["Graffiti", "Get Out", "Deliverance", "My Enemy", "Forever", "Never Say Die", "Miracle", "Graves", "Heaven/Hell", "God’s Plan", "Really Gone", "ii", "Wonderland"];
  const SEED = [
    {
      id: "music-chvrches-love-is-dead", type: "music", subtype: "album", status: "reviewed", title: "Love Is Dead", creator: "CHVRCHES", year: 2018,
      dateReviewed: "2026-12-01", rating: 8, cover: "https://upload.wikimedia.org/wikipedia/en/6/60/Chvrches_-_Love_Is_Dead.png",
      externalUrl: "https://music.apple.com/us/album/love-is-dead/1352448652", externalLabel: "", genres: ["Synth-pop", "Electropop", "Alternative"],
      tags: ["politics", "religion", "synth", "fav-forever"], shortSummary: "Synth-pop evolution tackling religion and politics with massive hooks.",
      hasSpoilers: false, intro: "Minimal offline seed — load reviews.json over http(s) for the full review.",
      tracks: SEED_TRACKS.map((title, i) => ({ number: i + 1, title, comment: "", favorite: title === "Forever" })), body: "", backlogNote: "",
    },
  ];

  let BASE = [];
  let LOCAL = store.get(K.local, []);

  function normalize(e) {
    const type = ["music", "book", "movie"].includes(e.type) ? e.type : "music";
    const status = e.status === "backlog" ? "backlog" : "reviewed";
    const r = e.rating == null || e.rating === "" ? null : Number(e.rating);
    return {
      id: e.id || slug(`${type}-${e.creator}-${e.title}`) || "entry-" + Date.now(),
      type, subtype: e.subtype || SUBTYPES[type][0], status,
      title: String(e.title || ""), creator: String(e.creator || ""),
      year: e.year ? Number(e.year) : null, dateReviewed: e.dateReviewed || "",
      rating: status === "backlog" || r == null || isNaN(r) ? null : r,
      cover: e.cover || "", externalUrl: e.externalUrl || "", externalLabel: e.externalLabel || "",
      genres: Array.isArray(e.genres) ? e.genres : [], tags: Array.isArray(e.tags) ? e.tags : [],
      shortSummary: e.shortSummary || "", hasSpoilers: !!e.hasSpoilers, intro: e.intro || "",
      tracks: Array.isArray(e.tracks) ? e.tracks.map((x, i) => ({ number: x.number || i + 1, title: x.title || "", comment: x.comment || "", favorite: !!x.favorite })) : [],
      body: e.body || "", backlogNote: e.backlogNote || "",
    };
  }
  const all = () => {
    if (!isAdminUnlocked()) return BASE.map(normalize);
    const ids = new Set(LOCAL.map((e) => e.id));
    return [...BASE.filter((e) => !ids.has(e.id) && !DELETED.includes(e.id)), ...LOCAL.filter(e => !DELETED.includes(e.id))].map(normalize);
  };
  async function loadBase() {
    for (const u of ["/webapp/review/reviews.json", "reviews.json"]) {
      try {
        const r = await fetch(u, { cache: "no-cache" });
        if (r.ok) {
          const d = await r.json();
          if (Array.isArray(d)) return d;
        }
      } catch {}
    }
    return SEED;
  }

  /* ------------------------------------------------------ links / embed */

  function extInfo(e) {
    let raw = String(e.externalUrl || "").trim();
    if (!raw) return null;
    if (e.type === "movie") raw = normImdb(raw);
    const url = safeUrl(raw);
    if (!url) return null;
    if (e.type === "music") return { url, btn: t("r_applemusic"), short: "APPLE MUSIC", icon: "fa-brands fa-itunes-note" };
    if (e.type === "movie") return { url, btn: t("r_imdb"), short: "IMDB", icon: "fa-brands fa-imdb" };
    const label = (e.externalLabel || "").trim().toUpperCase() || t("r_booklink");
    return { url, btn: label, short: label, icon: "fa-solid fa-arrow-up-right-from-square" };
  }
  function embedInfo(e) {
    if (e.type !== "music") return null;
    const u = safeUrl(e.externalUrl);
    if (!u) return null;
    const x = new URL(u);
    if (x.hostname !== "music.apple.com") return null;
    x.hostname = "embed.music.apple.com";
    const single = e.subtype === "single" || x.searchParams.has("i");
    return { src: x.href, h: single ? 175 : 450 };
  }

  /* ---------------------------------------------------------- filtering */

  const sorts = {
    recent: (a, b) => (b.dateReviewed > a.dateReviewed) - (b.dateReviewed < a.dateReviewed),
    high: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || sorts.recent(a, b),
    low: (a, b) => (a.rating ?? 99) - (b.rating ?? 99) || sorts.recent(a, b),
    year: (a, b) => (b.year || 0) - (a.year || 0),
    title: (a, b) => cmpStr(a.title, b.title),
  };
  function scopedForTab() {
    let l = all();
    if (state.tab === "backlog") l = l.filter((e) => e.status === "backlog");
    else if (state.tab !== "all") l = l.filter((e) => e.type === state.tab && e.status === "reviewed");
    return l;
  }
  function filtered() {
    let l = scopedForTab();
    const q = state.q.trim().toLowerCase();
    if (q) l = l.filter((e) => [e.title, e.creator, ...e.genres, ...e.tags].some((x) => String(x).toLowerCase().includes(q)));
    if (state.genre) l = l.filter((e) => e.genres.includes(state.genre));
    if (state.tag) l = l.filter((e) => e.tags.includes(state.tag));
    return l.sort(sorts[state.sort] || sorts.recent);
  }
  const isHome = () => state.tab === "all" && !state.q.trim() && !state.genre && !state.tag && state.sort === "recent";

  /* ------------------------------------------------------------ rendering */

  function coverImg(e) {
    return e.cover ? `<img class="rv-img" src="${esc(e.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : "";
  }
  function card(e) {
    const back = e.status === "backlog";
    const ext = extInfo(e);
    const meta = [...e.genres.slice(0, 2), ...e.tags.slice(0, 2).map((x) => "#" + x)].join(" · ");
    return `<article class="review-card" data-id="${esc(e.id)}" tabindex="0" aria-label="${esc(e.title)}">
      <div class="rv-poster ${TYPES[e.type].ratio}">
        <span class="rv-ph mono">${esc(t("nocover"))}</span>${coverImg(e)}
        <span class="tag cat-${e.type}">${esc(t("tag_" + e.type))}</span>
      </div>
      <div class="card-info">
        <div class="card-meta">
          <span class="rv-badge ${back ? "up" : ""}">${back ? esc(t("up_next")) : fmtRating(e.rating) + " / 10"}</span>
          ${e.year ? `<span class="mono">${e.year}</span>` : ""}
          ${ext ? `<a class="rv-ext" href="${esc(ext.url)}" target="_blank" rel="noopener" aria-label="${esc(ext.short)}"><i class="${ext.icon}"></i></a>` : ""}
        </div>
        <h3 class="card-title">${esc(e.title)}</h3>
        <p class="card-creator">${esc(e.creator)}</p>
        ${meta ? `<div class="mono card-genres">${esc(meta)}</div>` : ""}
        <p class="card-sum">${esc(back ? e.backlogNote : e.shortSummary)}</p>
      </div>
    </article>`;
  }
  const SPACER = '<div class="band spacer"><div class="frame dotted"></div></div>';

  function homeHtml() {
    const L = all();
    const rev = L.filter((e) => e.status === "reviewed");
    const by = (arr, k) => arr.slice().sort(sorts[k]);
    const rows = [
      ["01", "row1", "row1s", by(rev, "recent").slice(0, 12)],
      ["02", "row2", "row2s", by(rev.filter((e) => e.rating >= 9.5), "high")],
      ["03", "row3", "row3s", by(rev.filter((e) => e.type === "music"), "recent")],
      ["04", "row4", "row4s", by(rev.filter((e) => e.type === "book"), "recent")],
      ["05", "row5", "row5s", by(rev.filter((e) => e.type === "movie"), "recent")],
      ["06", "row6", "row6s", L.filter((e) => e.status === "backlog")],
    ].filter((r) => r[3].length);
    if (!rows.length) return SPACER + `<div class="band"><div class="frame"><p class="rv-empty mono">${esc(t("empty"))}</p></div></div>`;
    return (
      SPACER +
      rows
        .map(
          (r, i) => `${i ? SPACER : ""}<div class="band"><div class="frame">
        <div class="head"><span class="mono">${r[0]}</span><h2>${esc(t(r[1]))}</h2><span class="mono">/ ${esc(t(r[2]))}</span>
          <span class="mono count">${r[3].length} ${esc(t("entries"))}</span>
          <span class="rv-arrows"><button type="button" class="icon-btn rv-arrow" data-dir="-1" aria-label="Scroll left"><i class="fa-solid fa-chevron-left"></i></button><button type="button" class="icon-btn rv-arrow" data-dir="1" aria-label="Scroll right"><i class="fa-solid fa-chevron-right"></i></button></span>
        </div>
        <div class="rv-row" tabindex="0">${r[3].map(card).join("")}</div></div></div>`
        )
        .join("")
    );
  }
  function gridHtml() {
    const l = filtered();
    const title = state.tab === "all" ? t("results") : t("tab_" + state.tab);
    return (
      SPACER +
      `<div class="band"><div class="frame">
      <div class="head"><span class="mono">//</span><h2>${esc(title)}</h2>
        <span class="mono count">${l.length} ${esc(t("results"))}</span>
        <button type="button" class="btn rv-clear" data-act="clear">${esc(t("clear"))}</button></div>
      ${l.length ? `<div class="rv-grid">${l.map(card).join("")}</div>` : `<p class="rv-empty mono">${esc(t("nomatch"))}</p>`}
    </div></div>`
    );
  }
  function fillSelect(sel, first, values, cur) {
    sel.innerHTML = `<option value="">${esc(first)}</option>` + values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
    sel.value = values.includes(cur) ? cur : "";
    return sel.value;
  }
  function buildSelects() {
    const L = scopedForTab();
    state.genre = fillSelect(g("f-genre"), t("all_genres"), [...new Set(L.flatMap((e) => e.genres))].sort(cmpStr), state.genre);
    state.tag = fillSelect(g("f-tag"), t("all_tags"), [...new Set(L.flatMap((e) => e.tags))].sort(cmpStr), state.tag);
    g("f-sort").value = state.sort;
  }
  function renderCounter() {
    const L = all();
    const rv = L.filter((e) => e.status === "reviewed");
    const c = (ty) => rv.filter((e) => e.type === ty).length;
    g("counter").textContent = [
      `${rv.length} ${t("c_reviews")}`, `${c("music")} ${t("c_music")}`, `${c("book")} ${t("c_books")}`,
      `${c("movie")} ${t("c_movies")}`, `${L.length - rv.length} ${t("c_upnext")}`,
    ].join(" · ");
  }
  function render() {
    setAdminUI();
    applyLang();
    buildSelects();
    renderCounter();
    $$(".rv-tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === state.tab)));
    const app = g("app");
    app.innerHTML = isHome() ? homeHtml() : gridHtml();
    addCorners(app);
  }

  /* --------------------------------------------------------------- reader */

  function renderText(str) {
    const s = String(str || "").trim();
    if (!s) return "";
    return s
      .split(/\n{2,}/)
      .map((p) => `<p>${esc(p).replace(/\|\|([\s\S]+?)\|\|/g, '<span class="rv-spoiler" tabindex="0" role="button">$1</span>').replace(/\n/g, "<br>")}</p>`)
      .join("");
  }
  function readerHtml(e) {
    const back = e.status === "backlog";
    const ext = extInfo(e);
    const emb = embedInfo(e);
    const credit = { music: "f_artist", book: "f_author", movie: "f_director" }[e.type];
    const chips = [
      ...e.genres.map((x) => `<button type="button" class="tag chip" data-filter="genre" data-v="${esc(x)}">${esc(x)}</button>`),
      ...e.tags.map((x) => `<button type="button" class="tag chip" data-filter="tag" data-v="${esc(x)}">#${esc(x)}</button>`),
    ].join("");
    const gate = e.hasSpoilers && !back;
    const hasTracks = e.type === "music" && e.tracks.length > 0;
    const content = back
      ? `<div class="rv-note"><span class="mono">${esc(t("queued"))}</span><p>${esc(e.backlogNote || "—")}</p></div>`
      : `<div class="rv-content" ${gate ? "hidden" : ""}>
          ${e.intro.trim() ? `<div class="rv-prose">${renderText(e.intro)}</div>` : ""}
          ${hasTracks ? `<div class="mono rv-sec">${esc(t("tracklist"))} // ${e.tracks.length} ${esc(t("tracks_n"))}</div>
            <ol class="rv-tracks">${e.tracks
              .map(
                (tk) => `<li><div class="rv-trk-head"><span class="mono">${pad2(tk.number)}</span><h4>${esc(tk.title)}</h4>${tk.favorite ? `<span class="tag fav">${esc(t("fav"))}</span>` : ""}</div>${tk.comment ? `<p>${renderText(tk.comment).replace(/^<p>|<\/p>$/g, "").replace(/<\/p><p>/g, "<br><br>")}</p>` : ""}</li>`
              )
              .join("")}</ol>` : ""}
          ${e.body.trim() ? `<div class="mono rv-sec">${esc(t(e.type === "music" ? "overall" : "essay"))}</div><div class="rv-prose">${renderText(e.body)}</div>` : ""}
        </div>`;
    return `<div class="head"><span class="mono">REVIEW // ${esc(e.id)}</span><h2>${esc(e.title)}</h2>
        <button type="button" class="icon-btn rv-close" data-act="close" aria-label="${esc(t("close"))}"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="rv-reader-body">
        <aside class="rv-side">
          <div class="box rv-cover ${TYPES[e.type].ratio}"><span class="rv-ph mono">${esc(t("nocover"))}</span>${coverImg(e)}</div>
          <div class="rv-rate"><span class="rv-badge ${back ? "up" : ""}">${back ? esc(t("up_next")) : fmtRating(e.rating) + " / 10"}</span><span class="tag cat-${e.type}">${esc(t("tag_" + e.type))}</span></div>
          <dl class="rv-dl">
            <div><dt class="mono">${esc(t("f_subtype"))}</dt><dd>${esc(e.subtype)}</dd></div>
            ${e.year ? `<div><dt class="mono">${esc(t("f_year"))}</dt><dd>${e.year}</dd></div>` : ""}
            ${e.dateReviewed ? `<div><dt class="mono">${esc(t("f_reviewed"))}</dt><dd>${esc(e.dateReviewed)}</dd></div>` : ""}
          </dl>
          ${chips ? `<div class="rv-chips">${chips}</div>` : ""}
          <div class="rv-btns">
            ${ext ? `<a class="btn" href="${esc(ext.url)}" target="_blank" rel="noopener"><i class="${ext.icon}"></i>${esc(ext.btn)} ↗</a>` : ""}
            ${emb ? `<button type="button" class="btn" data-act="embed"><i class="fa-solid fa-play"></i><span>${esc(t("r_embed"))}</span></button>` : ""}
          </div>
          <div class="rv-embed" id="rv-embed" hidden></div>
          <div class="rv-btns">
            ${(isAdminUnlocked() || SHARE_PUBLIC) ? `<button type="button" class="btn primary" data-act="share"><i class="fa-solid fa-image"></i>${esc(t("r_share"))}</button>` : ""}
            ${isAdminUnlocked() ? `<button type="button" class="btn" data-act="edit"><i class="fa-solid fa-pen"></i>${esc(t("r_edit"))}</button>` : ""}
            <button type="button" class="btn" data-act="copy"><i class="fa-solid fa-link"></i>${esc(t("r_copy"))}</button>
          </div>
        </aside>
        <article class="rv-read">
          <span class="mono rv-kicker">${esc(t(credit))}</span>
          <h1>${esc(e.title)}</h1><p class="rv-creator">${esc(e.creator)}</p>
          ${gate ? `<div class="rv-gate"><span class="mono">${esc(t("spoiler_warn"))}</span><p>${esc(t("spoiler_text"))}</p><button type="button" class="btn" data-act="reveal">${esc(t("spoiler_show"))}</button></div>` : ""}
          ${content}
        </article>
      </div>`;
  }

  const readerDlg = () => g("reader");
  const currentEntry = () => all().find((x) => x.id === state.readerId);

  function openReader(e) {
    const dlg = readerDlg();
    if (dlg.open && state.readerId === e.id) return;
    if (g("studio").open) g("studio").close();
    setDialogHtml(dlg, readerHtml(e));
    addCorners(dlg);
    state.readerId = e.id;
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    const h = "#review/" + encodeURIComponent(e.id);
    if (location.hash !== h) location.hash = h;
  }
  function clearHashIf(test) {
    if (test(decodeURIComponent(location.hash.slice(1)))) history.replaceState(null, "", location.pathname + location.search);
  }

  /* ---------------------------------------------------------- share card */

  const share = { entry: null, mode: "classic", format: "square", localCover: null, token: 0 };

  function caption(e, withLink) {
    const clean = (s) => String(s || "").replace(/\|\|/g, "").trim();
    const parts = [];
    if (e.status === "backlog") {
      parts.push(`${e.title} — ${e.creator}`);
      if (e.backlogNote) parts.push(clean(e.backlogNote));
    } else {
      if (clean(e.intro)) parts.push(clean(e.intro));
      parts.push(`${e.title} ได้คะแนนไปที่ [${fmtRating(e.rating) || "?"}/10]`);
      if (e.type === "music" && e.tracks.length) {
        parts.push(e.tracks.map((tk) => (clean(tk.comment) ? `- ${tk.title}: ${clean(tk.comment)}` : `- ${tk.title}`)).join("\n"));
      }
      if (clean(e.body)) parts.push(clean(e.body));
    }
    if (withLink) {
      const x = extInfo(e);
      if (x) parts.push(x.url);
    }
    return parts.join("\n\n");
  }
  function updateCaption() {
    g("sh-caption").value = caption(share.entry, g("sh-link").checked);
  }
  function loadImage(src, cors) {
    return new Promise((res, rej) => {
      const i = new Image();
      if (cors) i.crossOrigin = "anonymous";
      i.referrerPolicy = "no-referrer";
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("img"));
      i.src = src;
    });
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function wrapText(ctx, text, maxW, maxLines) {
    const segs = typeof Intl !== "undefined" && Intl.Segmenter
      ? Array.from(new Intl.Segmenter(undefined, { granularity: "word" }).segment(text), (s) => s.segment)
      : text.split(/(\s+)/);
    const lines = [];
    let cur = "";
    for (const s of segs) {
      if (ctx.measureText(cur + s).width > maxW && cur) {
        lines.push(cur.trim());
        cur = s.trimStart();
      } else cur += s;
    }
    if (cur.trim()) lines.push(cur.trim());
    if (lines.length > maxLines) {
      lines.length = maxLines;
      let last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last.trimEnd() + "…";
    }
    return lines;
  }
  const FORMATS = {
    square: { W: 1080, H: 1080, s: 1, hs: 1, top: 243, h1: 112 },
    story: { W: 1080, H: 1920, s: 1.46, hs: 1.5, top: 500, h1: 300 },
  };
  async function drawCard() {
    const e = share.entry;
    if (!e) return;
    const my = ++share.token;
    try {
      await Promise.all([
        document.fonts.load("700 60px Inter"), document.fonts.load("600 30px Inter"), document.fonts.load("400 25px Inter"),
        document.fonts.load('700 60px "Noto Sans Thai"'), document.fonts.load('600 40px "JetBrains Mono"'),
      ]);
    } catch {}
    let img = null;
    let blocked = false;
    if (share.localCover) {
      try { img = await loadImage(share.localCover, false); } catch {}
    } else if (e.cover) {
      try { img = await loadImage(e.cover, true); } catch { blocked = true; }
    }
    if (my !== share.token) return;
    g("sh-warn").hidden = !blocked;

    const F = FORMATS[share.format] || FORMATS.square;
    const { W, H, s, hs } = F;
    const cv = g("sh-canvas");
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext("2d");
    const sharp = share.mode === "blueprint";
    const ACC = "#56ccff", MONO = '"JetBrains Mono", ui-monospace, monospace', SANS = 'Inter, "Noto Sans Thai", Arial, sans-serif', THAI = '"Noto Sans Thai", Inter, sans-serif';

    ctx.fillStyle = sharp ? "#08090a" : "#0f0f10";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";

    // header
    ctx.fillStyle = ACC;
    if (sharp) {
      ctx.font = `600 ${40 * hs}px ${MONO}`;
      ctx.fillText("kz8(review)", W / 2, F.h1 + 14 * hs);
    } else {
      const target = 340 * hs;
      ctx.font = `700 100px ${SANS}`;
      const f1 = (100 * target) / ctx.measureText("kz8(review)").width;
      ctx.font = `700 ${f1}px ${SANS}`;
      ctx.fillText("kz8(review)", W / 2, F.h1 + 33 * hs + f1 * 0.35);
    }

    // measure the card
    const cardW = 540 * s, pad = 46 * s, cover = 448 * s, cx = (W - cardW) / 2, top = F.top;
    const titleFont = `600 ${31 * s}px ${SANS}`;
    ctx.font = titleFont;
    const lines = wrapText(ctx, e.title || "Untitled", cardW - 2 * pad, 2);
    const lh = 38 * s;
    const coverY = top + pad, coverB = coverY + cover;
    const tBase = coverB + 67 * s, lastBase = tBase + (lines.length - 1) * lh;
    const cBase = lastBase + 34 * s;
    const label = e.status === "backlog" ? "UP NEXT" : `${fmtRating(e.rating) || "?"} / 10`;
    ctx.font = `700 ${28 * s}px ${sharp ? MONO : SANS}`;
    const pw = Math.max(226 * s, ctx.measureText(label).width + 100 * s), ph = 69 * s, pillTop = cBase + 47 * s;
    const cardH = pillTop + ph + pad - top;

    // card
    if (sharp) {
      ctx.fillStyle = "#0c0d0f";
      ctx.fillRect(cx, top, cardW, cardH);
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = "#33363d";
      ctx.lineWidth = 2;
      ctx.strokeRect(cx, top, cardW, cardH);
      ctx.setLineDash([]);
      [[cx, top], [cx + cardW, top], [cx, top + cardH], [cx + cardW, top + cardH]].forEach(([x, y]) => {
        ctx.fillStyle = "#0c0d0f";
        ctx.fillRect(x - 9, y - 9, 18, 18);
        ctx.strokeRect(x - 9, y - 9, 18, 18);
      });
    } else {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 60 * s;
      ctx.shadowOffsetY = 24 * s;
      ctx.fillStyle = "#1f1f20";
      rr(ctx, cx, top, cardW, cardH, 34 * s);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "#2b2b2d";
      ctx.lineWidth = 1.5;
      rr(ctx, cx, top, cardW, cardH, 34 * s);
      ctx.stroke();
    }

    // cover (contain, never stretched)
    const ratio = img ? img.naturalWidth / img.naturalHeight : e.type === "music" ? 1 : 2 / 3;
    let dw = cover, dh = cover;
    if (ratio >= 1) dh = cover / ratio; else dw = cover * ratio;
    const dx = W / 2 - dw / 2, dy = coverY + (cover - dh) / 2;
    ctx.save();
    if (sharp) { ctx.beginPath(); ctx.rect(dx, dy, dw, dh); } else rr(ctx, dx, dy, dw, dh, 12 * s);
    ctx.clip();
    if (img) ctx.drawImage(img, dx, dy, dw, dh);
    else {
      ctx.fillStyle = "#08090a";
      ctx.fillRect(dx, dy, dw, dh);
      ctx.fillStyle = "#80838b";
      ctx.font = `500 ${22 * s}px ${MONO}`;
      ctx.fillText(t("nocover"), W / 2, dy + dh / 2 + 8 * s);
    }
    ctx.restore();
    if (sharp) {
      ctx.strokeStyle = "#33363d";
      ctx.lineWidth = 2;
      ctx.strokeRect(dx, dy, dw, dh);
    }

    // title, creator
    ctx.fillStyle = "#ffffff";
    ctx.font = titleFont;
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, tBase + i * lh));
    ctx.fillStyle = sharp ? "#9a9ca3" : "#d8d8da";
    ctx.font = `400 ${25 * s}px ${SANS}`;
    ctx.fillText(wrapText(ctx, e.creator || "", cardW - 2 * pad, 1)[0] || "", W / 2, cBase);

    // rating pill
    ctx.fillStyle = ACC;
    if (sharp) ctx.fillRect(W / 2 - pw / 2, pillTop, pw, ph);
    else { rr(ctx, W / 2 - pw / 2, pillTop, pw, ph, 20 * s); ctx.fill(); }
    ctx.fillStyle = sharp ? "#001018" : "#ffffff";
    ctx.font = `700 ${28 * s}px ${sharp ? MONO : SANS}`;
    ctx.fillText(label, W / 2, pillTop + ph / 2 + 10 * s);

    if (sharp) {
      ctx.fillStyle = "#80838b";
      ctx.font = `500 ${22 * hs}px ${MONO}`;
      ctx.fillText("812003.XYZ/REVIEW", W / 2, H - 40 * hs);
    }
  }
  function openShare(entry) {
    share.entry = normalize(entry);
    share.localCover = null;
    g("sh-file").value = "";
    g("sh-link").checked = false;
    g("sh-mode").value = share.mode;
    g("sh-format").value = share.format;
    updateCaption();
    if (!g("share").open) g("share").showModal();
    drawCard();
  }

  /* --------------------------------------------------------------- studio */

  const msgEl = () => g("st-msg");
  function msg(text, ok) {
    const el = msgEl();
    el.textContent = text;
    el.className = "status " + (ok === true ? "ok" : ok === false ? "error" : "");
  }
  // inline status in the studio + a toast that stays visible above any dialog
  function note(text, tone, toastText) {
    msg(text, tone === "ok" ? true : tone === "error" ? false : null);
    toast(toastText || text, tone);
  }
  function applyFormMode() {
    const ty = g("st-type").value, stt = g("st-status").value;
    const sel = g("st-subtype"), cur = sel.value;
    sel.innerHTML = SUBTYPES[ty].map((s) => `<option value="${s}">${s.toUpperCase()}</option>`).join("");
    sel.value = SUBTYPES[ty].includes(cur) ? cur : SUBTYPES[ty][0];
    $$("#studio [data-for], #studio [data-status]").forEach((el) => {
      const forFail = el.dataset.for && !el.dataset.for.split(" ").includes(ty);
      const statFail = el.dataset.status && el.dataset.status !== stt;
      el.hidden = !!(forFail || statFail);
    });
    g("st-ext-label").textContent = t(ty === "music" ? "s_ext_music" : ty === "movie" ? "s_ext_movie" : "s_ext_book");
    g("st-ext").placeholder = ty === "music" ? "https://music.apple.com/…" : ty === "movie" ? "https://www.imdb.com/title/tt…/  or  tt1234567" : "https://…";
  }
  function trackRow(tk = {}) {
    const d = document.createElement("div");
    d.className = "rv-trk-row";
    d.innerHTML = `<input class="input t-num" type="number" min="1" aria-label="Track number" />
      <input class="input t-title" type="text" aria-label="Track title" placeholder="Track title" />
      <label class="check"><input type="checkbox" class="t-fav" /> ★ FAV</label>
      <button type="button" class="icon-btn danger t-del" aria-label="Remove track"><i class="fa-solid fa-xmark"></i></button>
      <textarea class="input t-comment" rows="3" placeholder="Comment"></textarea>`;
    d.querySelector(".t-num").value = tk.number ?? "";
    d.querySelector(".t-title").value = tk.title || "";
    d.querySelector(".t-fav").checked = !!tk.favorite;
    d.querySelector(".t-comment").value = tk.comment || "";
    return d;
  }
  function setTracks(arr) {
    const box = g("st-tracks");
    box.innerHTML = "";
    arr.slice().sort((a, b) => a.number - b.number).forEach((tk) => box.appendChild(trackRow(tk)));
  }
  function readTracks() {
    return $$(".rv-trk-row", g("st-tracks"))
      .map((r, i) => ({
        number: parseInt($(".t-num", r).value, 10) || i + 1,
        title: $(".t-title", r).value.trim(),
        comment: $(".t-comment", r).value.trim(),
        favorite: $(".t-fav", r).checked,
      }))
      .filter((x) => x.title);
  }
  function readForm() {
    const type = g("st-type").value;
    const status = g("st-status").value;
    const back = status === "backlog";
    let rating = parseFloat(g("st-rating").value);
    rating = back || isNaN(rating) ? null : Math.min(10, Math.max(1, Math.round(rating * 2) / 2));
    let ext = g("st-ext").value.trim();
    if (type === "movie") ext = normImdb(ext);
    const title = g("st-title").value.trim(), creator = g("st-creator").value.trim();
    return {
      id: g("st-id").value.trim() || slug(`${type}-${creator}-${title}`),
      type, subtype: g("st-subtype").value, status, title, creator,
      year: parseInt(g("st-year").value, 10) || null,
      dateReviewed: back ? "" : g("st-date").value,
      rating, cover: g("st-cover").value.trim(), externalUrl: ext,
      externalLabel: type === "book" ? g("st-extlabel").value.trim() : "",
      genres: splitList(g("st-genres").value), tags: splitList(g("st-tags").value),
      shortSummary: back ? "" : g("st-summary").value.trim(),
      hasSpoilers: back ? false : g("st-spoilers").checked,
      intro: back ? "" : g("st-intro").value.trim(),
      tracks: type === "music" && !back && g("st-subtype").value !== "single" ? readTracks() : [],
      body: back ? "" : g("st-body").value.trim(),
      backlogNote: back ? g("st-backlog").value.trim() : "",
    };
  }
  function fillForm(raw) {
    const e = normalize(raw || { type: "music", status: "reviewed", rating: 8, dateReviewed: new Date().toISOString().slice(0, 10) });
    g("st-type").value = e.type;
    applyFormMode();
    g("st-subtype").value = e.subtype;
    g("st-status").value = e.status;
    applyFormMode();
    g("st-title").value = e.title;
    g("st-creator").value = e.creator;
    g("st-year").value = e.year || "";
    g("st-rating").value = e.rating ?? "";
    g("st-date").value = e.dateReviewed;
    g("st-cover").value = e.cover;
    g("st-ext").value = e.externalUrl;
    g("st-extlabel").value = e.externalLabel;
    g("st-genres").value = e.genres.join(", ");
    g("st-tags").value = e.tags.join(", ");
    g("st-summary").value = e.shortSummary;
    g("st-backlog").value = e.backlogNote;
    g("st-spoilers").checked = e.hasSpoilers;
    g("st-intro").value = e.intro;
    g("st-body").value = e.body;
    g("st-id").value = raw && raw.id ? e.id : "";
    g("st-raw").value = "";
    g("st-aresults").innerHTML = "";
    setTracks(e.tracks);
    g("st-omdbkey").value = store.raw(K.omdb);
    msg("");
  }
  function openStudio(entry) {
    if (!isAdminUnlocked()) { history.replaceState(null, "", location.pathname + location.search); requestAdmin(); return; }
    const dlg = g("studio");
    if (readerDlg().open) readerDlg().close();
    if (entry) fillForm(entry);
    else if (!dlg.open) fillForm(store.get(K.wip, null));
    if (!dlg.open) dlg.showModal();
    if (location.hash !== "#studio") location.hash = "#studio";
  }
  let saveTimer;
  function autosave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      store.set(K.wip, readForm());
      msg("DRAFT SAVED " + new Date().toLocaleTimeString(), true);
    }, 500);
  }
  function guessId() {
    const f = g("st-id");
    if (!f.value) f.placeholder = slug(`${g("st-type").value}-${g("st-creator").value}-${g("st-title").value}`);
  }

  /* -- Apple Music (iTunes Search API, no key) */
  function jsonp(url) {
    return new Promise((res, rej) => {
      const cb = "kz8cb" + Date.now() + Math.floor(Math.random() * 1e4);
      const s = document.createElement("script");
      const done = () => { delete window[cb]; s.remove(); };
      window[cb] = (d) => { done(); res(d); };
      s.onerror = () => { done(); rej(new Error("jsonp")); };
      s.src = url + (url.includes("?") ? "&" : "?") + "callback=" + cb;
      document.head.appendChild(s);
      setTimeout(() => { if (window[cb]) { done(); rej(new Error("timeout")); } }, 10000);
    });
  }
  async function itunes(url) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error("http");
      return await r.json();
    } catch {
      return jsonp(url);
    }
  }
  // --- storefronts, album kinds, links ---
  const APPLE_STORE_KEY = "kz8.review.appleStore";
  const KIND_RANK = {
    album: { album: 0, ep: 1, single: 2 },
    ep: { ep: 0, album: 1, single: 2 },
    single: { single: 0, ep: 1, album: 2 },
  };
  // full album: 4+ tracks and not a "- Single"; single: "- Single" or one track; anything else is EP-sized
  function albumKind(x) {
    const n = Number(x.trackCount) || 0;
    if (/\s-\s*Single$/i.test(x.collectionName || "") || n <= 1) return "single";
    if (/\s-\s*EP$/i.test(x.collectionName || "")) return "ep";
    return n >= 4 ? "album" : "ep";
  }
  // https://music.apple.com/th/album/rosie/1771105660 , .../album/1771105660 , ...?i=<track> , or a bare collection id
  function parseAppleRef(raw) {
    const v = String(raw || "").trim();
    if (/^\d{5,}$/.test(v)) return { id: v, country: "" };
    let u;
    try { u = new URL(v); } catch { return null; }
    if (!/(^|\.)(music|itunes)\.apple\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/(?:([a-z]{2})\/)?album\/(?:[^/]+\/)?(?:id)?(\d+)\/?$/i);
    return m ? { id: m[2], country: (m[1] || "").toUpperCase() } : null;
  }
  // look an album up by id in the link's storefront, then the selected one, then US
  async function appleLookup(id, cc) {
    const tried = [];
    for (const c of [cc, g("st-store").value, "US"]) {
      if (!c || tried.includes(c)) continue;
      tried.push(c);
      const d = await itunes(`https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&entity=song&limit=200&country=${c}`);
      const rs = d.results || [];
      const coll = rs.find((x) => x.wrapperType === "collection");
      if (coll) return { coll, songs: rs.filter((x) => x.wrapperType === "track" && x.trackName), cc: c };
    }
    return null;
  }
  function fillAlbumFields(a) {
    let name = a.collectionName || "", sub = "album";
    if (/\s-\s*EP$/i.test(name)) { sub = "ep"; name = name.replace(/\s-\s*EP$/i, ""); }
    else if (/\s-\s*Single$/i.test(name) || Number(a.trackCount) === 1) { sub = "single"; name = name.replace(/\s-\s*Single$/i, ""); }
    g("st-type").value = "music";
    applyFormMode();
    g("st-subtype").value = sub;
    g("st-title").value = name;
    g("st-creator").value = a.artistName || "";
    g("st-year").value = (a.releaseDate || "").slice(0, 4);
    g("st-cover").value = String(a.artworkUrl100 || "").replace(/\d+x\d+bb/, "1000x1000bb");
    g("st-genres").value = a.primaryGenreName && a.primaryGenreName !== "Music" ? a.primaryGenreName : "";
    g("st-ext").value = String(a.collectionViewUrl || "").split("?")[0];
  }
  function fillAlbumTracks(songs) {
    songs = songs.slice().sort((x, y) => (x.discNumber || 1) - (y.discNumber || 1) || (x.trackNumber || 0) - (y.trackNumber || 0));
    const multi = songs.some((s) => (s.discNumber || 1) > 1);
    const existing = readTracks();
    setTracks(songs.map((s, idx) => {
      const number = multi ? idx + 1 : s.trackNumber || idx + 1;
      const old = existing.find((o) => normKey(o.title) === normKey(s.trackName));
      return { number, title: s.trackName, comment: old ? old.comment : "", favorite: old ? old.favorite : false };
    }));
    return songs.length;
  }

  let appleResults = [];
  async function appleSearch() {
    const q = g("st-aq").value.trim();
    if (!q) return;
    const ref = parseAppleRef(q);
    if (ref) { await appleFromRef(ref); return; }
    const want = g("st-type").value === "music" ? g("st-subtype").value : "album";
    const first = g("st-store").value || "TH";
    msg("SEARCHING APPLE MUSIC…");
    try {
      const run = async (cc) => ((await itunes(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=album&limit=25&country=${cc}`)).results || [])
        .filter((x) => x.collectionId).map((x) => ({ ...x, _cc: cc }));
      let list = await run(first), fellBack = false;
      if (!list.length && first !== "US") { list = await run("US"); fellBack = list.length > 0; }
      const rank = KIND_RANK[want] || KIND_RANK.album;
      appleResults = list.map((x, i) => ({ x, i, r: rank[albumKind(x)] })).sort((p, q2) => p.r - q2.r || p.i - q2.i).map((o) => o.x);
      g("st-aresults").innerHTML = appleResults.length
        ? appleResults
            .map((x, i) => `<button type="button" class="rv-ares" data-i="${i}"><img src="${esc(String(x.artworkUrl100 || "").replace("100x100", "200x200"))}" alt="" /><span>${esc(x.collectionName)}<br /><span class="mono">${esc(x.artistName)} · ${esc((x.releaseDate || "").slice(0, 4))} · ${x.trackCount || "?"} TRACKS · ${albumKind(x).toUpperCase()}${x._cc !== first ? " · " + x._cc : ""}</span></span></button>`)
            .join("")
        : '<p class="hint">No results. Try the artist name too, or paste an Apple Music link / album ID.</p>';
      if (fellBack) note(`NO RESULTS IN ${first} — SHOWING THE US STOREFRONT`, "info");
      else msg("", null);
    } catch {
      note("APPLE MUSIC SEARCH FAILED (NETWORK / BLOCKED)", "error");
    }
  }
  async function applePick(i) {
    const a = appleResults[i];
    if (!a) return;
    msg("LOADING ALBUM…");
    fillAlbumFields(a);
    try {
      const r = await appleLookup(a.collectionId, a._cc);
      if (!r) throw new Error("none");
      note(`FILLED FROM APPLE MUSIC · ${fillAlbumTracks(r.songs)} TRACKS`, "ok");
    } catch {
      note("FILLED METADATA, BUT TRACKLIST LOOKUP FAILED", "error");
    }
    g("st-aresults").innerHTML = "";
    autosave();
  }
  // paste a link or album id into the search box or the link field, then everything is filled from the exact album
  async function appleFromRef(ref) {
    msg("LOADING ALBUM FROM APPLE MUSIC…");
    try {
      const r = await appleLookup(ref.id, ref.country);
      if (!r) { note(`NO ALBUM FOUND FOR ID ${ref.id}`, "error"); return; }
      fillAlbumFields(r.coll);
      const n = fillAlbumTracks(r.songs);
      g("st-aresults").innerHTML = "";
      note(`FILLED FROM APPLE MUSIC · ${r.coll.collectionName} · ${n} TRACKS${ref.country && r.cc !== ref.country ? ` (STOREFRONT ${r.cc})` : ""}`, "ok", `FILLED FROM APPLE MUSIC · ${n} TRACKS`);
      autosave();
    } catch {
      note("APPLE MUSIC LOOKUP FAILED (NETWORK / BLOCKED)", "error");
    }
  }
  function appleFetchFromUrl() {
    const ref = parseAppleRef(g("st-ext").value);
    if (!ref) { note("NOT AN APPLE MUSIC ALBUM LINK OR ID", "error"); return; }
    appleFromRef(ref);
  }

  /* -- OMDb (optional) */
  async function omdbFetch() {
    const key = g("st-omdbkey").value.trim();
    if (!key) { note("ENTER AN OMDb API KEY FIRST (OR FILL IN MANUALLY)", "error"); return; }
    store.setRaw(K.omdb, key);
    const m = normImdb(g("st-ext").value).match(/tt\d+/i);
    const title = g("st-title").value.trim();
    if (!m && !title) { note("ENTER AN IMDb URL / ID OR A TITLE", "error"); return; }
    const url = m ? `https://www.omdbapi.com/?i=${m[0]}&apikey=${encodeURIComponent(key)}` : `https://www.omdbapi.com/?t=${encodeURIComponent(title)}&apikey=${encodeURIComponent(key)}`;
    msg("FETCHING FROM OMDb…");
    try {
      const r = await fetch(url);
      const d = await r.json();
      if (d.Response === "False") throw new Error(d.Error || "not found");
      const ok = (v) => v && v !== "N/A";
      if (ok(d.Title)) g("st-title").value = d.Title;
      if (ok(d.Director)) g("st-creator").value = d.Director;
      else if (ok(d.Writer)) g("st-creator").value = d.Writer.split(",")[0];
      if (ok(d.Year)) g("st-year").value = parseInt(d.Year, 10) || "";
      if (ok(d.Genre)) g("st-genres").value = d.Genre;
      if (ok(d.Poster)) g("st-cover").value = d.Poster;
      if (ok(d.imdbID)) g("st-ext").value = normImdb(d.imdbID);
      if (d.Type === "series") g("st-subtype").value = "series";
      else if (/Documentary/i.test(d.Genre || "")) g("st-subtype").value = "documentary";
      else if (/Animation/i.test(d.Genre || "")) g("st-subtype").value = "animation";
      note("FILLED FROM OMDb", "ok");
      autosave();
    } catch (err) {
      note("OMDb: " + (err.message || "FAILED"), "error");
    }
  }

  /* -- Smart raw draft parser */
  function parseRaw() {
    const lines = g("st-raw").value.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
    const bullet = /^[-•*–]\s*(.+?)\s*[:：]\s*([\s\S]*)$/;
    const ratingRe = /^(.*?)\s*ได้คะแนนไปที่\s*\[?\s*(\d+(?:\.\d+)?)\s*\/\s*10\s*\]?/;
    const anyRating = /\[\s*(\d+(?:\.\d+)?)\s*\/\s*10\s*\]/;
    const first = lines.findIndex((l) => bullet.test(l));
    let last = -1;
    lines.forEach((l, i) => { if (bullet.test(l)) last = i; });
    if (first < 0) { note("NO “- Track: comment” BULLETS FOUND", "error"); return; }
    const intro = [];
    let title = "", rating = null;
    lines.slice(0, first).forEach((l) => {
      const m = l.match(ratingRe);
      if (m) { title = m[1].trim(); rating = parseFloat(m[2]); }
      else if (anyRating.test(l)) rating = parseFloat(l.match(anyRating)[1]);
      else intro.push(l);
    });
    const parsed = [];
    for (let i = first; i <= last; i++) {
      const m = lines[i].match(bullet);
      if (m) parsed.push({ title: m[1].trim(), comment: m[2].trim() });
      else if (parsed.length) parsed[parsed.length - 1].comment += "\n" + lines[i];
    }
    const body = lines.slice(last + 1);
    const existing = readTracks();
    let nextNum = existing.reduce((mx, x) => Math.max(mx, x.number), 0) + 1;
    const used = new Set();
    const favRe = /\bmy fav\b|fav on this|เพลงโปรด/i;
    parsed.forEach((p) => {
      let fav = favRe.test(p.comment);
      const tm = p.title.replace(/\s*(\(fav\)|★)\s*$/i, "");
      if (tm !== p.title) { fav = true; p.title = tm; }
      const hit = existing.find((x) => !used.has(x) && normKey(x.title) === normKey(p.title));
      if (hit) { used.add(hit); hit.comment = p.comment; hit.favorite = hit.favorite || fav; }
      else { const row = { number: existing.length ? nextNum++ : 0, title: p.title, comment: p.comment, favorite: fav }; existing.push(row); used.add(row); }
    });
    if (!existing.some((x) => x.number)) existing.forEach((x, i) => (x.number = i + 1));
    else { let n = 1; existing.forEach((x) => { if (!x.number) x.number = n++; }); }
    setTracks(existing);
    if (intro.length) g("st-intro").value = intro.join("\n\n");
    if (body.length) g("st-body").value = body.join("\n\n");
    if (title && !g("st-title").value.trim()) g("st-title").value = title;
    if (rating != null) g("st-rating").value = rating;
    g("st-status").value = "reviewed";
    applyFormMode();
    note(`PARSED · ${parsed.length} TRACKS · ${intro.length ? "INTRO · " : ""}${body.length} SUMMARY PARAGRAPH(S)`, "ok");
    autosave();
  }

  function requireTitle(e) {
    if (!e.title) { note("TITLE IS REQUIRED", "error"); return false; }
    return true;
  }
  function mergedForExport(entry) {
    const out = BASE.filter(x => !DELETED.includes(x.id)).map((x) => x);
    const put = (e) => {
      const i = out.findIndex((x) => x.id === e.id);
      if (i >= 0) out[i] = e; else out.push(e);
    };
    LOCAL.filter(x => !DELETED.includes(x.id)).forEach(put);
    if (entry) put(entry);
    return out.map(normalize).sort((a, b) => String(b.dateReviewed || "").localeCompare(String(a.dateReviewed || "")) || cmpStr(a.title, b.title));
  }

  /* ---------------------------------------------------------- stealth admin */
  function renderAdminRows() {
    const q = (g("admin-search").value || "").trim().toLowerCase();
    const byId = new Map(BASE.map((e) => [e.id, e]));
    LOCAL.forEach((e) => byId.set(e.id, e));
    const items = [...byId.values()].map(normalize)
      .filter((e) => !q || `${e.title} ${e.creator} ${e.id}`.toLowerCase().includes(q));
    const wrap = g("admin-rows");
    if (!items.length) {
      wrap.innerHTML = '<p class="empty mono">NO MATCHES</p>';
      setAdminUI();
      return;
    }
    const rows = items.map((e) => {
      const local = LOCAL.some((x) => x.id === e.id), modified = local && BASE.some((x) => x.id === e.id), pending = DELETED.includes(e.id);
      const sub = [e.creator, e.year].filter(Boolean).join(" · ");
      const acts = pending
        ? '<button type="button" class="btn" data-admin-act="undo">UNDO</button>'
        : '<button type="button" class="btn" data-admin-act="edit">EDIT</button>' +
          (e.status === "backlog" ? '<button type="button" class="btn" data-admin-act="promote">PROMOTE</button>' : "") +
          '<button type="button" class="btn danger" data-admin-act="delete">DELETE</button>';
      return `<tr data-id="${esc(e.id)}"${pending ? ' class="is-pending"' : ""}>
        <td><strong>${esc(e.title)}</strong>${sub ? `<span class="admin-sub">${esc(sub)}</span>` : ""}${
          local || pending ? `<span class="admin-flags">${local ? `<span class="tag tag-local">${modified ? "MODIFIED" : "LOCAL DRAFT"}</span>` : ""}${pending ? '<span class="tag tag-pending">PENDING DELETE</span>' : ""}</span>` : ""}</td>
        <td><span class="tag cat-${e.type}">${esc(e.type)}</span></td>
        <td class="mono">${e.status === "backlog" ? "UP NEXT" : "REVIEWED"}</td>
        <td class="num">${e.rating == null ? "—" : fmtRating(e.rating) + " / 10"}</td>
        <td class="actions">${acts}</td></tr>`;
    }).join("");
    wrap.innerHTML = `<table class="link-table admin-table"><thead><tr><th class="col-title">TITLE / CREATOR</th><th class="col-type">TYPE</th><th class="col-status">STATUS</th><th class="num col-rating">RATING</th><th class="actions col-actions">ACTIONS</th></tr></thead><tbody>${rows}</tbody></table>`;
    setAdminUI();
  }
  function openManager() { renderAdminRows(); if (!g("admin-manager").open) g("admin-manager").showModal(); }
  function stageDelete(id) { if (!DELETED.includes(id)) DELETED.push(id); LOCAL = LOCAL.filter(e => e.id !== id); store.set(K.local, LOCAL); saveDeleted(); renderAdminRows(); render(); toast("STAGED FOR DELETION — UNDO IT BEFORE EXPORTING", "info"); }
  function stageEdit(entry) { const normalized = normalize(entry); LOCAL = LOCAL.filter(e => e.id !== normalized.id).concat(normalized); store.set(K.local, LOCAL); DELETED = DELETED.filter(id => id !== normalized.id); saveDeleted(); render(); }
  function bindAdmin() {
    const login = g("admin-login");
    g("admin-login-close").addEventListener("click", () => login.close());
    g("admin-login-form").addEventListener("submit", async ev => {
      ev.preventDefault(); const hint = g("admin-login-hint");
      try { const hash = await sha256(g("admin-passcode").value); if (hash !== ADMIN_SHA256) { hint.textContent = "INCORRECT PASSCODE"; toast("WRONG PASSCODE", "error"); g("admin-passcode").select(); return; }
        unlockAdmin(g("admin-remember").checked); login.close(); g("admin-passcode").value = "";
      } catch (err) { hint.textContent = err.message; toast(err.message, "error"); }
    });
    g("admin-new").addEventListener("click", () => openStudio());
    g("admin-manage").addEventListener("click", openManager);
    g("admin-preview").addEventListener("click", () => { visitorPreview = !visitorPreview; if (g("studio").open) g("studio").close(); if (g("share").open) g("share").close(); setAdminUI(); render(); if (readerDlg().open && currentEntry()) setDialogHtml(readerDlg(), readerHtml(currentEntry())); toast(visitorPreview ? "VISITOR PREVIEW ON — PUBLIC VIEW ONLY" : "VISITOR PREVIEW OFF", "info"); });
    g("admin-lock").addEventListener("click", lockAdmin);
    g("admin-manager-close").addEventListener("click", () => g("admin-manager").close());
    g("admin-export").addEventListener("click", () => { const out = mergedForExport(null); download("reviews.json", new Blob([JSON.stringify(out, null, 2) + "\n"], {type:"application/json"})); toast("DOWNLOADED reviews.json", "ok"); });
    g("admin-discard").addEventListener("click", async () => {
      const n = new Set([...LOCAL.map((e) => e.id), ...DELETED]).size;
      const ok = await uiConfirm({
        kicker: "CONFIRM // DISCARD", title: "Discard local changes?", danger: true, okText: "DISCARD",
        message: `All local edits, staged deletions and the saved composer draft will be removed from this browser${n ? ` (${n} changed entr${n === 1 ? "y" : "ies"})` : ""}. reviews.json is not affected.`,
      });
      if (!ok) return;
      LOCAL = []; DELETED = []; IMPORT_PREVIEW = null;
      [K.local, K.deleted, K.wip].forEach((k) => { try { localStorage.removeItem(k); } catch {} });
      g("admin-import-preview").hidden = true;
      g("admin-import-status").textContent = "Import loads into a preview; it does not deploy automatically.";
      renderAdminRows(); render();
      toast("LOCAL CHANGES DISCARDED", "ok");
    });
    g("admin-search").addEventListener("input", renderAdminRows);
    g("admin-rows").addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-admin-act]"); if (!b) return;
      const row = b.closest("[data-id]"); const id = row.dataset.id; const act = b.dataset.adminAct;
      if (act === "undo") { DELETED = DELETED.filter((x) => x !== id); saveDeleted(); renderAdminRows(); render(); toast("ENTRY RESTORED", "ok"); return; }
      const e = all().find((x) => x.id === id) || LOCAL.find((x) => x.id === id) || BASE.find((x) => x.id === id); if (!e) return;
      if (act === "delete") {
        const ok = await uiConfirm({
          kicker: "CONFIRM // DELETE", title: "Stage for deletion?", danger: true, okText: "STAGE DELETE",
          message: `Stage "${e.title}" for deletion? You can still UNDO before exporting reviews.json.`,
        });
        if (ok) stageDelete(id);
        return;
      }
      if (act === "edit") { g("admin-manager").close(); openStudio(e); return; }
      if (act === "promote") { g("admin-manager").close(); openStudio({ ...e, status: "reviewed", dateReviewed: new Date().toISOString().slice(0, 10), rating: e.rating || 8 }); }
    });
    const importProblems = (arr) => {
      const bad = [];
      arr.forEach((x, i) => {
        if (!x || typeof x !== "object" || Array.isArray(x)) bad.push(`#${i + 1}: not an object`);
        else if (!String(x.title || "").trim()) bad.push(`#${i + 1}: missing title`);
        else if (!["music", "book", "movie"].includes(x.type)) bad.push(`#${i + 1} “${x.title}”: type must be music, book or movie`);
      });
      return bad;
    };
    g("admin-import-file").addEventListener("change", async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!f) return;
      const pv = g("admin-import-preview");
      try {
        let parsed;
        try { parsed = JSON.parse(await f.text()); } catch { throw new Error("The file is not valid JSON."); }
        if (!Array.isArray(parsed)) throw new Error("The JSON root must be an array of entries.");
        const bad = importProblems(parsed);
        if (bad.length) throw new Error(`${bad.length} entr${bad.length === 1 ? "y is" : "ies are"} invalid:\n` + bad.slice(0, 5).join("\n") + (bad.length > 5 ? `\n…and ${bad.length - 5} more` : ""));
        IMPORT_PREVIEW = parsed.map(normalize);
        g("admin-import-status").textContent = `PREVIEW READY · ${IMPORT_PREVIEW.length} entries · nothing changed yet`;
        pv.hidden = false;
        pv.innerHTML = `<strong>IMPORT PREVIEW</strong><ul>${IMPORT_PREVIEW.slice(0, 20).map((x) => `<li>${esc(x.title)} — ${esc(x.creator)} <span class="mono">${esc(x.status.toUpperCase())}</span></li>`).join("")}</ul>${IMPORT_PREVIEW.length > 20 ? `<span class="mono">AND ${IMPORT_PREVIEW.length - 20} MORE…</span>` : ""}
          <div class="rv-actions admin-import-actions"><button type="button" class="btn primary" data-import="apply">APPLY IMPORT TO PREVIEW</button><button type="button" class="btn" data-import="clear">CLEAR PREVIEW</button></div>`;
      } catch (err) {
        IMPORT_PREVIEW = null;
        pv.hidden = true;
        g("admin-import-status").textContent = "IMPORT ERROR";
        uiAlert({ kicker: "IMPORT // INVALID FILE", title: "Could not import this file", message: err.message || "Unknown error.", danger: true, okText: "GOT IT" });
      }
    });
    g("admin-import-preview").addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-import]");
      if (!b || !IMPORT_PREVIEW) return;
      if (b.dataset.import === "clear") {
        IMPORT_PREVIEW = null; g("admin-import-preview").hidden = true;
        g("admin-import-status").textContent = "Import loads into a preview; it does not deploy automatically.";
        return;
      }
      const cur = new Map([...BASE, ...LOCAL].map(normalize).map((e) => [e.id, e]));
      const staged = IMPORT_PREVIEW.filter((e) => { const c = cur.get(e.id); return !c || JSON.stringify(c) !== JSON.stringify(e) || DELETED.includes(e.id); });
      const added = staged.filter((e) => !cur.has(e.id)).length;
      if (!staged.length) { toast("NOTHING TO STAGE — ALREADY UP TO DATE", "info"); return; }
      const ok = await uiConfirm({
        kicker: "CONFIRM // IMPORT", title: "Apply import to preview?", okText: "APPLY IMPORT",
        message: `${staged.length} entr${staged.length === 1 ? "y" : "ies"} will be staged as local changes (${added} new, ${staged.length - added} changed). Nothing is deployed until you download reviews.json.`,
      });
      if (!ok) return;
      const ids = new Set(staged.map((e) => e.id));
      LOCAL = LOCAL.filter((e) => !ids.has(e.id)).concat(staged);
      DELETED = DELETED.filter((id) => !ids.has(id));
      store.set(K.local, LOCAL); saveDeleted();
      IMPORT_PREVIEW = null; g("admin-import-preview").hidden = true;
      g("admin-import-status").textContent = `STAGED ${staged.length} ENTRIES · download reviews.json to deploy them`;
      renderAdminRows(); render();
      toast(`STAGED ${staged.length} ENTR${staged.length === 1 ? "Y" : "IES"}`, "ok");
    });
    g("admin-new-passcode").addEventListener("input", async () => { try { g("admin-hash-output").value = g("admin-new-passcode").value ? await sha256(g("admin-new-passcode").value) : ""; } catch(err){g("admin-hash-output").value=err.message;} });
    g("admin-copy-hash").addEventListener("click", async () => { const v = g("admin-hash-output").value; if (!/^[0-9a-f]{64}$/.test(v)) { toast("TYPE A PASSPHRASE FIRST", "error"); return; } const ok = await copyText(v); toast(ok ? "HASH COPIED" : "COPY FAILED", ok ? "ok" : "error"); });
    let taps=[]; $(".hero-kicker").addEventListener("click", () => { const now=Date.now(); taps=taps.filter(x=>now-x<800); taps.push(now); if(taps.length>=3){taps=[];requestAdmin();} });
    document.addEventListener("keydown", ev => { if((ev.ctrlKey||ev.metaKey)&&ev.shiftKey&&ev.key.toLowerCase()==="a"){ev.preventDefault();requestAdmin();} });
    window.addEventListener("storage", ev => { if(ev.key===K.adminAuth && ev.newValue!==ADMIN_SHA256){adminUnlocked=false;setAdminUI();render();} });
  }

  /* --------------------------------------------------------------- events */

  function wire() {
    // filters
    $$(".rv-tab").forEach((b) => b.addEventListener("click", () => { state.tab = b.dataset.tab; render(); }));
    let qt;
    g("f-q").addEventListener("input", (ev) => { clearTimeout(qt); qt = setTimeout(() => { state.q = ev.target.value; render(); }, 120); });
    g("f-genre").addEventListener("change", (ev) => { state.genre = ev.target.value; render(); });
    g("f-tag").addEventListener("change", (ev) => { state.tag = ev.target.value; render(); });
    g("f-sort").addEventListener("change", (ev) => { state.sort = ev.target.value; render(); });

    // app: cards, arrows, clear
    g("app").addEventListener("click", (ev) => {
      const ext = ev.target.closest(".rv-ext");
      if (ext) { ev.stopPropagation(); return; }
      const arrow = ev.target.closest(".rv-arrow");
      if (arrow) {
        const row = arrow.closest(".frame").querySelector(".rv-row");
        row.scrollBy({ left: Number(arrow.dataset.dir) * row.clientWidth * 0.8, behavior: "smooth" });
        return;
      }
      if (ev.target.closest('[data-act="clear"]')) {
        Object.assign(state, { tab: "all", q: "", genre: "", tag: "", sort: "recent" });
        g("f-q").value = "";
        render();
        toast("FILTERS CLEARED", "info");
        return;
      }
      const c = ev.target.closest(".review-card");
      if (c) { const e = all().find((x) => x.id === c.dataset.id); if (e) openReader(e); }
    });
    g("app").addEventListener("keydown", (ev) => {
      if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList.contains("review-card")) {
        ev.preventDefault();
        ev.target.click();
      }
    });

    // reader
    const rd = readerDlg();
    rd.addEventListener("click", async (ev) => {
      const sp = ev.target.closest(".rv-spoiler");
      if (sp) { sp.classList.toggle("show"); return; }
      const chip = ev.target.closest("[data-filter]");
      if (chip) {
        state[chip.dataset.filter] = chip.dataset.v;
        rd.close();
        render();
        $(".rv-bar").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const btn = ev.target.closest("[data-act]");
      if (!btn) return;
      const e = currentEntry();
      switch (btn.dataset.act) {
        case "close": rd.close(); break;
        case "reveal": $(".rv-content", rd).hidden = false; btn.closest(".rv-gate").remove(); break;
        case "share": if (e && (isAdminUnlocked() || SHARE_PUBLIC)) openShare(e); break;
        case "edit": if (e && isAdminUnlocked()) openStudio(e); break;
        case "copy": {
          const ok = await copyText(location.origin + location.pathname + "#review/" + encodeURIComponent(state.readerId));
          toast(t(ok ? "copied" : "copyfail"), ok ? "ok" : "error");
          break;
        }
        case "embed": {
          const box = g("rv-embed");
          const info = e && embedInfo(e);
          if (!info) break;
          if (box.hidden) {
            box.innerHTML = `<iframe allow="autoplay *; encrypted-media *; fullscreen *; clipboard-write" height="${info.h}" style="height:${info.h}px;border:1px solid var(--line-2);border-radius:0" sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation" loading="lazy" src="${esc(info.src)}"></iframe>`;
            box.hidden = false;
            $("span", btn).textContent = t("r_embed_hide");
          } else {
            box.innerHTML = "";
            box.hidden = true;
            $("span", btn).textContent = t("r_embed");
          }
          break;
        }
      }
    });
    rd.addEventListener("keydown", (ev) => {
      if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList.contains("rv-spoiler")) { ev.preventDefault(); ev.target.classList.toggle("show"); }
    });
    rd.addEventListener("close", () => { state.readerId = null; setDialogHtml(rd, ""); clearHashIf((h) => h.startsWith("review/")); });

    // studio
    const sd = g("studio");
    g("studio-close").addEventListener("click", () => sd.close());
    sd.addEventListener("close", () => clearHashIf((h) => h === "studio"));
    g("st-type").addEventListener("change", () => { applyFormMode(); autosave(); });
    g("st-status").addEventListener("change", () => { applyFormMode(); autosave(); });
    g("studio-form").addEventListener("submit", (ev) => ev.preventDefault());
    g("studio-form").addEventListener("input", () => { guessId(); autosave(); });
    g("studio-form").addEventListener("click", (ev) => {
      const del = ev.target.closest(".t-del");
      if (del) { del.closest(".rv-trk-row").remove(); autosave(); }
      const ar = ev.target.closest(".rv-ares");
      if (ar) applePick(Number(ar.dataset.i));
    });
    g("st-ext").addEventListener("change", () => {
      if (g("st-type").value === "movie") g("st-ext").value = normImdb(g("st-ext").value);
    });
    g("st-asearch").addEventListener("click", appleSearch);
    g("st-extfetch").addEventListener("click", appleFetchFromUrl);
    {
      const saved = store.raw(APPLE_STORE_KEY);
      if (["TH", "US", "KR", "JP"].includes(saved)) g("st-store").value = saved;
      g("st-store").addEventListener("change", () => store.setRaw(APPLE_STORE_KEY, g("st-store").value));
    }
    g("st-aq").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); appleSearch(); } });
    g("st-omdbfetch").addEventListener("click", omdbFetch);
    g("st-omdbkey").addEventListener("change", () => store.setRaw(K.omdb, g("st-omdbkey").value.trim()));
    g("st-parse").addEventListener("click", parseRaw);
    g("st-addtrack").addEventListener("click", () => {
      const n = readTracks().reduce((m, x) => Math.max(m, x.number), 0) + 1;
      g("st-tracks").appendChild(trackRow({ number: n }));
      autosave();
    });
    g("st-preview").addEventListener("click", () => {
      const e = readForm();
      if (!requireTitle(e)) return;
      LOCAL = LOCAL.filter((x) => x.id !== e.id).concat(e);
      DELETED = DELETED.filter(id => id !== e.id); saveDeleted();
      store.set(K.local, LOCAL);
      render();
      note(`SAVED LOCALLY AS “${e.id}” — IT NOW SHOWS ON THE SITE (THIS BROWSER ONLY)`, "ok", "PREVIEW SAVED LOCALLY");
    });
    g("st-copy").addEventListener("click", async () => {
      const e = readForm();
      if (!requireTitle(e)) return;
      const ok = await copyText(JSON.stringify(e, null, 2));
      note(ok ? "ENTRY JSON COPIED" : "COPY FAILED", ok ? "ok" : "error");
    });
    g("st-download").addEventListener("click", () => {
      const e = readForm();
      if (!requireTitle(e)) return;
      download("reviews.json", new Blob([JSON.stringify(mergedForExport(e), null, 2) + "\n"], { type: "application/json" }));
      note("DOWNLOADED reviews.json — REPLACE webapp/review/reviews.json WITH IT", "ok", "DOWNLOADED reviews.json");
    });
    g("st-share").addEventListener("click", () => {
      const e = readForm();
      if (requireTitle(e)) openShare(e);
    });
    g("st-new").addEventListener("click", async () => {
      const tr = readTracks().length;
      const dirty = tr > 0 || ["st-title", "st-creator", "st-cover", "st-ext", "st-genres", "st-tags", "st-summary", "st-backlog", "st-intro", "st-body", "st-raw"].some((id) => g(id).value.trim());
      if (dirty) {
        const ok = await uiConfirm({
          kicker: "CONFIRM // RESET FORM", title: "Reset the composer?",
          message: `Everything in the form${tr ? ` (including ${tr} track${tr === 1 ? "" : "s"})` : ""} and the saved draft will be cleared. This cannot be undone.`,
          okText: "RESET FORM", danger: true,
        });
        if (!ok) return;
      }
      store.set(K.wip, null);
      try { localStorage.removeItem(K.wip); } catch {}
      fillForm(null);
      toast("FORM RESET", "info");
    });
    g("st-clearlocal").addEventListener("click", async () => {
      if (!LOCAL.length) { toast("NO LOCAL PREVIEWS TO CLEAR", "info"); return; }
      const n = LOCAL.length;
      const ok = await uiConfirm({
        kicker: "CONFIRM // CLEAR PREVIEWS", title: "Clear local previews?",
        message: `${n} local preview entr${n === 1 ? "y" : "ies"} will be removed from this browser. Entries in reviews.json are not affected.`,
        okText: "CLEAR PREVIEWS", danger: true,
      });
      if (!ok) return;
      LOCAL = [];
      try { localStorage.removeItem(K.local); } catch {}
      render();
      setAdminUI();
      note("LOCAL PREVIEWS CLEARED", "ok");
    });

    // share
    const sh = g("share");
    g("share-close").addEventListener("click", () => sh.close());
    g("sh-mode").addEventListener("change", (ev) => { share.mode = ev.target.value; drawCard(); });
    g("sh-format").addEventListener("change", (ev) => { share.format = ev.target.value; drawCard(); });
    g("sh-link").addEventListener("change", updateCaption);
    g("sh-file").addEventListener("change", (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) { share.localCover = null; drawCard(); return; }
      const fr = new FileReader();
      fr.onload = () => { share.localCover = fr.result; drawCard(); };
      fr.readAsDataURL(f);
    });
    g("sh-copy").addEventListener("click", async () => { const ok = await copyText(g("sh-caption").value); toast(t(ok ? "copied" : "copyfail"), ok ? "ok" : "error"); });
    const corsAlert = () => uiAlert({
      kicker: "EXPORT // CORS BLOCKED", title: "Cover image blocked", danger: true,
      message: "The site hosting this cover does not allow it to be used in the exported PNG. Use UPLOAD LOCAL COVER IMAGE in this dialog to pick the cover from your device, then download again.",
      okText: "GOT IT",
    });
    g("sh-download").addEventListener("click", async () => {
      await drawCard();
      if (!g("sh-warn").hidden) { await corsAlert(); return; }
      try {
        g("sh-canvas").toBlob((b) => {
          if (!b) { corsAlert(); return; }
          download(`kz8-review-${slug(share.entry.title) || "card"}-${share.format}.png`, b);
          toast("PNG DOWNLOADED", "ok");
        }, "image/png");
      } catch {
        await corsAlert();
      }
    });

    // images that fail: leave the .mono placeholder behind them
    document.addEventListener("error", (ev) => {
      const el = ev.target;
      if (el && el.tagName === "IMG" && el.classList.contains("rv-img")) el.remove();
    }, true);

    window.addEventListener("hashchange", route);
    bindDialogs();
    bindAdmin();
  }

  function route() {
    if (location.hash === "#admin") { history.replaceState(null, "", location.pathname + location.search); requestAdmin(); return; }
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith("review/")) {
      const e = all().find((x) => x.id === h.slice(7));
      if (e) openReader(e);
      else { toast(t("notfound"), "error"); history.replaceState(null, "", location.pathname + location.search); }
      return;
    }
    if (h === "studio") {
      if (!isAdminUnlocked()) { history.replaceState(null, "", location.pathname + location.search); requestAdmin(); return; }
      if (!g("studio").open) openStudio();
      return;
    }
    if (readerDlg().open) readerDlg().close();
    if (g("studio").open) g("studio").close();
  }

  /* ----------------------------------------------------------------- init */

  async function init() {
    applyLang();
    wire();
    BASE = await loadBase();
    const token = adminToken();
    if (token && token === ADMIN_SHA256) adminUnlocked = true;
    else if (token) { try { localStorage.removeItem(K.adminAuth); sessionStorage.removeItem(K.adminAuth); } catch {} }
    render();
    const params = new URLSearchParams(location.search);
    if (params.get("admin") === "1") { params.delete("admin"); history.replaceState(null, "", location.pathname + (params.toString() ? "?"+params.toString() : "") + location.hash); requestAdmin(); }
    route();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();