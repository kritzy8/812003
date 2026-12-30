const { current, target, entries } = window.FS2_MODS;
const byId = id => document.getElementById(id);
const view = byId("view");
const filter = byId("filter");
const query = byId("query");
const sort = byId("sort");
const refresh = byId("refresh");
const channels = ["release", "beta", "alpha"];
const states = ["Checking", "Needs review", "Waiting", "Unavailable", "Update available", "Fork", "Ready", "Up to date", "Optional"];
const mods = entries.map(entry => ({ ...entry }));
const releases = window.FS2_MODS.releases || [];
const picker = byId("pack");
for (const pack of releases) picker.add(new Option("FS2 " + pack.version + " · " + pack.state, pack.id));
let release = releases.find(r => r.state === "Recommended");
let version = release ? "pack" : target;
if (release) picker.value = release.id;
picker.onchange = () => {
  byId("zip-status").textContent = "";
  release = releases.find(r => r.id === picker.value);
  selected = "";
  render();
};
byId("mrpack").onclick = () => downloadRelease(release, "mrpack");
byId("zip").onclick = async () => {
  const pack = release;
  const message = byId("zip-status");
  picker.disabled = byId("zip").disabled = true;
  try {
    await downloadZip(pack, text => { message.textContent = text; });
    message.textContent = "FS2 " + pack.version + " · " + pack.pins.length + " files verified. Extract the mods folder into your Minecraft instance.";
  } catch (error) {
    message.textContent = error.message + " Retry the ZIP or download the .mrpack.";
  } finally {
    picker.disabled = byId("zip").disabled = false;
  }
};
byId("pack-list").onclick = () => downloadRelease(release, "txt");
let selected = "";
byId("versions").textContent = "Check Fabric mod updates for Minecraft " + current + " and compatibility with " + target + ".";

for (const value of new Set(release ? ["pack", current, target] : [target, current])) {
  const button = element("button", value === "pack" ? "Tested modpack" : value === target ? "Upgrade to " + value : "Current " + value);
  button.setAttribute("aria-pressed", value === version);
  button.onclick = () => {
    version = value;
    selected = "";
    for (const tab of view.children) tab.setAttribute("aria-pressed", tab === button);
    render();
  };
  view.append(button);
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(text, url) {
  const anchor = element("a", text);
  anchor.href = url;
  anchor.rel = "noopener noreferrer";
  anchor.target = "_blank";
  return anchor;
}

function result(mod, version) {
  const available = mod.versions?.filter(v => v.game_versions.includes(version));
  const latest = available?.find(v => channels.slice(0, channels.indexOf(mod.channel) + 1).includes(v.version_type));
  let status = "Checking";
  if (mod.failed) status = "Needs review";
  else if (available) {
    if (!latest) status = "Waiting";
    else if (version === target) status = "Ready";
    else {
      const installed = available.find(v => cache.matchesInstalled(mod, v));
      status = !installed ? "Needs review" : installed.id === latest.id ? "Up to date"
        : installed.date_published < latest.date_published ? "Update available" : "Needs review";
    }
  }
  const override = version === target && mod.status;
  return { mod, latest, status: override || status, override, excluded: !latest && available?.length };
}

function renderRow({ mod, latest, status, override, excluded }) {
  const row = element("tr");
  const name = row.insertCell();
  const title = element("div", "", "mod-name");
  if (mod.icon) {
    const icon = element("img");
    icon.alt = "";
    icon.src = mod.icon;
    icon.onerror = () => icon.remove();
    title.append(icon);
  }
  title.append(mod.project ? link(mod.name, "https://modrinth.com/mod/" + mod.project) : mod.name);
  name.append(title);
  if (mod.stale) name.append(element("small", "Last successful check · " + formatTime(mod.stale)));
  if (mod.note) name.append(element("small", mod.note));
  const installed = row.insertCell();
  installed.dataset.label = mod.pin ? "Pinned version" : "Installed";
  installed.textContent = mod.installed;
  if (mod.pin) {
    installed.title = mod.pin.filename;
  } else {
    const build = row.insertCell();
    build.dataset.label = byId("latest").textContent;
    build.textContent = latest?.version_number || "—";
    if (excluded) build.append(element("small", "Prerelease only"));
    if (latest && latest.version_type !== "release") build.append(element("small", latest.version_type));
    const state = row.insertCell();
    const badge = element("span", status, "status-chip");
    badge.dataset.state = status;
    state.append(badge);
    if (override) state.append(element("small", "Owner override"));
  }
  const action = row.insertCell();
  const file = mod.pin || latest?.files.find(f => f.primary) || latest?.files[0];
  if (status === "Fork") action.append(link("View fork", mod.fork));
  else if (file?.url.startsWith("https://cdn.modrinth.com/") && !["Waiting","Unavailable"].includes(status))
    action.append(link("Download", file.url));
  else action.textContent = "—";
  if (action.firstChild instanceof HTMLAnchorElement) {
    const anchor = action.firstChild;
    anchor.className = "tp";
    const icon = element("i", "", status === "Fork" ? "fa-solid fa-arrow-up-right-from-square" : "fa-solid fa-download");
    icon.setAttribute("aria-hidden", "true");
    anchor.prepend(icon);
    anchor.setAttribute("aria-label", anchor.textContent + " · " + mod.name);
  }
  return row;
}

function pinnedRow(pin) {
  const tracked = mods.find(mod => mod.project === pin.project);
  const mod = {name:pin.name, project:pin.project, installed:pin.version, pin, note:pin.note, icon:tracked?.icon};
  return {mod};
}

function render() {
  const packView = version === "pack";
  const rows = packView ? release.pins.map(pinnedRow) : mods.map(mod => result(mod, version));
  byId("pack-tools").hidden = byId("pack-info").hidden = !packView;
  byId("progress").hidden = packView;
  byId("latest").hidden = packView;
  byId("status-label").hidden = filter.hidden = packView;
  sort.hidden = document.querySelector('label[for="sort"]').hidden = packView;
  byId("installed-label").textContent = packView ? "Pinned version" : "Installed";
  if (packView) {
    byId("summary").textContent = "FS2 " + release.version + " · " + release.state;
    byId("percent").textContent = rows.length + " mods";
    byId("pack-meta").textContent = ["Minecraft " + release.game, "Fabric Loader " + release.loader,
      release.date && "Tested " + release.date].filter(Boolean).join(" · ");
    byId("pack-notes").textContent = release.notes;
    byId("help").textContent = "Downloads use the pinned files for this release. Import the .mrpack file in the Modrinth App to install the full set.";
    byId("mrpack").disabled = !rows.length || release.pins.some(p => p.game !== release.game);
    byId("zip").disabled = picker.disabled || byId("mrpack").disabled;
  } else {
    renderSummary(rows);
  }
  renderFilters(rows);
}

function renderSummary(rows) {
  const upgrading = version === target;
  const required = upgrading ? rows.filter(r => r.status !== "Optional") : rows;
  const ready = required.filter(r => ["Ready", "Fork", "Up to date"].includes(r.status)).length;
  const progress = byId("progress");
  const pending = checking && !mods.some(mod => mod.versions);
  if (pending) progress.removeAttribute("value");
  else progress.value = required.length ? ready / required.length : 0;
  byId("percent").textContent = pending || !required.length ? "" : Math.round(progress.value * 100) + "%";
  const label = upgrading ? " ready for " : " up to date on ";
  byId("summary").textContent = pending ? "Checking Fabric " + version + "…" :
    ready + " of " + required.length + " mods" + label + version;
  byId("help").textContent = upgrading
    ? "Readiness includes compatible Fabric builds and approved forks. Optional mods are excluded. Modrinth listings don’t confirm that all mods work together."
    : "Installed versions are compared with the latest Fabric builds allowed by each mod’s release settings.";
  byId("latest").textContent = "Fabric " + version;
}

function renderFilters(rows) {
  filter.replaceChildren();
  for (const state of filter.hidden ? [] : ["", ...states]) {
    const count = state ? rows.filter(r => r.status === state).length : rows.length;
    if (state && !count && selected !== state) continue;
    const button = element("button", state || "All");
    button.dataset.state = state;
    button.append(element("sup", count));
    button.setAttribute("aria-pressed", selected === state);
    button.onclick = () => {
      selected = state;
      for (const item of filter.children) item.setAttribute("aria-pressed", item === button);
      showRows(rows);
    };
    filter.append(button);
  }
  query.oninput = sort.onchange = () => showRows(rows);
  showRows(rows);
}

function showRows(rows) {
  const term = query.value.trim().toLowerCase();
  const visible = rows.filter(({mod,status}) => (!selected || selected === status) &&
    [mod.name, mod.note, mod.project].join(" ").toLowerCase().includes(term));
  visible.sort((a,b) => (!sort.hidden && sort.value === "status" && states.indexOf(a.status) - states.indexOf(b.status))
    || a.mod.name.localeCompare(b.mod.name));
  byId("results").replaceChildren(...visible.map(renderRow));
  byId("count").textContent = visible.length + " of " + rows.length + " mods";
  byId("mod-table").hidden = !visible.length;
  byId("empty").style.display = visible.length ? "none" : "block";
}

const config = window.FS2_MODS;
const cache = window.FS2ModCache;
const live = window.FS2_MOD_MODE === "live";
const storageKey = "fs2-mods-v1-" + (window.FS2_MOD_MODE || "static");
let records = cache.merge(config, window.FS2_MOD_SNAPSHOT);
let checking = false;
let timer;
refresh.hidden = live;

function formatTime(time) {
  return new Date(time).toLocaleString("en-US", {dateStyle:"medium", timeStyle:"short"});
}

function readLocal() {
  try {
    records = cache.merge(config, records, JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    // The export snapshot and in-memory cache also work with storage disabled.
  }
}

function display() {
  const status = cache.status(config, records);
  for (const mod of mods) {
    const record = records[cache.key(config, mod)];
    mod.versions = record?.versions;
    mod.icon = record?.icon;
    mod.stale = record?.failed && record.checked;
    mod.failed = !mod.project || (!mod.versions && (!checking || record?.failed));
  }
  const messages = [];
  if (status.last) messages.push("Last checked on Modrinth · " + formatTime(status.last));
  if (status.failed.length) messages.push(status.failed.length + " checks failed");
  if (checking || status.next === 0) messages.push("Checking Modrinth…");
  else if (status.next) messages.push((status.failed.length ? "Next retry or check · " : "Next check · ") + formatTime(status.next));
  byId("checked").textContent = messages.join("  ·  ");
  refresh.disabled = checking || status.manual > Date.now() || status.next === null;
  refresh.title = status.manual > Date.now() ? "Available " + formatTime(status.manual) : "";
  render();
}

async function check(force = false) {
  if (checking) return;
  clearTimeout(timer);
  if (!live) readLocal();
  const status = cache.status(config, records);
  if (status.next === null) return display();
  const now = Date.now();
  if (status.next <= now || (force && status.manual <= now)) {
    checking = true;
    display();
    try {
      if (live) {
        const response = await fetch("data/mod-cache.json", {cache:"no-store",signal:AbortSignal.timeout(15000)});
        if (!response.ok) throw Error("Server unavailable");
        records = cache.merge(config, records, await response.json());
      } else {
        records = await cache.update(config, records, force && status.manual <= now);
        try { localStorage.setItem(storageKey, JSON.stringify(records)); } catch {}
      }
    } catch {
      // Retain the last snapshot while the shared service is unreachable.
    } finally {
      checking = false;
    }
  }
  display();
  const {next, manual} = cache.status(config, records);
  const wake = !live && manual > Date.now() ? Math.min(next, manual) : next;
  timer = setTimeout(check, Math.max(live ? 15000 : 1000, wake - Date.now()));
}

refresh.onclick = () => check(true);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) check();
});
check();
