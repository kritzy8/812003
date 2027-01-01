import {releaseEditor} from "./releases.js";

const byId = id => document.getElementById(id);
const form = byId("editor");
const list = byId("items");
const details = byId("details");
const search = byId("q");
const report = byId("report");
const api = "/frozenserver2/_admin/api/set";
const icons = new Map();
let entries = [];
let selected;
let dirty = false;
let packs;
ui.guard(() => dirty);

function setDirty(value) {
  dirty = value;
  byId("state").textContent = dirty ? "Unsaved changes" : "All changes saved";
  byId("save").disabled = !dirty;
}

function modIcon(project) {
  const slot = document.createElement("span");
  slot.className = "mod-icon";
  slot.setAttribute("aria-hidden", "true");
  slot.dataset.project = project.trim();
  showIcon(slot);
  return slot;
}

function showIcon(slot) {
  const url = icons.get(slot.dataset.project);
  const fallback = document.createElement("i");
  fallback.className = "fa-solid fa-cube";
  if (!url) return slot.replaceChildren(fallback);
  const image = new Image();
  image.alt = "";
  image.onerror = () => image.replaceWith(fallback);
  image.src = url;
  slot.replaceChildren(image);
}

async function loadProjects(ids) {
  if (!ids.length) return [];
  const projects = await modrinth("projects?ids=" + encodeURIComponent(JSON.stringify(ids)));
  for (const project of projects) {
    if (!project.icon_url?.startsWith("https://cdn.modrinth.com/")) continue;
    icons.set(project.id, project.icon_url);
    icons.set(project.slug, project.icon_url);
  }
  document.querySelectorAll(".mod-icon").forEach(showIcon);
  return projects;
}

byId("project").onchange = event => {
  const id = event.target.value.trim();
  if (/^[\w-]+$/.test(id) && !icons.has(id)) loadProjects([id]).catch(() => {});
};

function renderList() {
  const term = search.value.trim().toLowerCase();
  const source = packs.open ? packs.rows() : entries;
  const visible = source.filter(mod =>
    [mod.name, mod.project, mod.installed, mod.status, mod.note].join(" ").toLowerCase().includes(term));
  byId("count").textContent = visible.length + " / " + source.length + " mods";
  list.replaceChildren(...visible.map(mod => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-current", mod === (packs.open ? packs.active : selected));
    const subtitle = document.createElement("span");
    subtitle.className = "sub";
    subtitle.textContent = packs.open ? packs.subtitle(mod) :
      [mod.installed, mod.channel, mod.status || "Automatic"].filter(Boolean).join(" · ");
    const title = document.createElement("span");
    title.className = "ttl";
    title.textContent = mod.name || "New mod";
    button.append(modIcon(mod.project), subtitle, title);
    button.onclick = () => {
      if (packs.open) {
        packs.select(mod);
        renderList();
      } else select(mod);
      list.querySelector('[aria-current="true"]')?.focus({preventScroll:true});
      if (matchMedia("(max-width: 900px)").matches)
        (packs.open ? byId("pin-editor") : details).scrollIntoView({block:"start"});
    };
    item.append(button);
    return item;
  }));
}

function fillDetails(fields, mod) {
  for (const input of fields.elements) input.value = mod[input.name] || "";
  fields.elements.namedItem("fork").required = mod.status === "Fork";
}

function select(mod) {
  selected = mod;
  details.hidden = details.disabled = byId("del").disabled = !mod;
  byId("none").hidden = Boolean(mod);
  if (mod) {
    fillDetails(details, mod);
    byId("title").replaceChildren(modIcon(mod.project), mod.name || "New mod");
  }
  renderList();
}

function switchMode(open) {
  search.value = "";
  byId("tracker-tools").hidden = byId("tracker-editor").hidden = byId("del").hidden = open;
  byId("releases").hidden = !open;
  for (const id of ["tracker-tab","release-tab"]) {
    const active = (id === "release-tab") === open;
    byId(id).classList.toggle("primary",active);
    byId(id).setAttribute("aria-pressed",active);
  }
  if (open) packs.show();
  else renderList();
  document.querySelector(".adm-scroll").scrollTop = 0;
}
byId("tracker-tab").onclick = () => switchMode(false);
byId("release-tab").onclick = () => switchMode(true);
form.addEventListener("invalid", event => {
  if (packs.open && byId("tracker-editor").contains(event.target)) switchMode(false);
},true);
search.oninput = renderList;
search.onkeydown = event => {
  if (event.key === "Enter") event.preventDefault();
};
form.oninput = ({target}) => {
  if (target === search || target === byId("files") || byId("releases").contains(target)) return;
  if (details.contains(target)) {
    selected[target.name] = target.value;
    if (["project","installed"].includes(target.name)) selected.hash = "";
    if (["project","name"].includes(target.name))
      byId("title").replaceChildren(modIcon(selected.project), selected.name || "New mod");
    byId("fork").required = selected.status === "Fork";
    renderList();
  }
  setDirty(true);
};

byId("add").onclick = () => {
  search.value = "";
  entries.unshift({name:"", project:"", installed:"", channel:"release"});
  select(entries[0]);
  list.scrollTop = 0;
  setDirty(true);
  byId("name").focus();
};

byId("del").onclick = async () => {
  if (!await ui.confirm("Remove " + (selected.name || "this mod") + " from the tracker?", {danger:true, ok:"Delete"})) return;
  const index = entries.indexOf(selected);
  entries.splice(index, 1);
  search.value = "";
  select(entries[index] || entries.at(-1));
  setDirty(true);
};

form.onsubmit = async event => {
  event.preventDefault();
  if (form.inert || !dirty) return;
  const validation = details.cloneNode(true);
  for (const mod of entries) {
    for (const key of ["name","installed","project","fork","note"]) mod[key] = mod[key]?.trim() || "";
    fillDetails(validation, mod);
    if (Array.from(validation.elements).some(input => !input.checkValidity())) {
      switchMode(false);
      search.value = "";
      select(mod);
      form.reportValidity();
      return;
    }
  }
  select(selected);
  const data = {current:byId("current").value.trim(), target:byId("target").value.trim(),
    interval:Number(byId("interval").value), entries, releases:packs.releases};
  form.inert = true;
  try {
    const response = await workspaceFetch(api, {method:"POST", body:JSON.stringify({name:"mods",data})});
    const result = await response.json();
    if (!response.ok) return ui.alert(result.errors.join("\n"));
    setDirty(false);
    ui.toast("Mod draft saved.", {kind:"ok"});
  } finally {
    form.inert = false;
  }
};

async function modrinth(path, payload) {
  const response = await fetch("https://api.modrinth.com/v2/" + path, {
    method:payload ? "POST" : "GET", headers:payload ? {"Content-Type":"application/json"} : {},
    body:JSON.stringify(payload), signal:AbortSignal.timeout(30000)
  });
  if (!response.ok) throw Error("Modrinth returned " + response.status);
  return response.json();
}

async function importFiles(files) {
  if (form.inert) return;
  const jars = Array.from(files).filter(file => /\.jar$/i.test(file.name));
  if (!jars.length || jars.length > 200) {
    report.textContent = "Choose 1 to 200 JAR files.";
    return;
  }
  form.inert = true;
  report.textContent = "Matching files…";
  try {
    const hashes = new Map();
    for (const file of jars) {
      const bytes = await crypto.subtle.digest("SHA-512", await file.arrayBuffer());
      const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,"0")).join("");
      hashes.set(hash,file.name);
    }
    const versions = await modrinth("version_files", {hashes:[...hashes.keys()],algorithm:"sha512"});
    const ids = [...new Set(Object.values(versions).map(v => v.project_id))];
    const projects = await loadProjects(ids);
    const missed = [];
    const matched = new Set();
    for (const [hash,filename] of hashes) {
      const version = versions[hash];
      const project = projects.find(p => p.id === version?.project_id);
      if (!project || !version.loaders.includes("fabric") || matched.has(project.id)) {
        missed.push(filename);
        continue;
      }
      let mod = entries.find(entry => [project.id,project.slug].includes(entry.project.trim()));
      if (!mod) {
        mod = {name:project.title,project:project.slug,channel:version.version_type};
        entries.push(mod);
      }
      Object.assign(mod, {installed:version.version_number,hash});
      matched.add(project.id);
      setDirty(true);
    }
    select(selected || entries[0]);
    report.textContent = matched.size + " matched." + (missed.length ? " Skipped duplicate, non-Fabric or unknown files: " + missed.join(", ") : "");
  } catch (error) {
    report.textContent = "Import failed. " + error.message;
  } finally {
    form.inert = false;
    byId("files").value = "";
  }
}

byId("import").onclick = () => byId("files").click();
byId("files").onchange = event => importFiles(event.target.files);
document.ondragover = event => event.preventDefault();
document.ondrop = event => {
  event.preventDefault();
  if (!packs || packs.open) return;
  importFiles(event.dataTransfer.files);
};

const syncButton = byId("sync");
const syncState = byId("sync-state");
let syncTimer;

async function syncStatus(manual = false) {
  clearTimeout(syncTimer);
  if (manual) {
    syncButton.disabled = true;
    syncState.textContent = "Checking published mods…";
  }
  const response = await workspaceFetch("/frozenserver2/_admin/api/mod-sync",
    manual ? {method:"POST", body:"{}"} : {});
  const info = await response.json();
  if (!response.ok) {
    syncState.textContent = info.errors.join(" ");
    syncButton.disabled = true;
  } else {
    const time = value => new Date(value).toLocaleString("en-US", {dateStyle:"medium", timeStyle:"short"});
    const messages = [info.last ? "Last successful check · " + time(info.last) : "No successful checks yet"];
    if (info.running) messages.push("Checking published mods…");
    else if (info.next !== null) messages.push("Next check · " + (info.next ? time(info.next) : "Due now"));
    if (info.failed.length) messages.push("Retrying failed checks after 15 minutes · " + info.failed.join(", "));
    if (info.manual > Date.now()) messages.push("Manual check available " + time(info.manual));
    syncState.textContent = messages.join("  ·  ");
    syncButton.disabled = info.running || info.next === null || info.manual > Date.now();
  }
  syncTimer = setTimeout(syncStatus, info.running ? 3000 : 30000);
}

syncButton.onclick = () => syncStatus(true);
const response = await workspaceFetch(api + "?name=mods");
if (response.ok) {
  const data = await response.json();
  byId("current").value = data.current;
  byId("target").value = data.target;
  byId("interval").value = data.interval || 60;
  syncStatus();
  entries = data.entries;
  packs = releaseEditor({entries, releases:data.releases, request:modrinth, icon:modIcon,
    dirty:() => setDirty(true), refreshList:renderList});
  select(entries[0]);
  loadProjects(entries.map(mod => mod.project).filter(Boolean)).catch(() => {});
  setDirty(false);
  form.inert = false;
  document.querySelector(".tabs [aria-current]").scrollIntoView({block:"nearest",inline:"nearest"});
} else byId("state").textContent = "Could not load mods. Reload to retry.";
