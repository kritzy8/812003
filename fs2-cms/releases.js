const byId = id => document.getElementById(id);
const panel = byId("releases");
const picker = byId("history-picker");
const choices = byId("pin-build");
const catalog = new Map();

async function builds(project, game, request) {
  if (!/^[\w-]+$/.test(project)) return [];
  const query = new URLSearchParams({loaders:'["fabric"]', game_versions:JSON.stringify([game]), include_changelog:"false"});
  const path = "project/" + project + "/version?" + query;
  if (!catalog.has(path)) catalog.set(path, request(path).catch(error => {
    catalog.delete(path);
    throw error;
  }));
  const versions = await catalog.get(path);
  return versions.flatMap(version => version.files.filter(file => file.filename.endsWith(".jar") &&
    file.url.startsWith("https://cdn.modrinth.com/")).map(file => ({version, file})));
}

function installedBuild(options, mod) {
  if (mod.hash) return options.find(({file}) => file.hashes.sha512 === mod.hash);
  const matches = options.filter(({version,file}) =>
    window.FS2ModCache.matchesInstalled(mod, {...version,files:[file]}));
  return matches.length === 1 ? matches[0] : undefined;
}

function pinFor(mod, game, {version, file}, note = "") {
  return {name:mod.name, project:mod.project, game, version:version.version_number, id:version.id,
    filename:file.filename, url:file.url, size:file.size,
    sha1:file.hashes.sha1, sha512:file.hashes.sha512, note};
}

export function releaseEditor({entries, releases, request, icon, dirty, refreshList}) {
  let pack = releases.find(r => r.state === "Recommended");
  let activeMod;
  let generation = 0;
  const testing = () => pack.state === "Testing";
  const pin = mod => pack.pins.find(item => item.project === mod.project);
  const mismatch = () => pack.pins.filter(item => item.game !== pack.game);
  const fields = ["version","loader","game","notes","date"];

  function rows() {
    const missing = pack.pins.filter(item => !entries.some(mod => mod.project === item.project));
    return [...entries, ...missing];
  }

  function summary() {
    const problems = mismatch().length;
    const message = testing() ? "Private test. Pick a build or exclude each mod, then record the date you tested the combination."
      : "Locked release. Duplicate it to change versions.";
    byId("release-state").textContent = pack.pins.length + " pinned · " +
      (problems ? problems + " need a build for " + pack.game + ". " : "") + message;
    byId("recommend").disabled = !pack.pins.length || !!problems;
  }

  function nextVersion(game) {
    let number = 1;
    while (releases.some(r => r !== pack && r.version === game + "-" + number)) number++;
    return game + "-" + number;
  }

  function show() {
    picker.replaceChildren(...releases.map(r => new Option("FS2 " + r.version + " · " + r.state, r.id)));
    picker.value = pack.id;
    for (const key of fields) byId("release-" + key).value = pack[key];
    byId("release-fields").disabled = !testing();
    byId("recommend").hidden = pack.state === "Recommended";
    byId("delete-pack").hidden = !testing();
    byId("recommend").textContent = testing() ? "Mark recommended" : "Restore as recommended";
    summary();
    select(rows().find(mod => mod.project === activeMod?.project) || rows()[0]);
    refreshList();
  }

  function describe(item) {
    byId("pin-file").textContent = item ? item.filename + (item.game !== pack.game ? " · Choose a compatible build" : "") : "Excluded from this release";
    const link = byId("changelog");
    link.hidden = !item;
    if (item) link.href = "https://modrinth.com/mod/" + item.project + "/version/" + item.id;
    byId("pin-note").value = item?.note || "";
    byId("pin-note").disabled = !item || !testing();
  }

  async function select(mod) {
    const token = ++generation;
    activeMod = mod;
    byId("pin-editor").hidden = !mod;
    if (!mod) return;
    byId("pin-title").replaceChildren(icon(mod.project),mod.name);
    const item = pin(mod);
    describe(item);
    choices.replaceChildren(new Option("Exclude from release", ""));
    if (item) choices.add(new Option(item.version + " · Minecraft " + item.game, item.sha512, false, true));
    choices.disabled = !testing();
    const installed = byId("pin-installed");
    installed.hidden = !testing();
    installed.disabled = true;
    choices.onchange = () => changeBuild(mod, null);
    if (!testing()) return;
    try {
      const options = await builds(mod.project, pack.game, request);
      if (generation !== token) return;
      choices.replaceChildren(new Option("Exclude from release", ""));
      for (const {version,file} of options) {
        const label = [version.version_number, version.version_type, version.date_published.slice(0,10),
          version.files.length > 1 && file.filename].filter(Boolean).join(" · ");
        choices.add(new Option(label,file.hashes.sha512));
      }
      if (item && !options.some(o => o.file.hashes.sha512 === item.sha512))
        choices.add(new Option(item.version + " · Minecraft " + item.game, item.sha512));
      choices.value = item?.sha512 || "";
      const match = installedBuild(options,mod);
      installed.disabled = !match;
      installed.onclick = () => changeBuild(mod,match);
      choices.onchange = () => {
        const choice = options.find(o => o.file.hashes.sha512 === choices.value);
        if (choice || !choices.value) changeBuild(mod,choice);
      };
      if (!options.length) byId("pin-file").textContent += " · No compatible Fabric builds";
    } catch {
      if (generation === token) byId("pin-file").textContent += " · Could not load builds. Select the mod to retry.";
    }
  }

  function changeBuild(mod, option) {
    const previous = pin(mod);
    pack.pins = pack.pins.filter(p => p.project !== mod.project);
    if (option) pack.pins.push(pinFor(mod,pack.game,option,previous?.note));
    dirty();
    summary();
    refreshList();
    select(mod);
  }

  byId("pin-note").oninput = event => {
    pin(activeMod).note = event.target.value;
    dirty();
  };
  for (const key of fields) {
    const input = byId("release-" + key);
    input.oninput = () => {
      if (key === "game" && pack.version === nextVersion(pack.game)) {
        pack.version = nextVersion(input.value);
        byId("release-version").value = pack.version;
        picker.selectedOptions[0].textContent = "FS2 " + pack.version + " · Testing";
      }
      pack[key] = input.value;
      if (key === "version") picker.selectedOptions[0].textContent = "FS2 " + pack.version + " · Testing";
      if (key === "game") {
        generation++;
        choices.disabled = byId("pin-installed").disabled = true;
        summary();
        refreshList();
      }
      dirty();
    };
    if (key === "game") input.onchange = () => select(activeMod);
  }
  picker.onchange = () => {
    pack = releases.find(r => r.id === picker.value);
    show();
  };

  function create(game, pins) {
    const loader = pack.loader;
    pack = {id:crypto.randomUUID(),version:"",game,loader,
      date:"",notes:"",state:"Testing",pins};
    pack.version = nextVersion(game);
    releases.unshift(pack);
    dirty();
    show();
  }

  byId("duplicate-pack").onclick = () => create(pack.game,structuredClone(pack.pins));
  byId("installed-pack").onclick = async () => {
    const game = byId("current").value.trim();
    const queue = entries.slice();
    const pins = [];
    const missed = [];
    byId("editor").inert = true;
    byId("release-state").textContent = "Matching installed versions…";
    async function worker() {
      while (queue.length) {
        const mod = queue.shift();
        try {
          const match = installedBuild(await builds(mod.project,game,request),mod);
          if (match) pins.push(pinFor(mod,game,match));
          else missed.push(mod.name);
        } catch { missed.push(mod.name); }
      }
    }
    try {
      await Promise.all(Array.from({length:4},worker));
      create(game,pins);
    } finally { byId("editor").inert = false; }
    if (missed.length) ui.alert("Choose builds manually for these excluded mods: " + missed.join(", "));
  };

  byId("recommend").onclick = async () => {
    if (!pack.date) return ui.alert("Enter the date you tested this combination.");
    if (![pack.version,pack.game,pack.loader].every(value => /^[\w][\w.+-]{0,63}$/.test(value)) ||
        releases.some(r => r !== pack && r.version === pack.version))
      return ui.alert("Enter a unique release version and valid Minecraft and Fabric Loader versions.");
    if (!await ui.confirm("Mark FS2 " + pack.version + " as tested and archive the previous recommendation? Save and publish to update the public tracker.", {ok:"Recommend"})) return;
    for (const r of releases) if (r.state === "Recommended") r.state = "Archived";
    pack.state = "Recommended";
    dirty();
    show();
  };
  byId("delete-pack").onclick = async () => {
    if (!testing() || !await ui.confirm("Delete this testing release?", {danger:true,ok:"Delete"})) return;
    releases.splice(releases.indexOf(pack),1);
    pack = releases.find(r => r.state === "Recommended");
    dirty();
    show();
  };

  return {releases, show, select, rows, get active() { return activeMod; },
    get open() { return !panel.hidden; },
    subtitle(mod) {
      const item = pin(mod);
      return item ? item.version + (item.game !== pack.game ? " · Needs review" : " · Pinned") : "Excluded";
    }
  };
}
