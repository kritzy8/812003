      const $ = (id) => document.getElementById(id);
      const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
      let DEPTS = {}, DEPT_SHORT = {}, BRANCH_NAME = {};
      const loadDepts = async () => { const d = await api("departments"); DEPTS = Object.fromEntries(d.entries.map((e) => [e.key, e.name || e.en])); DEPT_SHORT = Object.fromEntries(d.entries.map((e) => [e.key, e.short || e.abbr])); BRANCH_NAME = Object.fromEntries(d.branches.map((x) => [x.id, x.en])); return d; };
      const LAW_TYPES = { constitution: "Constitution", organic: "Organic law", act: "Act", code: "Code", decree: "Decree", other: "Other" };
      const STATUS = { current: "In force", replaced: "Replaced", decree: "Decree" };
      const flagImg = (city) => `<img class="flag" src="/frozenserver2/img/flag/${String(city).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.webp" alt="" width="24" height="16">`;
      const cityTh = (c) => ((state.data.cities || []).find((x) => x.name === c) || {}).th || c;
      const chip = (cls, attrs, text) => `<span class="${cls}" ${attrs}>${esc(text)}</span>`;

      const SETS = {
        announcements: {
          label: "announcement", page: "/frozenserver2/announcements.html", fields: [
            { k: "d", label: "Date", type: "date", half: true },
            { k: "fs2", label: "FS2 date", type: "text", opt: true, ph: "15.06.0005", half: true },
            { k: "by", label: "Issued by", type: "select", get options() { return DEPTS; } },
            { k: "th", label: "Title (Thai)", type: "textarea", lang: "th" },
            { k: "en", label: "Title (English)", type: "textarea" },
            { k: "file", label: "Google Drive file", type: "text", ph: "Paste the share link or the file id", hint: "Open the PDF in Google Drive, press Share, and copy the link. Anyone with the link must be able to view it." },
          ],
          blank: () => ({ d: today(), fs2: "", by: "fed", th: "", en: "", file: "" }),
          title: (e) => e.th || e.en || "Untitled", sub: (e) => [esc(fmt(e.d)), chip("dept", `style="--c: var(--d-${esc(e.by)})" title="${esc(DEPTS[e.by] || "")}"`, DEPT_SHORT[e.by] || e.by)],
          sort: (a, b) => (a.d < b.d ? 1 : -1),
        },
        laws: {
          label: "law", page: "/frozenserver2/laws.html", fields: [
            { k: "d", label: "Date in force", type: "date", half: true },
            { k: "fs2", label: "FS2 date", type: "text", opt: true, ph: "15.06.0005", half: true },
            { k: "type", label: "Type", type: "select", options: LAW_TYPES, half: true },
            { k: "family", label: "Law key", type: "text", ph: "penal", half: true, hint: "Short name that groups all versions of one law, like const, penal, tax, land. Use an existing key to add a new amendment." },
            { k: "ver", label: "Version", type: "text", ph: "am3", half: true, hint: "orig for the first version, then am1, am2, and so on." },
            { k: "th", label: "Name (Thai)", type: "textarea", lang: "th" },
            { k: "en", label: "Name (English)", type: "textarea" },
            { k: "file", label: "Google Drive file", type: "text", ph: "Paste the share link or the file id" },
          ],
          blank: () => ({ d: today(), fs2: "", type: "act", family: "", ver: "orig", th: "", en: "", file: "" }),
          title: (e) => e.th || e.en || "Untitled", sub: (e) => [esc(fmt(e.d)), chip("dept", "", LAW_TYPES[e.type] || e.type), e.status ? chip("status-chip", `data-s="${esc(e.status)}"`, STATUS[e.status] || e.status) : ""],
          sort: (a, b) => (a.d < b.d ? 1 : -1),
          note: "The status (in force or replaced) is worked out by itself: the newest version of each law is in force.",
        },
        addresses: {
          label: "address", page: "/frozenserver2/addresses.html", fields: [
            { k: "city", label: "City", type: "select", dynamic: "cities", half: true },
            { k: "no", label: "Number", type: "text", ph: "12", half: true },
            { k: "streetTh", label: "Street (Thai)", type: "text", lang: "th", half: true },
            { k: "street", label: "Street (English)", type: "text", half: true },
            { k: "nameTh", label: "Name (Thai)", type: "text", lang: "th", half: true },
            { k: "name", label: "Name (English)", type: "text", half: true },
            { k: "ownerTh", label: "Owner (Thai)", type: "text", lang: "th", half: true },
            { k: "owner", label: "Owner (English)", type: "text", half: true },
            { k: "xyz", type: "xyz" },
          ],
          blank: () => ({ city: (state.data.cities[0] || {}).name || "", no: "", street: "", streetTh: "", name: "", nameTh: "", owner: "", ownerTh: "" }),
          title: (e) => `${e.no}, ${e.streetTh || e.street} · ${e.nameTh || e.name}`, flag: true, sub: (e) => [flagImg(e.city) + esc(cityTh(e.city)), `<i class="fa-solid fa-location-dot loc ${e.x !== undefined ? "loc-yes" : "loc-no"}" title="${e.x !== undefined ? "Has a location" : "No location yet"}" aria-label="${e.x !== undefined ? "Has a location" : "No location yet"}"></i>`],
          sort: null, filterCity: true,
        },
        departments: {
          label: "department", page: "/frozenserver2/index.html#government", fields: [
            { k: "en", label: "Name (English)", type: "text" },
            { k: "th", label: "Name (Thai)", type: "text", lang: "th", hint: "The small line under the name on the site. It can carry a short note too." },
            { k: "name", label: "Name used on Announcements", type: "text", opt: true, hint: "Leave empty to use the English name. Use it when the name differs, like Federal Government for the President." },
            { k: "abbr", label: "Abbreviation", type: "text", ph: "FS2DoD", half: true },
            { k: "short", label: "Short form", type: "text", opt: true, ph: "DoD", half: true, hint: "Shown on the small tags in the admin lists." },
            { k: "key", label: "Key", type: "text", ph: "dod", half: true, hint: "Short id that announcements use. Keep it lowercase, and do not change it after announcements use it." },
            { k: "branch", label: "Branch", type: "select", get options() { return BRANCH_NAME; }, half: true },
            { k: "color", label: "Color", type: "color", half: true },
            { k: "colorDark", label: "Color in dark mode", type: "color", opt: true, half: true, hint: "Only if the normal color is too dark on the dark theme." },
            { k: "logo", type: "logo" },
          ],
          blank: () => ({ key: "", en: "", name: "", th: "", abbr: "", short: "", logo: "", branch: "exec", color: "#56ccff" }),
          title: (e) => e.en || "New department",
          sub: (e) => [chip("dept", `style="--c: ${esc(e.color)}"`, e.abbr || e.key || "?"), esc(BRANCH_NAME[e.branch] || e.branch)],
          sort: null, note: "Departments and courts appear on the home page strip, the Government page, and the Announcements filters.",
        },
        wiki: {
          label: "article", page: "/frozenserver2/wiki.html", custom: true,
          blank: () => ({ id: "", th: "", en: "", cats: [(state.data.categories[0] || {}).id].filter(Boolean), aliases: [], seealso: [], links: [], notice: "", summary: "", hero: "", infobox: { images: [], rows: [] }, body: "" }),
          title: (e) => e.th || e.en || "New article",
          sub: (e) => [esc(e.updated ? fmt(e.updated) : "new"), chip("dept", "", (((state.data.categories || []).find((c) => c.id === (e.cats || [])[0])) || {}).en || "?")],
          sort: (a, b) => ((a.updated || "9") < (b.updated || "9") ? 1 : -1),
        },
        elections: { label: "election", page: "/frozenserver2/elections.html", custom: true },
      };

      const state = { tab: "announcements", data: null, sel: -1, dirty: false, fresh: new Set(), q: "", city: "" };
      let uid = 1;
      function today() { return new Date().toISOString().slice(0, 10); }
      function fmt(d) { return window.FS2 ? window.FS2.fmt(d) : d; }

      async function api(name) { return (await workspaceFetch("/frozenserver2/_admin/api/set?name=" + name, { cache: "no-store" })).json(); }
      async function post(url, body, raw) {
        const r = await workspaceFetch(url, { method: "POST", headers: { "X-Admin": "1", ...(raw ? {} : { "Content-Type": "application/json" }) }, body: raw || JSON.stringify(body) });
        let j; try { j = await r.json(); } catch { j = { ok: false, errors: ["The admin did not answer. Is it still running?"] }; }
        return j;
      }
      function banner(el, kind, html) { el.innerHTML = html ? `<div class="banner" data-kind="${kind}">${html}</div>` : ""; }
      function savedMsg(r, where) {
        if (!r.ok) return banner(where, "error", `<b>Not saved.</b><ul>${(r.errors || ["Unknown error"]).map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`);
        banner(where, "ok", "Draft saved. Preview before publishing.");
      }

      /* ---------- tabs ---------- */
      document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
      async function switchTab(tab) {
        if (state.dirty && !(await ui.confirm("The changes you have not saved will be lost.", { title: "Leave without saving?", ok: "Leave", cancel: "Stay", danger: true }))) return;
        state.tab = tab; state.sel = -1; state.dirty = false; state.fresh = new Set(); state.q = ""; state.city = "";
        $("q").value = "";
        document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-current", String(b.dataset.tab === tab)));
        location.hash = tab;
        banner($("msg"), "", "");
        if (tab === "maps") { $("editor").hidden = true; $("mapsview").hidden = false; $("openpage").href = "/frozenserver2/map.html"; return loadMaps(); }
        $("mapsview").hidden = true; $("editor").hidden = false;
        $("openpage").href = SETS[tab].page;
        if (tab === "announcements" || tab === "departments") await loadDepts();
        state.data = await loadSet(tab);
        $("newlabel").textContent = "New " + SETS[tab].label;
        $("fcity").hidden = !SETS[tab].filterCity;
        if (SETS[tab].filterCity) $("fcity").innerHTML = `<option value="">All cities</option>` + state.data.cities.map((c) => `<option>${esc(c.name)}</option>`).join("");
        $("q").placeholder = "Search " + SETS[tab].label + "s";
        renderList(); renderEdit(); updateState();
      }

      async function loadSet(name) {
        const d = await api(name);
        if (name === "wiki") d.entries = d.articles;          // the list on the left works on "entries"
        d.entries.forEach((e) => (e._k = uid++));
        return d;
      }
      function updateState() { $("state").innerHTML = state.dirty ? "<b>Unsaved changes</b>" : "All changes saved"; }
      function dirty() { state.dirty = true; updateState(); }

      /* ---------- list ---------- */
      function itemText(e) {
        const s = SETS[state.tab];
        if (state.tab === "elections") return `Election ${e.no} ${e.d} ${(e.results || []).map((r) => r.name).join(" ")}`;
        return [s.title(e), ...Object.values(e).filter((v) => typeof v === "string")].join(" ").toLowerCase();
      }
      function renderList() {
        const s = SETS[state.tab];
        const q = state.q.trim().toLowerCase();
        let rows = state.data.entries.map((e, i) => ({ e, i }));
        if (state.city) rows = rows.filter((r) => r.e.city === state.city);
        if (q) rows = rows.filter((r) => itemText(r.e).toLowerCase().includes(q));
        if (s.sort) rows.sort((a, b) => s.sort(a.e, b.e));
        if (state.tab === "elections") rows.sort((a, b) => b.e.no - a.e.no);
        $("count").textContent = `${rows.length} of ${state.data.entries.length}`;
        $("items").innerHTML = rows.length
          ? rows.map(({ e, i }) => {
              const title = state.tab === "elections" ? `Election ${e.no}` : s.title(e);
              const sub = state.tab === "elections" ? [esc(fmt(e.d)), esc(`${(e.results || []).length} candidates`)] : s.sub(e);
              return `<li><button type="button" data-i="${i}" aria-current="${i === state.sel}"><span class="sub">${sub.filter(Boolean).map((x) => `<span>${x}</span>`).join("")}${state.fresh.has(e._k) ? '<span class="new">NEW</span>' : ""}</span><span class="ttl">${esc(title)}</span></button></li>`;
            }).join("")
          : `<li class="empty">Nothing matches.</li>`;
      }
      $("items").addEventListener("click", (ev) => {
        const b = ev.target.closest("button[data-i]"); if (!b) return;
        state.sel = Number(b.dataset.i); renderList(); renderEdit();
      });
      $("q").addEventListener("input", (e) => { state.q = e.target.value; renderList(); });
      $("fcity").addEventListener("change", (e) => { state.city = e.target.value; renderList(); });

      /* ---------- edit form ---------- */
      function cur() { return state.sel >= 0 ? state.data.entries[state.sel] : null; }
      function renderEdit() {
        const s = SETS[state.tab], e = cur();
        $("dup").hidden = $("del").hidden = !e;
        $("edit").classList.toggle("wide", state.tab === "wiki");
        if (!e) { $("edit").innerHTML = `<div class="none">Pick an item on the left, or press <b>New ${s.label}</b>.</div>` + (state.tab === "wiki" ? `<div style="padding:0 32px 40px">${wikiHowTo(true, true)}</div>` : ""); return; }
        if (state.tab === "elections") return renderElection(e);
        if (state.tab === "wiki") return renderWikiEdit(e);
        const parts = [`<h2>${esc(s.label)}</h2>`];
        if (s.note) parts.push(`<p class="hint">${esc(s.note)}</p>`);
        let half = [];
        const flush = () => { if (half.length) { parts.push(`<div class="grid2">${half.join("")}</div>`); half = []; } };
        s.fields.forEach((f) => {
          const html = fieldHTML(f, e);
          if (f.half) { half.push(html); if (half.length === 2) flush(); } else { flush(); parts.push(html); }
        });
        flush();
        if (state.tab === "addresses") parts.push(`<details><summary style="cursor:pointer;font-weight:700">Cities</summary><div class="card2" style="margin-top:10px">${cityEditor()}</div></details>`);
        if (state.tab === "laws" && e.status) parts.push(`<p class="hint">Status now: <span class="status">${esc(e.status === "current" ? "In force" : e.status === "decree" ? "Decree" : "Replaced")}</span> (updates after saving)</p>`);
        $("edit").innerHTML = parts.join("");
        $("edit").querySelectorAll("[data-k]").forEach((el) => el.addEventListener("input", onField));
        $("edit").querySelectorAll("[data-clear]").forEach((b) => b.addEventListener("click", () => { delete e[b.dataset.clear]; dirty(); renderEdit(); }));
        const lf = $("logofile");
        if (lf) lf.addEventListener("change", async () => {
          const f = lf.files[0]; if (!f) return;
          const key = e.key || e.abbr || e.en;
          if (!key) { lf.value = ""; return banner($("msg"), "error", "Fill in the key first, then choose the logo."); }
          const ext = (f.name.split(".").pop() || "").toLowerCase();
          const r = await post(`/frozenserver2/_admin/api/dept-logo?name=${encodeURIComponent(String(key).toLowerCase().replace(/[^a-z0-9]/g, ""))}&ext=${ext}`, null, f);
          if (!r.ok) return savedMsg(r, $("msg"));
          e.logo = r.img; dirty(); banner($("msg"), "ok", `Logo copied to <code>${esc(r.img)}</code>. Save the draft to include it.`); renderEdit();
        });
        bindCities();
      }
      function fieldHTML(f, e) {
        if (f.type === "xyz") {
          return `<fieldset class="field"><label>Location in the world <span class="opt">optional, X, Y, and Z together</span></label><div class="grid3">${["x", "y", "z"].map((k) => `<input type="number" step="1" data-k="${k}" placeholder="${k.toUpperCase()}" aria-label="${k.toUpperCase()}" value="${e[k] ?? ""}" />`).join("")}</div><span class="hint">Stand at the front door and press F3. This puts a pin on the map page.</span></fieldset>`;
        }
        if (f.type === "logo") {
          return `<div class="field"><label>Logo</label><div style="display:flex;gap:14px;align-items:center"><img id="logoprev" src="${e.logo ? "/frozenserver2/" + esc(e.logo) + "?v=" + Date.now() : ""}" alt="" width="48" height="48" style="object-fit:contain;border:1px solid var(--line-2);border-radius:6px;background:var(--surface)" /><input type="file" id="logofile" accept=".png,.webp,.jpg,.jpeg,image/*" /></div><span class="hint">A square picture, 200 × 200 px or larger. It is copied to <code>img/dept/</code> as soon as you choose it.</span></div>`;
        }
        if (f.type === "color") {
          const on = !!e[f.k];
          return `<div class="field"><label for="f-${f.k}">${esc(f.label)}${f.opt ? '<span class="opt">optional</span>' : ""}</label><div style="display:flex;gap:10px;align-items:center"><input id="f-${f.k}" data-k="${f.k}" type="color" value="${esc(e[f.k] || e.color || "#56ccff")}" ${f.opt && !on ? 'style="opacity:.35"' : ""} />${f.opt ? `<button type="button" class="btn sm" data-clear="${f.k}">${on ? "Use the normal color" : "Not set"}</button>` : `<code>${esc(e[f.k] || "")}</code>`}</div>${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ""}</div>`;
        }
        const id = "f-" + f.k, v = e[f.k] ?? "";
        let ctl;
        if (f.type === "select") {
          const opts = f.dynamic ? Object.fromEntries(state.data[f.dynamic].map((c) => [c.name, c.name])) : f.options;
          ctl = `<select id="${id}" data-k="${f.k}">${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
        } else if (f.type === "textarea") ctl = `<textarea id="${id}" data-k="${f.k}" rows="2" ${f.lang ? `lang="${f.lang}"` : ""}>${esc(v)}</textarea>`;
        else ctl = `<input id="${id}" data-k="${f.k}" type="${f.type}" value="${esc(v)}" ${f.ph ? `placeholder="${esc(f.ph)}"` : ""} ${f.lang ? `lang="${f.lang}"` : ""} autocomplete="off" />`;
        return `<div class="field"><label for="${id}">${esc(f.label)}${f.opt ? '<span class="opt">optional</span>' : ""}</label>${ctl}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ""}</div>`;
      }
      function onField(ev) {
        const e = cur(), k = ev.target.dataset.k;
        let v = ev.target.value;
        if (["x", "y", "z"].includes(k)) { if (v === "") delete e[k]; else e[k] = Number(v); } else e[k] = v;
        if (state.tab === "announcements" || state.tab === "laws") if (k === "file") { const m = /\/d\/([\w-]{20,})/.exec(v); if (m) { e.file = m[1]; ev.target.value = m[1]; } }
        dirty();
        const b = $("items").querySelector(`[aria-current="true"] .ttl`);
        if (b) b.textContent = SETS[state.tab].title(e);
      }

      /* ---------- cities (addresses) ---------- */
      function cityEditor() {
        return `<div class="hint">Add a city here, then pick it in the City list above. Thai names show on the Thai side of the page.</div>
          <div class="grid2"><div class="field"><label for="nc-en">City name (English)</label><input type="text" id="nc-en" /></div><div class="field"><label for="nc-th">City name (Thai)</label><input type="text" id="nc-th" lang="th" /></div></div>
          <div><button type="button" class="btn" id="nc-add"><i class="fa-solid fa-plus" aria-hidden="true"></i> Add city</button></div>
          <div class="hint">Current cities: ${state.data.cities.map((c) => esc(c.name)).join(", ")}</div>`;
      }
      function bindCities() {
        const b = $("nc-add"); if (!b) return;
        b.addEventListener("click", () => {
          const en = $("nc-en").value.trim(), th = $("nc-th").value.trim();
          if (!en || !th) return banner($("msg"), "error", "Give the city an English and a Thai name.");
          if (state.data.cities.some((c) => c.name === en)) return banner($("msg"), "error", "That city already exists.");
          state.data.cities.push({ name: en, th });
          $("fcity").innerHTML = `<option value="">All cities</option>` + state.data.cities.map((c) => `<option>${esc(c.name)}</option>`).join("");
          banner($("msg"), "ok", `City added. Choose it in the City list, then <b>Save draft</b>.`);
          dirty(); renderEdit();
        });
      }

      /* ---------- elections ---------- */
      function renderElection(e) {
        const colors = state.data.candidates;
        const rows = (e.results || []).map((r, i) => `<div class="rrow" data-r="${i}">
            <input type="text" data-rk="name" list="cand" value="${esc(r.name)}" placeholder="Candidate name" aria-label="Candidate name" />
            <input type="number" min="0" step="1" data-rk="votes" value="${r.votes ?? ""}" placeholder="Votes" aria-label="Votes" />
            <input type="color" data-rk="color" value="${colors[r.name] || "#bababa"}" aria-label="Color of ${esc(r.name)}" />
            <button type="button" class="btn rm" data-rm="${i}" aria-label="Remove ${esc(r.name)}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
          </div>`).join("");
        $("edit").innerHTML = `<h2>Election</h2>
          <div class="grid3">
            <div class="field"><label for="e-no">Number</label><input id="e-no" type="number" min="1" step="1" data-k="no" value="${e.no ?? ""}" /></div>
            <div class="field"><label for="e-year">FS2 year</label><input id="e-year" type="number" min="0" step="1" data-k="year" value="${e.year ?? ""}" /></div>
            <div class="field"><label for="e-d">Election day</label><input id="e-d" type="date" data-k="d" value="${esc(e.d)}" /></div>
          </div>
          <div class="field"><label for="e-fs2">FS2 date <span class="opt">optional</span></label><input id="e-fs2" type="text" data-k="fs2" placeholder="06.12.0001" value="${esc(e.fs2)}" /></div>
          <h3>Results</h3>
          <p class="hint">One row per candidate. The color is used for that person in every election chart. Choosing a name that exists already fills its color.</p>
          <datalist id="cand">${Object.keys(colors).map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist>
          <div style="display:grid;gap:8px">${rows}</div>
          <div><button type="button" class="btn" id="addrow"><i class="fa-solid fa-plus" aria-hidden="true"></i> Add candidate</button></div>`;
        $("edit").querySelectorAll("[data-k]").forEach((el) => el.addEventListener("input", (ev) => {
          const k = ev.target.dataset.k, v = ev.target.value;
          e[k] = ["no", "year"].includes(k) ? (v === "" ? "" : Number(v)) : v; dirty();
        }));
        $("edit").querySelectorAll(".rrow").forEach((row) => {
          const i = Number(row.dataset.r), r = e.results[i];
          row.addEventListener("input", (ev) => {
            const k = ev.target.dataset.rk;
            if (k === "name") { r.name = ev.target.value; if (colors[r.name]) row.querySelector('[data-rk="color"]').value = colors[r.name]; }
            else if (k === "votes") r.votes = ev.target.value === "" ? "" : Number(ev.target.value);
            else if (k === "color") { colors[r.name || ""] = ev.target.value; }
            dirty();
          });
          row.querySelector("[data-rm]").addEventListener("click", () => { e.results.splice(i, 1); dirty(); renderElection(e); });
        });
        $("addrow").addEventListener("click", () => { e.results.push({ name: "", votes: 0 }); dirty(); renderElection(e); });
      }

      /* ---------- new / duplicate / delete / save ---------- */
      $("new").addEventListener("click", () => {
        const s = SETS[state.tab];
        let e;
        if (state.tab === "elections") {
          const last = [...state.data.entries].sort((a, b) => b.no - a.no)[0];
          e = { no: (last ? last.no : 0) + 1, year: last ? last.year + 1 : 0, d: today(), fs2: "", results: [{ name: "", votes: 0 }] };
        } else e = s.blank();
        e._k = uid++;
        state.data.entries.unshift(e); state.fresh.add(e._k); state.sel = 0; state.q = ""; $("q").value = ""; state.city = ""; $("fcity").value = "";
        dirty(); renderList(); renderEdit();
        const first = $("edit").querySelector("input, textarea, select"); if (first) first.focus();
      });
      $("dup").addEventListener("click", () => {
        const e = JSON.parse(JSON.stringify(cur())); e._k = uid++; delete e.id; delete e.status;
        if (state.tab === "laws") e.ver = "";
        if (state.tab === "departments") { e.key = ""; e.logo = ""; }
        if (state.tab === "elections") { e.no += 1; e.year += 1; e.results.forEach((r) => (r.votes = 0)); }
        state.data.entries.unshift(e); state.fresh.add(e._k); state.sel = 0; dirty(); renderList(); renderEdit();
      });
      $("del").addEventListener("click", async () => {
        const e = cur(); if (!e) return;
        if (!(await ui.confirm("It leaves the website after you publish. A backup is kept.", { title: "Delete this " + SETS[state.tab].label + "?", ok: "Delete", danger: true }))) return;
        state.data.entries.splice(state.sel, 1); state.sel = -1; dirty(); renderList(); renderEdit();
      });
      $("save").addEventListener("click", async () => {
        const btn = $("save"); btn.disabled = true;
        const data = JSON.parse(JSON.stringify(state.data));
        if (state.tab === "wiki") { data.articles = data.entries; delete data.entries; data.articles.forEach((e) => delete e._k); } else data.entries.forEach((e) => delete e._k);
        const r = await post("/frozenserver2/_admin/api/set", { name: state.tab, data });
        btn.disabled = false;
        savedMsg(r, $("msg"));
        if (r.ok) { state.dirty = false; state.fresh = new Set(); const keep = state.sel; const n = state.tab; state.data = await loadSet(n); state.sel = Math.min(keep, state.data.entries.length - 1); if (n === "elections" || SETS[n].sort) state.sel = -1; renderList(); renderEdit(); updateState(); }
      });
      window.addEventListener("keydown", (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === "s" && state.tab !== "maps") { ev.preventDefault(); $("save").click(); } });
      window.addEventListener("beforeunload", (ev) => { if (state.dirty && !ui.leaving) { ev.preventDefault(); ev.returnValue = ""; } });
      ui.guard(() => state.dirty);


      /* ---------- wiki articles ---------- */
      async function uploadPic(file, hint) {
        const ext = (file.name.split(".").pop() || "").toLowerCase();
        const base = (hint || file.name.replace(/\.[^.]+$/, "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "picture";
        const r = await post(`/frozenserver2/_admin/api/wiki-image?name=${encodeURIComponent(base)}&ext=${ext}`, null, file);
        if (!r.ok) { savedMsg(r, $("msg")); return null; }
        banner($("msg"), "ok", `Picture copied to <code>${esc(r.img)}</code>${r.note ? " " + esc(r.note) : ""}. Save the draft to include it.`);
        return r.img;
      }
      const pickFile = (accept) => new Promise((resolve) => { const i = document.createElement("input"); i.type = "file"; i.accept = accept || "image/*"; i.onchange = () => resolve(i.files[0] || null); i.click(); });

      /* ---------- wiki how-to (shown at the top of the wiki tab) ---------- */
      const WIKI_TEMPLATES = {
        general: { label: "General article", body: "**ชื่อเรื่อง** (English name) คือ … ประโยคแรกบอกว่าเรื่องนี้คืออะไร และสำคัญอย่างไร^[ที่มาของข้อมูล]\n\n## ประวัติ\n\nเล่าตามลำดับเวลา ใส่วันที่แบบ 3 พฤษภาคม 2023\n\n## รายละเอียด\n\n- ข้อมูลข้อที่ 1\n- ข้อมูลข้อที่ 2\n\n## ดูเพิ่ม\n\n:::hat บทความหลัก: [[frozen-server-2|Frozen Server 2]]" },
        place: { label: "City or place", body: "**ชื่อเมือง** (English name) เป็นเมืองใน … ตั้งอยู่ …\n\n## ประวัติ\n\nก่อตั้งเมื่อ …\n\n## ภูมิศาสตร์\n\nอยู่ทาง … ของโลก ติดกับ …\n\n## สถานที่สำคัญ\n\n| ลำดับ | สถานที่ | ถนน | พิกัด (X, Z) |\n| --- | --- | --- | --- |\n| 1 | ชื่อสถานที่ | ชื่อถนน | (0, 0) |\n\n## การคมนาคม\n\nสถานีรถไฟที่ให้บริการ …" },
        org: { label: "Department or organization", body: "**ชื่อหน่วยงาน** (English name, ตัวย่อ **XX**) เป็นหน่วยงานฝ่าย… ของรัฐบาลกลาง ทำหน้าที่ …\n\n## ที่มา\n\nก่อตั้งเมื่อ … ตาม [[law-const|รัฐธรรมนูญแห่ง Frozen Server 2]]\n\n## หน้าที่\n\n- หน้าที่ข้อที่ 1\n- หน้าที่ข้อที่ 2\n\n## ที่ทำการ\n\nตั้งอยู่ที่ …\n\n## ตราสัญลักษณ์และสี\n\nตราเป็นรูป … สี #RRGGBB" },
        law: { label: "Law", body: "**ชื่อเต็มของกฎหมาย** (English name) ประกาศใช้เมื่อ … เพื่อ …^[[เอกสารฉบับจริง](https://drive.google.com/…): ชื่อเต็มของกฎหมาย]\n\n## สาระสำคัญ\n\n- **ม.1–2** …\n- **ม.3** …\n\n## สิ่งที่เปลี่ยนจากฉบับก่อน\n\n- **เพิ่มใหม่:** …\n- **ตัดออก:** …\n\n## ข้อวิพากษ์วิจารณ์\n\n:::note\nข้อสังเกตด้านล่างเป็นการวิเคราะห์เชิงเนื้อหาของตัวบทโดยผู้เขียนวิกิ ไม่ใช่จุดยืนอย่างเป็นทางการของรัฐบาล\n:::\n\n- …" },
        event: { label: "Event (election, ceremony…)", body: "**ชื่อเหตุการณ์** จัดขึ้นเมื่อ … (DD.MM.YYYY ตามปฏิทิน FS2)\n\n## ที่มา\n\nเหตุการณ์นี้เกิดขึ้นเพราะ …\n\n## ผล\n\n| ผู้สมัคร | คะแนน |\n| --- | --- |\n| ชื่อ | 0 (0%) |\n\n## หลังเหตุการณ์\n\n…" },
        rail: { label: "Rail line", body: "**ชื่อสาย** (English name) เป็นรถไฟฟ้าสาย… ของ [[fmrt|รถไฟฟ้า FMRT]] เปิดให้บริการเมื่อ …\n\n## ประวัติ\n\n…\n\n## เส้นทางและสถานี\n\n| รหัส | สถานี | เปลี่ยนสาย | เปิดเมื่อ |\n| --- | --- | --- | --- |\n| XX01 | ชื่อสถานีภาษาไทย | – | … |\n\n## โครงสร้างพื้นฐาน\n\n…\n\n## สถาปัตยกรรม\n\n…" },
      };
      function wikiHowTo(open, noArticle) {
        const row = (code, what) => `<tr><td><code>${esc(code)}</code></td><td>${what}</td></tr>`;
        return `<details class="card2 how" id="w-how"${open ? " open" : ""}><summary style="font-size:17px">How to write and edit a wiki article (step by step)</summary>
          <p class="hint">Save a draft and check the preview. Publish when the changes are ready.</p>
          <ol>
            <li><b>Open the admin.</b> Open the <b>Wiki</b> tab. The list on the left has every article, newest change first. Use the search box to find one.</li>
            <li><b>Pick an article, or press New article.</b> To start from an existing page with the same layout, pick it and press <b>Duplicate</b> at the bottom, then change the titles and the web name.</li>
            <li><b>Titles.</b> <i>Title (Thai)</i> is the big title on the page and is required. <i>Title (English)</i> is the small line under it and the name in the "Cite" box.</li>
            <li><b>Web name</b> (the <code>?a=</code> part of the link). Lowercase English letters, numbers and dashes only, like <code>city-hanyang</code>. Leave it empty on a new article and it is made from the English title. Follow the existing patterns: <code>city-…</code>, <code>dept-…</code>, <code>law-…</code>, <code>fmrt-…</code>, <code>station-…</code>, <code>election-…</code>.</li>
            <li><b>Categories.</b> Tick at least one. They decide where the article is listed and which row of the box at the bottom of every page it joins.</li>
            <li><b>Short summary.</b> One or two Thai sentences. It shows on cards, in search results and in the hover preview, so it should make sense on its own.</li>
            <li><b>Other names</b> (optional). Spellings and short names, separated by commas. Searching for or linking to any of them opens this article, like a Wikipedia redirect.</li>
            <li><b>Info box</b> (optional): the card on the right. Add pictures (flag, emblem, logo, photo) and rows of facts. A label that starts with <code>#</code> and has no value is a section header, like <code># ภาพรวม</code>. Values can hold links: <code>[[city-hanyang|ฮันยาง]]</code>. Tick <b>Full-width pictures</b> for photos so each one is shown large, one under another.</li>
            <li><b>Text.</b> Write in the big box, or start from a template below. The preview on the right shows exactly how the page will look. Use the buttons above the box for headings, lists, notes, footnotes, links and pictures.</li>
            <li><b>Pictures.</b> Press <b>Picture</b>, choose a file, type a caption. It is made smaller (WebP) and copied into <code>img/wiki/</code>. Pictures on lines right after each other become a gallery. Add <code>{right}</code> after a picture to float it small on the right.</li>
            <li><b>See also and outside links</b> (optional). Tick related articles. Outside links are pages outside the wiki, like a Facebook post.</li>
            <li><b>Save draft.</b> The admin checks the article (see the warnings below). If something is wrong it says what, and nothing is saved. Review the saved draft in Preview, then publish when ready.</li>
            <li><b>Check the page.</b> Press <b>Preview page</b> at the top. Look for red links, pictures that do not load, and tables that are too wide.</li>

          </ol>

          <details><summary>What to type, and what you get</summary>
            <table class="mt" style="margin-top:8px">
              <thead><tr><th>Type this</th><th>You get</th></tr></thead>
              <tbody>
                ${row("## Heading", "A section heading. It is numbered in the contents list. Start at ## (# is the title).")}
                ${row("### Smaller heading", "A subsection. #### is one level smaller still.")}
                ${row("**bold**   *italic*", "<b>bold</b> and <i>italic</i>. Bold the article's name in the first sentence.")}
                ${row("`code`", "Text shown exactly as typed. Nothing inside it is formatted.")}
                ${row("[[city-hanyang]]", "A link to another article, showing its Thai title.")}
                ${row("[[city-hanyang|ฮันยาง]]", "A link to another article with your own words. Readers see a preview when they hover it.")}
                ${row("[ข่าว](news.html)  [Facebook](https://…)", "A link to another page of the site, or to anywhere on the web (opens in a new tab).")}
                ${row("- item", "A bullet list. Every line that starts with - is one item.")}
                ${row("1. item", "A numbered list.")}
                ${row("> words", "A quote.")}
                ${row("text^[where it comes from]", "A footnote: a small [1] in the text, and the note listed under References. The note can hold links.")}
                ${row(":::note  …  :::", "A highlighted box. Also :::warning (amber edge) and :::tip (green edge). Put ::: alone on the closing line.")}
                ${row(":::hat Main article: [[web-name]]", "A small italic line under a heading, like Wikipedia's hatnotes.")}
                ${row("![caption](img/wiki/file.webp)", "A picture with a caption. Add {right} or {left} after it to float it small.")}
                ${row("| A | B |  then  | --- | --- |", "A table. The first line is the header, the second line must be dashes, then one line per row.")}
                ${row("---", "A divider line.")}
              </tbody>
            </table>
          </details>

          <details><summary>Templates: start a new article with the usual sections</summary>
            <p class="hint" style="margin:8px 0">Each one puts a starting layout into the text box. Replace the … parts. The same layouts are used by the existing pages, so new pages look like the old ones.</p>
            ${noArticle ? '<p class="hint"><b>Open an article or press New article first</b>, then the template buttons appear here.</p>' : ""}<div style="display:flex;flex-wrap:wrap;gap:8px"${noArticle ? " hidden" : ""}>${Object.entries(WIKI_TEMPLATES).map(([k, t]) => `<button type="button" class="btn sm" data-tpl="${k}"><i class="fa-regular fa-file-lines" aria-hidden="true"></i> ${esc(t.label)}</button>`).join("")}</div>
            <ul class="hint" style="margin:10px 0 0;padding-left:20px;display:grid;gap:6px">
              <li><b>City:</b> infobox with flag and map; sections History, Geography, Landmarks (table with coordinates), Transport.</li>
              <li><b>Department:</b> infobox with the logo, abbreviation, color and founding date; sections Background, Duties, Office, Emblem and color.</li>
              <li><b>Law:</b> infobox with type, date (and FS2 date), status, previous and next version, and the PDF; sections Key points, Changes from the previous version, Criticism (with the note box saying it is the wiki writer's view).</li>
              <li><b>Rail line:</b> infobox with Overview, Service, History and Technical headers; sections History, Route and stations (table with codes), Infrastructure, Architecture.</li>
            </ul>
          </details>

          <details><summary>Warnings: things that break a page or the save</summary>
            <ul class="hint" style="margin:8px 0 0;padding-left:20px;display:grid;gap:6px">

              <li><b>Changing a web name breaks old links</b> to that article (on the site, in other articles, and anything people saved). Add the old name to <i>Other names</i> if you must change it.</li>
              <li>The save is refused if: the Thai title is empty, no category is ticked, the web name has capitals, spaces or Thai letters, two articles share a web name, or <i>See also</i> points to an article that no longer exists.</li>
              <li><b>Red links</b> point to articles that do not exist yet. They are allowed, but check that the web name is not just misspelled.</li>
              <li><b>Leave an empty line</b> between paragraphs, headings, lists, tables, pictures and boxes. Lines right after each other are joined into one paragraph.</li>
              <li><b>Tables</b>: every row must start and end with <code>|</code> and have the same number of cells as the header. Wide tables next to the info box get narrow, so keep them to a few columns.</li>
              <li><b>Footnotes</b>: every <code>^[</code> needs its closing <code>]</code>. A missing one shows the raw text.</li>
              <li><b>Bold</b> cannot contain a <code>*</code>, and a list item must start with <code>- </code> (dash and space) at the very start of the line.</li>
              <li><b>Pictures</b> must be inside <code>img/</code>. A picture that is not uploaded shows as broken on the site even if it works here.</li>
              <li>A category that has articles cannot be removed. Move the articles first.</li>

            </ul>
          </details>

          <details><summary>House style: how FS2 wiki pages are written</summary>
            <ul class="hint" style="margin:8px 0 0;padding-left:20px;display:grid;gap:6px">
              <li>Articles are in <b>Thai</b>. Put the English name in brackets after the first mention: <code>**ศาลกลาง** (Central Court, ตัวย่อ **CC**)</code>.</li>
              <li>The first sentence says what the subject is. The first paragraph should make sense alone.</li>
              <li><b>Only write what is known.</b> If a date or fact is unknown, leave it out instead of guessing. Mark opinions and analysis with a note box.</li>
              <li><b>Dates</b>: <code>3 พฤษภาคม 2023</code> (Christian Era year). FS2 calendar dates are <code>DD.MM.YYYY</code>, like <code>06.11.0004</code>, and are labelled "ตามปฏิทิน FS2".</li>
              <li><b>Laws</b>: give the full name at the first mention, like <i>รัฐธรรมนูญแห่ง Frozen Server 2 ฉบับที่ 1 แก้ไขครั้งที่ 13</i>, and link it. Later mentions can be short.</li>
              <li><b>Names</b>: stations in Thai everywhere. The government is <i>รัฐบาลกลางแห่ง Frozen Server 2</i> (FS2Fed), which means the whole government, not the president. Use "line diagram" (แผนผังเส้นทาง) for rail diagrams.</li>
              <li><b>Link</b> other articles the first time they are mentioned in a page. Do not link the same article again and again.</li>
              <li>Add a source with a footnote whenever a fact comes from news, an announcement, a law PDF or a post.</li>
            </ul>
          </details>
        </details>`;
      }
      function wireHowTo(e) {
        const ed = $("edit");
        ed.querySelectorAll("[data-tpl]").forEach((b) => b.addEventListener("click", async () => {
          const ta = $("w-body"); if (!ta || !e) return;
          const t = WIKI_TEMPLATES[b.dataset.tpl];
          if (ta.value.trim() && !(await ui.confirm("The text already in the box is replaced with this template.", { title: "Replace the text?", ok: "Replace", danger: true }))) return;
          ta.value = t.body; ta.dispatchEvent(new Event("input", { bubbles: true })); ta.focus();
        }));
      }

      function renderWikiEdit(e) {
        const cats = state.data.categories;
        e.infobox = e.infobox || { images: [], rows: [] };
        e.infobox.images = e.infobox.images || []; e.infobox.rows = e.infobox.rows || [];
        const others = state.data.entries.filter((x) => x !== e);
        const imgRows = e.infobox.images.map((x, i) => `<div class="wk-img"><img src="${x.src ? "/frozenserver2/" + esc(x.src) : ""}" alt="" /><input type="text" data-ii="${i}" value="${esc(x.cap)}" placeholder="Caption, like Flag" aria-label="Caption" /><button type="button" class="btn sm" data-iirm="${i}" aria-label="Remove picture"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`).join("");
        const rows = e.infobox.rows.map((r, i) => `<div class="wk-row" data-r="${i}"><input type="text" data-rk="k" value="${esc(r.k)}" placeholder="Label" aria-label="Label" /><input type="text" data-rk="v" value="${esc(r.v)}" placeholder="Value" aria-label="Value" /><button type="button" class="btn sm" data-up="${i}" aria-label="Move up"${i ? "" : " disabled"}><i class="fa-solid fa-arrow-up" aria-hidden="true"></i></button><button type="button" class="btn sm" data-down="${i}" aria-label="Move down"${i < e.infobox.rows.length - 1 ? "" : " disabled"}><i class="fa-solid fa-arrow-down" aria-hidden="true"></i></button><button type="button" class="btn sm" data-rm="${i}" aria-label="Remove row"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`).join("");
        $("edit").innerHTML = `<div class="wk">
          ${wikiHowTo(!e.body)}
          <h2>Article</h2>
          <div class="grid2">
            <div class="field"><label for="w-th">Title (Thai)</label><input id="w-th" type="text" data-w="th" lang="th" value="${esc(e.th)}" /></div>
            <div class="field"><label for="w-en">Title (English)</label><input id="w-en" type="text" data-w="en" value="${esc(e.en)}" /></div>
          </div>
          <div class="grid3">
            <fieldset class="field"><legend style="font-size:14px;font-weight:700">Categories</legend><div class="wk-checks">${cats.map((c) => `<label class="wk-check"><input type="checkbox" data-wcat="${esc(c.id)}"${(e.cats || []).includes(c.id) ? " checked" : ""} /> ${esc(c.en)}</label>`).join("")}</div></fieldset>
            <div class="field"><label for="w-id">Web name</label><input id="w-id" type="text" data-w="id" value="${esc(e.id)}" placeholder="made from the English title" /><span class="hint">Used in the link: wiki.html?a=<b>${esc(e.id || "…")}</b>. Changing it breaks old links to this article.</span></div>
            <div class="field"><label>Picture at the top <span class="opt">optional</span></label><div style="display:flex;gap:8px;align-items:center"><button type="button" class="btn sm" id="w-hero">${e.hero ? "Change" : "Choose"}</button>${e.hero ? `<code>${esc(e.hero.split("/").pop())}</code><button type="button" class="btn sm" id="w-herorm">Remove</button>` : ""}</div><span class="hint">Shown on the wiki home when this is the featured article (the first one with a picture).</span></div>
          </div>
          <div class="field"><label for="w-sum">Short summary <span class="opt">shown on cards and in search</span></label><textarea id="w-sum" rows="2" data-w="summary" lang="th">${esc(e.summary)}</textarea></div>
          <div class="grid2">
            <div class="field"><label for="w-alias">Other names <span class="opt">optional, separated by commas</span></label><input id="w-alias" type="text" data-wlist="aliases" lang="th" value="${esc((e.aliases || []).join(", "))}" placeholder="FS2, โลกโฟรเซน" /><span class="hint">Searching or linking to any of these goes to this article (like a Wikipedia redirect).</span></div>
            <div class="field"><label for="w-notice">Notice at the top <span class="opt">optional</span></label><input id="w-notice" type="text" data-w="notice" lang="th" value="${esc(e.notice)}" placeholder="This article is still being written." /><span class="hint">A yellow message box above the article, like Wikipedia's.</span></div>
          </div>

          <details ${e.infobox.rows.length || e.infobox.images.length ? "open" : ""}><summary style="cursor:pointer;font-weight:700">Info box (the card on the right)</summary>
            <div class="card2" style="margin-top:10px">
              <div class="field"><label>Pictures <span class="opt">flag, emblem, portrait…</span></label><div class="wk-rows">${imgRows}</div><div><button type="button" class="btn sm" id="ib-addimg"><i class="fa-solid fa-image" aria-hidden="true"></i> Add a picture</button></div></div>
              <label class="wk-check"><input type="checkbox" id="ib-stack"${e.infobox.layout === "stack" ? " checked" : ""} /> Full-width pictures, one under another (best for photos; leave off for a flag and an emblem side by side)</label>
              <div class="field"><label>Facts <span class="opt">a label that starts with # (and no value) makes a section header</span></label><div class="wk-rows">${rows}</div><div><button type="button" class="btn sm" id="ib-addrow"><i class="fa-solid fa-plus" aria-hidden="true"></i> Add a row</button></div></div>
            </div>
          </details>

          <div class="field">
            <label for="w-body">Text</label>
            <div class="wk-tools" role="toolbar" aria-label="Formatting">
              <button type="button" class="btn" data-fmt="h2" title="Section heading">Heading</button>
              <button type="button" class="btn" data-fmt="h3" title="Smaller heading">Subheading</button>
              <button type="button" class="btn" data-fmt="b" title="Bold"><b>B</b></button>
              <button type="button" class="btn" data-fmt="i" title="Italic"><i>I</i></button>
              <button type="button" class="btn" data-fmt="ul" title="Bullet list">List</button>
              <button type="button" class="btn" data-fmt="quote" title="Quote">Quote</button>
              <button type="button" class="btn" data-fmt="note" title="Highlighted box">Note box</button>
              <button type="button" class="btn" data-fmt="hat" title="Small italic note under a heading, like Main article: …">Hatnote</button>
              <button type="button" class="btn" data-fmt="fn" title="A footnote with a number, listed under References">Footnote</button>
              <button type="button" class="btn" data-fmt="link" title="Link to any web page">Web link</button>
              <select id="w-linkart" aria-label="Link to another article"><option value="">Link to an article…</option>${others.map((x) => `<option value="${esc(x.id)}">${esc(x.th || x.en)}</option>`).join("")}</select>
              <button type="button" class="btn" data-fmt="pic" title="Upload a picture and put it here"><i class="fa-solid fa-image" aria-hidden="true"></i> Picture</button>
              <button type="button" class="btn" data-fmt="help">Help</button>
            </div>
            <div class="wk-split">
              <textarea id="w-body" class="body" data-w="body" spellcheck="false">${esc(e.body)}</textarea>
              <div class="wk-prev"><h3 class="ph">Preview</h3><div class="wbody" id="w-prev"></div></div>
            </div>
          </div>

          <details ${(e.seealso || []).length || (e.links || []).length ? "open" : ""}><summary style="cursor:pointer;font-weight:700">See also and outside links</summary>
            <div class="card2" style="margin-top:10px">
              <div class="field"><label>See also <span class="opt">related wiki articles</span></label><div class="wk-checks">${others.map((x) => `<label class="wk-check"><input type="checkbox" data-wsee="${esc(x.id)}"${(e.seealso || []).includes(x.id) ? " checked" : ""} /> ${esc(x.th || x.en)}</label>`).join("") || '<span class="hint">There are no other articles yet.</span>'}</div></div>
              <div class="field"><label>External links <span class="opt">pages outside the wiki</span></label><div class="wk-rows">${(e.links || []).map((l, i) => `<div class="wk-ext"><input type="text" data-lk="${i}" data-lf="label" value="${esc(l.label)}" placeholder="Name of the page" aria-label="Name" /><input type="text" data-lk="${i}" data-lf="url" value="${esc(l.url)}" placeholder="https://" aria-label="Address" /><button type="button" class="btn sm" data-lkrm="${i}" aria-label="Remove link"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`).join("")}</div><div><button type="button" class="btn sm" id="lk-add"><i class="fa-solid fa-plus" aria-hidden="true"></i> Add a link</button></div></div>
            </div>
          </details>

          <details><summary style="cursor:pointer;font-weight:700">Wiki home page and categories</summary>
            <div class="card2" style="margin-top:10px">
              <div class="field"><label for="m-feat">Featured article <span class="opt">shown big on the wiki home</span></label><select id="m-feat"><option value="">The first article with a picture</option>${state.data.entries.map((x) => `<option value="${esc(x.id)}"${state.data.main.featured === x.id ? " selected" : ""}>${esc(x.th || x.en)}</option>`).join("")}</select></div>
              <div class="field"><label>Did you know… <span class="opt">short facts that start after “…”</span></label><div class="wk-rows">${(state.data.main.dyk || []).map((d, i) => `<div class="wk-ext one"><input type="text" data-dyk="${i}" lang="th" value="${esc(d.text)}" placeholder="ว่า…" aria-label="Fact" /><button type="button" class="btn sm" data-dykrm="${i}" aria-label="Remove fact"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`).join("")}</div><div><button type="button" class="btn sm" id="dyk-add"><i class="fa-solid fa-plus" aria-hidden="true"></i> Add a fact</button></div><span class="hint">You can link to articles inside a fact: [[web-name|words]].</span></div>
            </div>
          </details>

          <details><summary style="cursor:pointer;font-weight:700">Categories</summary>
            <div class="card2" style="margin-top:10px">
              <p class="hint">An article can be in several categories. The wiki home shows the categories that have articles.</p>
              ${cats.map((c, i) => `<div class="wk-cat"><input type="text" data-cat="${i}" data-cf="en" value="${esc(c.en)}" aria-label="English name" /><input type="text" data-cat="${i}" data-cf="th" value="${esc(c.th)}" lang="th" aria-label="Thai name" /><button type="button" class="btn sm" data-catrm="${i}" aria-label="Remove category"${state.data.entries.some((x) => (x.cats || []).includes(c.id)) ? " disabled title=\"Articles use it\"" : ""}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`).join("")}
              <div><button type="button" class="btn sm" id="cat-add"><i class="fa-solid fa-plus" aria-hidden="true"></i> Add a category</button></div>
            </div>
          </details>
        </div>`;
        wireWiki(e);
        wikiPreview(e);
      }

      let wikiTimer;
      function wikiPreview(e) {
        const ctx = { href: (id) => "/frozenserver2/wiki.html?a=" + encodeURIComponent(id), blank: true, img: (p) => (/^https?:/.test(p) ? p : "/frozenserver2/" + p.replace(/^\//, "")), resolve: (name) => { const n = String(name).toLowerCase(); return state.data.entries.find((a) => a.id === name || (a.th || "").toLowerCase() === n || (a.en || "").toLowerCase() === n) || null; } };
        $("w-prev").innerHTML = window.FS2Wiki.render(e.body, ctx).html || '<p class="hint">Start typing on the left, and the article appears here.</p>';
      }

      function insertAtCursor(ta, before, after, placeholder) {
        const a = ta.selectionStart, b = ta.selectionEnd, sel = ta.value.slice(a, b) || placeholder || "";
        ta.value = ta.value.slice(0, a) + before + sel + after + ta.value.slice(b);
        ta.focus(); ta.selectionStart = a + before.length; ta.selectionEnd = a + before.length + sel.length;
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      }
      function insertBlock(ta, text) {
        const a = ta.selectionStart, pre = ta.value.slice(0, a), lead = pre && !pre.endsWith("\n\n") ? (pre.endsWith("\n") ? "\n" : "\n\n") : "";
        ta.value = pre + lead + text + "\n\n" + ta.value.slice(ta.selectionEnd);
        ta.focus(); ta.selectionStart = ta.selectionEnd = (pre + lead + text + "\n\n").length;
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      }

      function wireWiki(e) {
        const ed = $("edit");
        ed.querySelectorAll("[data-w]").forEach((el) => el.addEventListener("input", () => {
          e[el.dataset.w] = el.value; dirty();
          if (el.dataset.w === "body") { clearTimeout(wikiTimer); wikiTimer = setTimeout(() => wikiPreview(e), 150); }
          if (el.dataset.w === "th" || el.dataset.w === "en") { const t = $("items").querySelector('[aria-current="true"] .ttl'); if (t) t.textContent = e.th || e.en || "New article"; }
        }));
        const rerender = () => { dirty(); renderWikiEdit(e); };
        $("w-hero").addEventListener("click", async () => { const f = await pickFile(); if (!f) return; const p = await uploadPic(f, (e.id || e.en || "article") + "-top"); if (p) { e.hero = p; rerender(); } });
        const hr = $("w-herorm"); if (hr) hr.addEventListener("click", () => { e.hero = ""; rerender(); });
        $("ib-addimg").addEventListener("click", async () => { const f = await pickFile(); if (!f) return; const p = await uploadPic(f, (e.id || e.en || "article") + "-box"); if (p) { e.infobox.images.push({ src: p, cap: "" }); rerender(); } });
        ed.querySelectorAll("[data-ii]").forEach((el) => el.addEventListener("input", () => { e.infobox.images[+el.dataset.ii].cap = el.value; dirty(); }));
        ed.querySelectorAll("[data-iirm]").forEach((b) => b.addEventListener("click", () => { e.infobox.images.splice(+b.dataset.iirm, 1); rerender(); }));
        $("ib-addrow").addEventListener("click", () => { e.infobox.rows.push({ k: "", v: "" }); rerender(); });
        $("ib-stack").addEventListener("change", (ev) => { if (ev.target.checked) e.infobox.layout = "stack"; else delete e.infobox.layout; dirty(); });
        wireHowTo(e);
        ed.querySelectorAll(".wk-row").forEach((row) => {
          const i = +row.dataset.r;
          row.querySelectorAll("[data-rk]").forEach((el) => el.addEventListener("input", () => { e.infobox.rows[i][el.dataset.rk] = el.value; dirty(); }));
          const mv = (d) => { const r = e.infobox.rows; [r[i], r[i + d]] = [r[i + d], r[i]]; rerender(); };
          row.querySelector("[data-up]").addEventListener("click", () => mv(-1));
          row.querySelector("[data-down]").addEventListener("click", () => mv(1));
          row.querySelector("[data-rm]").addEventListener("click", () => { e.infobox.rows.splice(i, 1); rerender(); });
        });
        // categories of the article, aliases, see also, outside links, home page settings
        ed.querySelectorAll("[data-wcat]").forEach((cb) => cb.addEventListener("change", () => { const set = new Set(e.cats || []); cb.checked ? set.add(cb.dataset.wcat) : set.delete(cb.dataset.wcat); e.cats = state.data.categories.map((c) => c.id).filter((id) => set.has(id)); dirty(); const t = $("items").querySelector('[aria-current="true"] .sub'); }));
        ed.querySelectorAll("[data-wlist]").forEach((el) => el.addEventListener("input", () => { e[el.dataset.wlist] = el.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean); dirty(); }));
        ed.querySelectorAll("[data-wsee]").forEach((cb) => cb.addEventListener("change", () => { const set = new Set(e.seealso || []); cb.checked ? set.add(cb.dataset.wsee) : set.delete(cb.dataset.wsee); e.seealso = [...set]; dirty(); }));
        e.links = e.links || [];
        ed.querySelectorAll("[data-lk]").forEach((el) => el.addEventListener("input", () => { e.links[+el.dataset.lk][el.dataset.lf] = el.value; dirty(); }));
        ed.querySelectorAll("[data-lkrm]").forEach((b) => b.addEventListener("click", () => { e.links.splice(+b.dataset.lkrm, 1); rerender(); }));
        $("lk-add").addEventListener("click", () => { e.links.push({ label: "", url: "https://" }); rerender(); });
        const mf = $("m-feat"); mf.addEventListener("change", () => { state.data.main.featured = mf.value; dirty(); });
        state.data.main.dyk = state.data.main.dyk || [];
        ed.querySelectorAll("[data-dyk]").forEach((el) => el.addEventListener("input", () => { state.data.main.dyk[+el.dataset.dyk].text = el.value; dirty(); }));
        ed.querySelectorAll("[data-dykrm]").forEach((b) => b.addEventListener("click", () => { state.data.main.dyk.splice(+b.dataset.dykrm, 1); rerender(); }));
        $("dyk-add").addEventListener("click", () => { state.data.main.dyk.push({ text: "ว่า" }); rerender(); });
        // categories
        ed.querySelectorAll("[data-cat]").forEach((el) => el.addEventListener("input", () => { const c = state.data.categories[+el.dataset.cat]; c[el.dataset.cf] = el.value; dirty(); }));
        ed.querySelectorAll("[data-catrm]").forEach((b) => b.addEventListener("click", () => { state.data.categories.splice(+b.dataset.catrm, 1); rerender(); }));
        $("cat-add").addEventListener("click", () => { state.data.categories.push({ id: "c" + Date.now().toString(36), en: "New category", th: "หมวดใหม่" }); rerender(); });
        // toolbar
        const ta = $("w-body");
        $("w-linkart").addEventListener("change", (ev) => { const id = ev.target.value; if (!id) return; const a = state.data.entries.find((x) => x.id === id); insertAtCursor(ta, `[[${id}|`, "]]", a ? (a.th || a.en) : ""); ev.target.value = ""; });
        ed.querySelectorAll("[data-fmt]").forEach((b) => b.addEventListener("click", async () => {
          const k = b.dataset.fmt;
          if (k === "h2") insertBlock(ta, "## " + (ta.value.slice(ta.selectionStart, ta.selectionEnd) || "Section title"));
          else if (k === "h3") insertBlock(ta, "### " + (ta.value.slice(ta.selectionStart, ta.selectionEnd) || "Subsection title"));
          else if (k === "b") insertAtCursor(ta, "**", "**", "bold text");
          else if (k === "i") insertAtCursor(ta, "*", "*", "italic text");
          else if (k === "ul") insertBlock(ta, "- First item\n- Second item\n- Third item");
          else if (k === "quote") insertBlock(ta, "> " + (ta.value.slice(ta.selectionStart, ta.selectionEnd) || "Quoted text"));
          else if (k === "note") insertBlock(ta, ":::note\nWrite the highlighted text here.\n:::");
          else if (k === "hat") insertBlock(ta, ":::hat Main article: [[web-name|Article title]]");
          else if (k === "fn") insertAtCursor(ta, "^[", "]", "Where this comes from, or an extra note");
          else if (k === "link") { const u = await ui.prompt("It should start with https://", { title: "Web address", value: "https://", ok: "Add link" }); if (u) insertAtCursor(ta, "[", `](${u})`, "link text"); }
          else if (k === "pic") {
            const f = await pickFile(); if (!f) return;
            const p = await uploadPic(f, (e.id || e.en || "article") + "-" + f.name.replace(/\.[^.]+$/, ""));
            if (p) { const cap = (await ui.prompt("It can be left empty.", { title: "Caption for this picture", ok: "Add picture" })) || ""; insertBlock(ta, `![${cap.replace(/[\[\]]/g, "")}](${p})`); }
          } else if (k === "help") {
            const how = $("w-how"); if (how) { how.open = true; how.scrollIntoView({ behavior: "smooth", block: "start" }); }
            banner($("msg"), "ok", `<b>Writing an article.</b> <code>## Title</code> a section, <code>### Title</code> a smaller one, <code>**bold**</code>, <code>*italic*</code>, <code>- item</code> a list, <code>&gt; quote</code>. Link to another article with <code>[[web-name|words]]</code> (use the dropdown). A picture is <code>![caption](img/wiki/file.webp)</code>; add <code>{right}</code> after it to float it small on the right. Several pictures on lines right after each other become a gallery. <code>:::note</code> … <code>:::</code> makes a highlighted box. <code>:::hat Main article: [[web-name]]</code> is a small italic note under a heading. <code>text^[a source]</code> adds a numbered footnote that is listed under References at the bottom. Red links point to articles that do not exist yet.`);
          }
        }));
      }

      /* ---------- maps ---------- */
      let maps = null;
      const RENDER_RE = /b\(\s*(-?\d+)\s*;\s*(-?\d+)\s*\)\s*to\s*b\(\s*(-?\d+)\s*;\s*(-?\d+)\s*\)/i;
      function parseLine(t) {
        const m = RENDER_RE.exec(t || ""); if (!m) return null;
        const [x0, z0, x1, z1] = m.slice(1).map(Number);
        if (x1 < x0 || z1 < z0) return null;
        return { x0, z0, bw: x1 - x0 + 1, bh: z1 - z0 + 1 };
      }
      async function loadMaps() {
        maps = await api("maps");
        $("m-cities").innerHTML = maps.maps.map((m) => `<option value="${esc(m.city)}"></option>`).join("");
        $("maptable").innerHTML = `<thead><tr><th></th><th>City</th><th>Top-left (X, Z)</th><th>Size</th><th>Zoom</th><th></th></tr></thead><tbody>${maps.maps.map((m, i) => `<tr><td><img src="/frozenserver2/${esc(m.img)}?v=${Date.now()}" alt="" /></td><td>${esc(m.city)}</td><td class="num">${m.x0}, ${m.z0}</td><td class="num">${m.w} × ${m.h} px<br /><span class="hint">${m.blocksW} × ${m.blocksH} blocks</span></td><td class="num">${m.scale}:1</td><td><button class="btn sm" data-edit="${i}" type="button">Replace</button> <button class="btn sm danger" data-rmmap="${i}" type="button">Remove</button></td></tr>`).join("")}</tbody>`;
        const w = maps.world;
        $("worldnow").innerHTML = w ? `Now: ${w.w} × ${w.h} px, top-left at X ${w.x0}, Z ${w.z0}, zoom ${w.scale}:1, ${w.levels + 1} levels (sharpest shown: level ${w.minLevel}).` : "No world map yet.";
        checkCity();
      }
      $("maptable").addEventListener("click", async (ev) => {
        const ed = ev.target.closest("[data-edit]"), rm = ev.target.closest("[data-rmmap]");
        if (ed) { const m = maps.maps[ed.dataset.edit]; $("m-city").value = m.city; $("m-zoom").value = String(m.scale); $("m-line").value = `b(${m.x0}; ${m.z0}) to b(${m.x0 + m.blocksW - 1}; ${m.z0 + m.blocksH - 1})`; $("m-file").value = ""; $("cityform-title").scrollIntoView({ behavior: "smooth" }); checkCity(); }
        if (rm) {
          const m = maps.maps[rm.dataset.rmmap];
          if (!(await ui.confirm("The picture file stays in img/map/.", { title: `Remove the map of ${m.city} from the website?`, ok: "Remove", danger: true }))) return;
          maps.maps.splice(rm.dataset.rmmap, 1);
          const r = await post("/frozenserver2/_admin/api/set", { name: "maps", data: maps });
          savedMsg(r, $("mapmsg")); loadMaps();
        }
      });
      let pic = null;   // { w, h } of the chosen picture
      $("m-file").addEventListener("change", () => {
        pic = null; const f = $("m-file").files[0]; if (!f) return checkCity();
        const url = URL.createObjectURL(f), im = new Image();
        im.onload = () => { pic = { w: im.naturalWidth, h: im.naturalHeight }; URL.revokeObjectURL(url); checkCity(); };
        im.onerror = () => { pic = null; URL.revokeObjectURL(url); checkCity(); };
        im.src = url;
        if (!$("m-city").value) $("m-city").value = f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      });
      ["m-line", "m-zoom", "m-city"].forEach((id) => $(id).addEventListener("input", checkCity));
      function checkCity() {
        const el = $("m-check"), line = parseLine($("m-line").value), z = Number($("m-zoom").value);
        if (!line) { el.dataset.ok = ""; el.textContent = "Paste the Rendered line, like b(-16; -464) to b(527; 63)."; return false; }
        const need = `${line.bw * z} × ${line.bh * z} px`;
        if (!pic) { el.dataset.ok = ""; el.textContent = `The corners cover ${line.bw} × ${line.bh} blocks, so the picture should be ${need}. Choose the picture to check it.`; return false; }
        const ok = pic.w === line.bw * z && pic.h === line.bh * z;
        el.dataset.ok = String(ok);
        el.textContent = ok ? `Good: the picture is ${pic.w} × ${pic.h} px, exactly ${line.bw} × ${line.bh} blocks at ${z}:1.` : `The picture is ${pic.w} × ${pic.h} px but those corners at ${z}:1 need ${need}. Check the zoom and the line, or render again.`;
        return ok;
      }
      $("m-save").addEventListener("click", async () => {
        const city = $("m-city").value.trim(), line = parseLine($("m-line").value), z = Number($("m-zoom").value), f = $("m-file").files[0];
        const existing = maps.maps.find((m) => m.city.toLowerCase() === city.toLowerCase());
        if (!city || !line) return banner($("mapmsg"), "error", "<b>Not saved.</b> Fill in the city and paste the Rendered line.");
        if (!f && !existing) return banner($("mapmsg"), "error", "<b>Not saved.</b> Choose the picture.");
        if (f && !checkCity() && !(await ui.confirm("The picture size does not match the corners, so the map would be misaligned.", { title: "Save anyway?", ok: "Save anyway", danger: true }))) return;
        const btn = $("m-save"); btn.disabled = true;
        let img = existing && existing.img, w = existing && existing.w, h = existing && existing.h;
        if (f) {
          const ext = (f.name.split(".").pop() || "").toLowerCase();
          const r = await post(`/frozenserver2/_admin/api/map-picture?name=${encodeURIComponent(city)}&ext=${ext}`, null, f);
          if (!r.ok) { btn.disabled = false; return savedMsg(r, $("mapmsg")); }
          img = r.img; w = r.w; h = r.h;
        } else if (existing && (w !== line.bw * z || h !== line.bh * z)) {
          if (!(await ui.confirm("The picture already on the site is not the size of these corners.", { title: "Keep going?", ok: "Keep going", danger: true }))) { btn.disabled = false; return; }
        }
        const entry = { city: existing ? existing.city : city, img, x0: line.x0, z0: line.z0, scale: z, w, h, blocksW: line.bw, blocksH: line.bh };
        if (existing) maps.maps[maps.maps.indexOf(existing)] = entry; else maps.maps.push(entry);
        const r = await post("/frozenserver2/_admin/api/set", { name: "maps", data: maps });
        btn.disabled = false; savedMsg(r, $("mapmsg"));
        if (r.ok) { $("m-file").value = ""; pic = null; loadMaps(); }
      });
      $("w-save").addEventListener("click", async () => {
        const line = parseLine($("w-line").value), src = $("w-src").files[0];
        if (!src || !line) return banner($("mapmsg"), "error", "<b>Not done.</b> Choose a picture and paste the Rendered line.");
        const btn = $("w-save"); btn.disabled = true; const old = btn.innerHTML; btn.textContent = "Cutting tiles, please wait…";
        banner($("mapmsg"), "", `<div class="banner">Cutting the tiles. This can take several minutes. Keep this page open.</div>`);
        const r = await post("/frozenserver2/_admin/api/world-tiles?options=" + encodeURIComponent(JSON.stringify({ x0: line.x0, z0: line.z0, bw: line.bw, bh: line.bh, scale: Number($("w-zoom").value), keepSharpest: $("w-sharp").checked })), null, src);
        btn.disabled = false; btn.innerHTML = old;
        if (r.ok) banner($("mapmsg"), "ok", `<b>World draft saved.</b> ${r.tiles} tiles.`), loadMaps();
        else savedMsg(r, $("mapmsg"));
      });

      switchTab((location.hash || "#announcements").slice(1) in { ...SETS, maps: 1 } ? location.hash.slice(1) : "announcements");
