// Link Center: shows the table of links and lets the admin add / shorten / delete them.
// Talks to /api/links.php (see api/links.php).
(function () {
  const $ = (id) => document.getElementById(id);
  let api = "/api/links.php";
  let state = { links: [], tags: {}, admin: false, base: location.origin };
  // Tags with a color already written in link.css
  const BUILT_IN_TAGS = ["smd", "kritzy-8", "kkuic", "frg"];

  /* ---------- server ---------- */

  async function request(body) {
    const options = body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
          body: JSON.stringify(body),
        }
      : {};
    const response = await fetch(api, options);
    let data = {};
    try {
      data = await response.json();
    } catch (e) {
      throw new Error("The server answered with status " + response.status + " but not with link data. Check that PHP is running and that " + api + " opens in the browser.");
    }
    if (!response.ok) {
      throw new Error(data.error || "Something went wrong.");
    }
    return data;
  }

  async function load() {
    try {
      state = await request();
      state.tags = state.tags && !Array.isArray(state.tags) ? state.tags : {};
    } catch (error) {
      $("empty").hidden = false;
      $("empty").textContent = error.message;
      return;
    }
    render();
  }

  /* ---------- table ---------- */

  /* ---------- tag colors ---------- */

  function tagKey(tag) {
    return tag.toLowerCase();
  }

  function hslToHex(h, s, l) {
    s /= 100;
    l /= 100;
    const a = s * Math.min(l, 1 - l);
    const channel = (n) => {
      const k = (n + h / 30) % 12;
      const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(255 * value).toString(16).padStart(2, "0");
    };
    return "#" + channel(0) + channel(8) + channel(4);
  }

  // The same tag always gets the same color, picked from its text.
  function autoColor(tag) {
    let hash = 2166136261; // FNV-1a, then mixed so similar words end up far apart
    for (const ch of tagKey(tag)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
    hash = Math.imul(hash ^ (hash >>> 16), 2246822507) >>> 0;
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909) >>> 0;
    hash ^= hash >>> 16;
    return hslToHex((hash >>> 0) % 360, 55, 38);
  }

  function readableOn(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#000000" : "#ffffff";
  }

  function tagBadge(tag) {
    const slug = tagKey(tag).replace(/[^a-z0-9]+/g, "-");
    const custom = state.tags[tagKey(tag)];
    const badge = el("span", "tag tag-" + slug, tag);
    if (custom) {
      badge.style.backgroundColor = custom;
      badge.style.color = readableOn(custom);
    } else if (!BUILT_IN_TAGS.includes(slug)) {
      badge.style.backgroundColor = autoColor(tag);
      badge.style.color = "#ffffff";
    }
    return badge;
  }

  // Keeps a color picker and its "Automatic" box in step.
  function bindColorPicker(autoBox, picker) {
    autoBox.addEventListener("change", () => (picker.disabled = autoBox.checked));
  }

  function setColorPicker(autoBox, picker, tag) {
    const custom = tag ? state.tags[tagKey(tag)] : null;
    autoBox.checked = !custom;
    picker.disabled = !custom;
    picker.value = custom || (tag && !BUILT_IN_TAGS.includes(tagKey(tag).replace(/[^a-z0-9]+/g, "-")) ? autoColor(tag) : "#56ccff");
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function shortUrl(link) {
    return state.base + "/" + link.slug;
  }

  function display(url) {
    return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  }

  async function copy(text, button) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const box = el("textarea");
      box.value = text;
      document.body.appendChild(box);
      box.select();
      document.execCommand("copy");
      box.remove();
    }
    const icon = button.querySelector("i");
    icon.className = "fa-solid fa-check";
    setTimeout(() => (icon.className = "fa-solid fa-copy"), 1200);
  }

  function iconButton(icon, label, onClick, extra) {
    const button = el("button", "icon-btn" + (extra ? " " + extra : ""));
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.appendChild(el("i", "fa-solid " + icon));
    button.addEventListener("click", () => onClick(button));
    return button;
  }

  function row(link) {
    const tr = el("tr", (link.hidden ? "is-hidden" : "") + (state.admin ? " editable" : ""));
    if (state.admin) {
      tr.addEventListener("click", (event) => {
        if (!event.target.closest("a, button")) openEdit(link);
      });
    }

    const name = el("td", "name");
    name.appendChild(el("span", "name-text", link.name));
    if (link.hidden) name.appendChild(el("span", "tag tag-private", "Admin only"));
    if (link.tag) name.appendChild(tagBadge(link.tag));
    tr.appendChild(name);

    const original = el("td", "url");
    const open = el("a", "url-link", display(link.url));
    open.href = link.url;
    open.target = "_blank";
    open.rel = "noopener";
    open.title = link.url;
    original.appendChild(open);
    tr.appendChild(original);

    const short = el("td", "short");
    if (link.slug) {
      const a = el("a", "short-link", display(shortUrl(link)));
      a.href = shortUrl(link);
      a.target = "_blank";
      a.rel = "noopener";
      short.appendChild(a);
    } else {
      short.appendChild(el("span", "hint", "-"));
    }
    tr.appendChild(short);

    tr.appendChild(el("td", "num", link.slug && !link.static ? String(link.clicks) : "-"));

    const actions = el("td", "actions");
    const target = link.slug ? shortUrl(link) : link.url;
    actions.appendChild(iconButton("fa-copy", link.slug ? "Copy short link" : "Copy link", (b) => copy(target, b)));
    if (link.slug) {
      actions.appendChild(iconButton("fa-link", "Copy original link", (b) => copy(link.url, b)));
    }
    if (state.admin) {
      actions.appendChild(
        iconButton(
          link.hidden ? "fa-eye-slash" : "fa-eye",
          link.hidden ? "Admin only. Click to show everyone" : "Visible to everyone. Click to hide",
          () => setHidden(link, !link.hidden),
          link.hidden ? "dim" : ""
        )
      );
    }
    if (state.admin && !link.static) {
      actions.appendChild(iconButton("fa-trash", "Delete", () => remove(link), "danger"));
    }
    tr.appendChild(actions);
    return tr;
  }

  function render() {
    const query = $("search").value.trim().toLowerCase();
    const shown = state.links.filter((link) =>
      [link.name, link.tag, link.url, link.slug || ""].join(" ").toLowerCase().includes(query)
    );
    const body = $("rows");
    body.replaceChildren(...shown.map(row));
    $("count").textContent = state.links.length + (state.links.length === 1 ? " link" : " links");
    $("empty").hidden = shown.length > 0;
    $("empty").textContent = "No links found.";

    $("links-table").classList.toggle("is-admin", state.admin);
    $("add-card").hidden = !state.admin;
    $("login-card").hidden = state.admin || !loginOpen;
    $("admin-toggle").querySelector("span").textContent = state.admin ? "Log out" : "Admin";
    $("admin-toggle").querySelector("i").className = "fa-solid " + (state.admin ? "fa-right-from-bracket" : "fa-lock");
  }

  /* ---------- admin ---------- */

  let loginOpen = false;

  function say(id, message, ok) {
    const node = $(id);
    node.textContent = message;
    node.className = "status" + (message ? (ok ? " ok" : " error") : "");
  }

  async function toggleAdmin() {
    if (state.admin) {
      await request({ action: "logout" });
      await load(); // admin-only links drop out of the list
      return;
    }
    loginOpen = !loginOpen;
    render();
    if (loginOpen) $("login-password").focus();
  }

  async function login(event) {
    event.preventDefault();
    say("login-status", "");
    try {
      await request({ action: "login", password: $("login-password").value });
      $("login-password").value = "";
      loginOpen = false;
      await load(); // admin-only links now appear in the list
    } catch (error) {
      say("login-status", error.message);
    }
  }

  async function add(event) {
    event.preventDefault();
    say("add-status", "");
    try {
      const data = await request({
        action: "add",
        name: $("add-name").value,
        url: $("add-url").value,
        tag: $("add-tag").value,
        slug: $("add-slug").value,
        short: $("add-short").checked,
        hidden: $("add-hidden").checked,
        color: $("add-color-auto").checked ? undefined : $("add-color").value,
      });
      $("add-form").reset();
      $("add-short").checked = true;
      $("add-color").disabled = true;
      await load();
      say("add-status", data.link.slug ? "Short link: " + shortUrl(data.link) : "Added.", true);
    } catch (error) {
      say("add-status", error.message);
    }
  }

  let editing = null;

  function openEdit(link) {
    editing = link;
    $("edit-name").value = link.name;
    $("edit-url").value = link.url;
    $("edit-tag").value = link.tag || "";
    $("edit-slug").value = link.slug || "";
    $("edit-hidden").checked = !!link.hidden;
    setColorPicker($("edit-color-auto"), $("edit-color"), link.tag);
    // Links set up in .htaccess keep their address there, so only the labels can change here.
    $("edit-url").disabled = link.static;
    $("edit-slug").disabled = link.static;
    $("edit-hint").textContent = link.static
      ? "The original link and short name of this one are set in .htaccess."
      : "Changing the short name stops the old short link from working. Empty it to remove the short link.";
    say("edit-status", "");
    $("edit-dialog").showModal();
  }

  async function saveEdit(event) {
    event.preventDefault();
    say("edit-status", "");
    try {
      const data = await request({
        action: "update",
        id: editing.id,
        name: $("edit-name").value,
        url: $("edit-url").value,
        tag: $("edit-tag").value,
        slug: $("edit-slug").value,
        hidden: $("edit-hidden").checked,
        color: $("edit-color-auto").checked ? "" : $("edit-color").value,
      });
      $("edit-dialog").close();
      await load();
    } catch (error) {
      say("edit-status", error.message);
    }
  }

  async function setHidden(link, hidden) {
    try {
      await request({ action: "visibility", id: link.id, hidden });
      link.hidden = hidden;
      render();
    } catch (error) {
      alert(error.message);
    }
  }

  async function remove(link) {
    if (!confirm('Delete "' + link.name + '"?' + (link.slug ? " Its short link will stop working." : ""))) return;
    try {
      await request({ action: "delete", id: link.id });
      state.links = state.links.filter((item) => item.id !== link.id);
      render();
    } catch (error) {
      alert(error.message);
    }
  }

  /* ---------- start ---------- */

  function init(apiUrl) {
    if (apiUrl) api = apiUrl;
    load();
  }

  document.addEventListener("DOMContentLoaded", () => {
    api = document.body.dataset.api || api;
    $("search").addEventListener("input", render);
    $("admin-toggle").addEventListener("click", toggleAdmin);
    $("login-form").addEventListener("submit", login);
    $("add-form").addEventListener("submit", add);
    $("edit-form").addEventListener("submit", saveEdit);
    bindColorPicker($("add-color-auto"), $("add-color"));
    bindColorPicker($("edit-color-auto"), $("edit-color"));
    // Show the automatic color in the picker while the tag is being typed.
    $("add-tag").addEventListener("input", () => {
      if ($("add-color-auto").checked) $("add-color").value = $("add-tag").value ? autoColor($("add-tag").value) : "#56ccff";
    });
    $("edit-tag").addEventListener("input", () => {
      if ($("edit-color-auto").checked) $("edit-color").value = $("edit-tag").value ? autoColor($("edit-tag").value) : "#56ccff";
    });
    $("edit-cancel").addEventListener("click", () => $("edit-dialog").close());
    $("edit-dialog").addEventListener("click", (event) => {
      if (event.target === $("edit-dialog")) $("edit-dialog").close(); // click on the dark area
    });
    load();
  });

  window.KZLinks = { init };
})();
