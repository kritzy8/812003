// Shared by the static tracker and the Node CMS.
(function () {
  const minute = 60000;
  const cooldown = 5 * minute;
  const retry = 15 * minute;

  function key(config, mod) {
    return JSON.stringify([config.current, config.target, mod.project, mod.installed, mod.hash || ""]);
  }

  function merge(config, ...sources) {
    const records = {};
    for (const mod of config.entries) {
      if (!mod.project) continue;
      const id = key(config, mod);
      for (const source of sources) {
        const record = source?.[id];
        if (!record || !Number.isFinite(record.attempt) || record.attempt > Date.now() + minute) continue;
        if (record.versions && !Array.isArray(record.versions)) continue;
        const prior = records[id];
        if (!prior || record.attempt > prior.attempt) records[id] = record;
      }
    }
    return records;
  }

  function due(config, record) {
    if (!record) return 0;
    return record.attempt + (record.failed ? retry : (config.interval || 60) * minute);
  }

  function status(config, records) {
    const mods = config.entries.filter(mod => mod.project);
    const rows = mods.map(mod => records[key(config, mod)]);
    const times = rows.map(row => row?.checked || 0);
    return {
      last: Math.max(0, ...times),
      next: rows.length ? Math.min(...rows.map(row => due(config, row))) : null,
      manual: Math.max(0, ...rows.map(row => row?.attempt || 0)) + cooldown,
      failed: mods.filter((mod, i) => rows[i]?.failed).map(mod => mod.name),
      missing: times.filter(time => !time).length
    };
  }

  function matchesInstalled(mod, version) {
    if (mod.hash) return version.files.some(file => file.hashes.sha512 === mod.hash);
    if (version.version_number === mod.installed) return true;
    return version.files.some(file => {
      const name = file.filename.replace(/\.jar$/i, "");
      const index = name.indexOf(mod.installed);
      if (index < 0) return false;
      const before = name[index - 1] || "";
      const after = name[index + mod.installed.length] || "";
      return !/[\d.]/.test(before) && !/[\d.]/.test(after);
    });
  }

  // Keep each channel's newest build and the installed build for comparison.
  function compact(versions, config, mod) {
    const seen = new Set();
    const results = [];
    versions.sort((a,b) => b.date_published.localeCompare(a.date_published));
    for (const version of versions) {
      const {id, version_number, version_type, date_published, files} = version;
      const game_versions = [config.current, config.target].filter(v => version.game_versions.includes(v));
      const channels = game_versions.map(v => v + "/" + version_type);
      if (channels.every(channel => seen.has(channel)) && !matchesInstalled(mod, version)) continue;
      channels.forEach(channel => seen.add(channel));
      results.push({id, version_number, version_type, date_published, game_versions,
        files: files.map(({filename, primary, url, hashes}) => ({filename, primary, url, hashes:{sha512:hashes.sha512}}))
      });
    }
    return results;
  }

  async function request(path, params) {
    const response = await fetch("https://api.modrinth.com/v2/" + path + "?" + new URLSearchParams(params), {
      signal: AbortSignal.timeout(15000),
      cache: "no-cache",
      headers: typeof window === "undefined" ? {"User-Agent":"FrozenServer2/ModTracker/1.0 (812003.xyz)"} : {}
    });
    if (!response.ok) throw Error("Modrinth " + response.status);
    const data = await response.json();
    if (!Array.isArray(data)) throw Error("Invalid Modrinth response");
    return data;
  }

  async function update(config, previous, force = false) {
    const records = merge(config, previous);
    const queue = config.entries.filter(mod => mod.project &&
      (force || due(config, records[key(config, mod)]) <= Date.now()));
    if (!queue.length) return records;
    const icons = new Map();
    const metadata = request("projects", {ids:JSON.stringify(queue.map(mod => mod.project))}).then(projects => {
      for (const project of projects) {
        if (!project.icon_url?.startsWith("https://cdn.modrinth.com/")) continue;
        icons.set(project.id, project.icon_url);
        icons.set(project.slug, project.icon_url);
      }
    }).catch(() => {}); // A missing icon should not invalidate release data.
    async function worker() {
      while (queue.length) {
        const mod = queue.shift();
        const id = key(config, mod);
        const old = records[id];
        try {
          const data = await request("project/" + encodeURIComponent(mod.project) + "/version", {
            loaders:'["fabric"]', game_versions:JSON.stringify([config.current, config.target]), include_changelog:"false"
          });
          const versions = compact(data, config, mod);
          const checked = Date.now();
          records[id] = {versions, icon:old?.icon, checked, attempt:checked};
        } catch {
          records[id] = {...old, failed:true, attempt:Date.now()};
        }
      }
    }
    await Promise.all([metadata, ...Array.from({length:5}, worker)]);
    for (const mod of config.entries) {
      if (icons.has(mod.project)) records[key(config, mod)].icon = icons.get(mod.project);
    }
    return records;
  }

  const api = {key, merge, status, update, matchesInstalled};
  if (typeof module !== "undefined") module.exports = api;
  else window.FS2ModCache = api;
})();
