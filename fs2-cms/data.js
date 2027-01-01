      import {zones,districtFor,plotChoices} from "./geometry.mjs";
      import { LAW_TYPES as LAW_CATEGORIES, LAW_STATUS as STATUS, lawIdentity, resolveLaws, isSecondConstitution, usesFourTierRegister } from "/frozenserver2/js/law-register.mjs";
      import {routingSpeeds,validRoutingSpeed} from "/frozenserver2/js/navigation.mjs";
      const $ = (id) => document.getElementById(id);
      const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
      let DEPTS = {}, DEPT_SHORT = {}, BRANCH_NAME = {};
      const loadDepts = async () => { const d = await api("departments"); DEPTS = Object.fromEntries(d.entries.map((e) => [e.key, e.name || e.en])); DEPT_SHORT = Object.fromEntries(d.entries.map((e) => [e.key, e.short || e.abbr])); BRANCH_NAME = Object.fromEntries(d.branches.map((x) => [x.id, x.en])); return d; };
      const LAW_TYPES = Object.fromEntries(Object.entries(LAW_CATEGORIES).map(([key, type]) => [key, type.label]));
      function flagSource(city,cities) {
        if (!city) return "";
        const saved=cities.find(c=>c.name===city)?.flag;
        if (saved==="") return "";
        const slug=String(city).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
        return "/frozenserver2/"+(saved || "img/flag/"+slug+".webp");
      }
      function flagImg(city,cities=state.data.cities) {
        const src=flagSource(city,cities);
        return src ? `<img class="flag" src="${esc(src)}" alt="" width="24" height="16">` : "";
      }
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
            { k: "file", label: "Google Drive file", type: "text", ph: "Paste the share link or the file ID", hint: "Open the PDF in Google Drive, press Share, and copy the link. Anyone with the link must be able to view it." },
          ],
          blank: () => ({ d: today(), fs2: "", by: "fed", th: "", en: "", file: "" }),
          title: (e) => e.th || e.en || "Untitled", sub: (e) => [esc(fmt(e.d)), chip("dept", `style="--c: var(--d-${esc(e.by)})" title="${esc(DEPTS[e.by] || "")}"`, DEPT_SHORT[e.by] || e.by)],
          sort: (a, b) => (a.d < b.d ? 1 : -1),
        },
        laws: {
          label: "law", page: "/frozenserver2/laws.html", fields: [
            { k: "status", label: "Legal status", type: "select", options: STATUS, half: true },
            { k: "type", label: "Type", type: "select", options: LAW_TYPES, half: true },
            { k: "d", label: "Promulgation date", type: "date", half: true },
            { k: "fs2", label: "FS2 promulgation date", type: "text", opt: true, ph: "15.06.0005", half: true },
            { k: "effective", label: "Effective date", type: "date", opt: true, half: true, hint: "Published upcoming laws take effect on this Gregorian date (Bangkok time)." },
            { k: "effectiveFs2", label: "FS2 effective date", type: "text", opt: true, ph: "15.06.0005", half: true, hint: "An FS2-only date requires a manual status change when the law takes effect." },
            { k: "family", label: "Law family key", type: "text", ph: "penal", half: true, hint: "Use the same key for editions and amendments of one law, like const, penal, tax or land." },
            { k: "edition", label: "Edition", type: "number", min: 1, half: true, hint: "Keep 1 for existing laws. Use 2 for a second edition." },
            { k: "ver", label: "Version or amendment key", type: "text", ph: "orig", half: true, hint: "orig for an original text, am1, am2 and so on for amendments." },
            { k: "form", label: "Document form", type: "select", half: true, options: { full: "Full text or consolidated version", amendment: "Separate amendment instrument" } },
            { k: "jurisdiction", label: "Member state or jurisdiction", type: "text", opt: true, hint: "Leave empty for federal legislation. Required for member-state laws." },
            { k: "th", label: "Name (Thai)", type: "textarea", lang: "th" },
            { k: "en", label: "Name (English)", type: "textarea" },
            { k: "file", label: "Google Drive file", type: "text", ph: "Paste the share link or the file ID" },
            { k: "replaces", label: "Supersedes", type: "law-links", opt: true, hint: "Select earlier documents replaced when this law takes effect. A separate amendment can leave the principal law in force." },
            { k: "repeals", label: "Repeals", type: "law-links", opt: true, hint: "Select instruments expressly abolished when this law takes effect, including laws in other families." },
          ],
          blank: () => ({ d: "", fs2: "", type: "act", status: "draft", family: "", edition: 1, ver: "orig", form: "full", th: "", en: "", file: "" }),
          title: (e) => e.th || e.en || "Untitled", sub: (e) => [esc(e.d ? fmt(e.d) : "Unpromulgated"), chip("dept", "", LAW_TYPES[e.type] || e.type), chip("status-chip", `data-s="${esc(e.effectiveStatus || e.status || "draft")}"`, STATUS[e.effectiveStatus || e.status || "draft"])],
          sort: (a, b) => (b.d || "").localeCompare(a.d || ""),
          note: "Draft instruments stay private. Use effective dates and explicit replacement or repeal links to manage legal changes. The register adopts the new hierarchy when the full Constitution in family const, edition 2, comes into force.",
        },
        addresses: {
          label: "address", plural: "addresses", page: "/frozenserver2/addresses.html", fields: [
            { k: "city", label: "District", type: "select", dynamic: "cities", half: true },
            { k: "no", label: "Number", type: "text", ph: "12", half: true },
            { k: "streetTh", label: "Street (Thai)", type: "text", lang: "th", half: true },
            { k: "street", label: "Street (English)", type: "text", half: true },
            { k: "nameTh", label: "Name (Thai)", type: "text", lang: "th", half: true },
            { k: "name", label: "Name (English)", type: "text", half: true },
            { k: "ownerTh", label: "Owner (Thai)", type: "text", lang: "th", half: true },
            { k: "owner", label: "Owner (English)", type: "text", half: true },
            { k: "zoning", label: "Zoning", type: "select", opt: true,
              options: { "": "Not set", ...Object.fromEntries(Object.keys(zones).map(name=>[name,name])) } },
            { k: "xyz", type: "xyz" },
            { k: "plot", label: "Land plot", type: "plot", opt: true },
          ],
          blank: () => ({ city: "", no: "", street: "", streetTh: "", name: "", nameTh: "", owner: "", ownerTh: "" }),
          title: (e) => `${e.no} ${e.streetTh || e.street} · ${e.nameTh || e.name}`, flag: true, sub: (e) => [flagImg(e.city) + esc(cityTh(e.city)), `<i class="fa-solid fa-location-dot loc ${e.x !== undefined ? "loc-yes" : "loc-no"}" title="${e.x !== undefined ? "Has a location" : "No location yet"}" aria-label="${e.x !== undefined ? "Has a location" : "No location yet"}"></i>`],
          sort: null, filterCity: true,
        },
        departments: {
          label: "department", page: "/frozenserver2/index.html#government", fields: [
            { k: "en", label: "Name (English)", type: "text" },
            { k: "th", label: "Name (Thai)", type: "text", lang: "th", hint: "The small line under the name on the site. It can carry a short note too." },
            { k: "name", label: "Name used on Announcements", type: "text", opt: true, hint: "Leave empty to use the English name. Use it when the name differs, like Federal Government for the President." },
            { k: "abbr", label: "Abbreviation", type: "text", ph: "FS2DoD", half: true },
            { k: "short", label: "Short form", type: "text", opt: true, ph: "DoD", half: true, hint: "Shown on the small tags in the admin lists." },
            { k: "key", label: "Key", type: "text", ph: "dod", half: true, hint: "Short ID that announcements use. Keep it lowercase, and do not change it after announcements use it." },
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
      let places = [], districts = [], plots = [];
      let uid = 1;
      function today() { return new Date().toISOString().slice(0, 10); }
      function fmt(d) { return window.FS2 ? window.FS2.fmt(d) : d; }

      async function api(name) { return (await workspaceFetch("/frozenserver2/_admin/api/set?name=" + name, { cache: "no-store" })).json(); }
      async function post(url, body, raw) {
        const r = await workspaceFetch(url, { method: "POST", headers: { "X-Admin": "1", ...(raw ? {} : { "Content-Type": "application/json" }) }, body: raw || JSON.stringify(body) });
        let j; try { j = await r.json(); } catch { j = { ok: false, errors: ["The admin did not answer. Is it still running?"] }; }
        return j;
      }
      function savedMsg(result, success = "Draft saved. Preview before publishing.") {
        if (!result.ok) return ui.alert(result.errors.join("\n"), {title:"Could not save changes", error:true});
        ui.toast(success, {kind:"ok"});
      }

      /* ---------- tabs ---------- */
      document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
      function atlasList() {
        const query = $("atlasquery").value.trim().toLowerCase();
        const nations = state.data.atlas;
        const list = $("atlasitems");
        list.replaceChildren();
        nations.forEach((nation, i) => {
          if (![nation.name, nation.th, ...nation.cities.map(c => c.name)].some(name => name.toLowerCase().includes(query))) return;
          const item = document.createElement("li");
          const count = nation.cities.filter(c => !c.future).length;
          item.innerHTML = `<button type="button" aria-current="${state.sel === i}"><span class="sub">${count} ${count === 1 ? "city" : "cities"} · ${esc(nation.th)}</span><span class="ttl">${esc(nation.name || "New nation")}</span></button>`;
          item.firstElementChild.onclick = () => {
            state.sel = i;
            renderAtlas();
            $("nationlist").parentElement.scrollTop = 0;
          };
          list.append(item);
        });
        $("atlascount").textContent = list.children.length + " of " + nations.length;
      }
      $("atlasquery").oninput = atlasList;

      function trashButton(label) {
        const button = document.createElement("button");
        button.className = "btn sm danger";
        button.title = label;
        button.setAttribute("aria-label", label);
        button.innerHTML = '<i class="fa-regular fa-trash-can" aria-hidden="true"></i>';
        return button;
      }

      function cityPhoto(city) {
        const panel = document.createElement("div");
        panel.className = "field";
        const preview = document.createElement("img");
        preview.className = "photo-preview";
        preview.alt = city.alt || city.name;
        preview.src = city.image ? "/frozenserver2/" + city.image : "";
        preview.hidden = !city.image;
        const actions = document.createElement("div");
        actions.className = "photo-actions";
        const choose = document.createElement("button");
        choose.className = "btn sm";
        choose.textContent = city.image ? "Replace photo" : "Upload photo";
        if (!city.image) choose.classList.add("empty-photo");
        const remove = trashButton("Remove photo from " + (city.name || "this city"));
        remove.hidden = !city.image;
        remove.onclick = () => {
          city.image = city.alt = "";
          dirty();
          renderAtlas();
        };
        choose.onclick = async () => {
          const file = await pickFile("image/png,image/jpeg,image/webp");
          if (!file) return;
          const data = state.data;
          $("atlasview").inert = true;
          choose.textContent = "Uploading…";
          try {
            const path = await uploadPic(file, city.name || "city");
            if (path && state.tab === "atlas" && state.data === data) {
              city.image = path;
              dirty();
              renderAtlas();
            }
          } catch (error) {
            ui.alert(error.message, {title:"Could not upload photo", error:true});
          } finally {
            $("atlasview").inert = false;
            choose.textContent = city.image ? "Replace photo" : "Upload photo";
          }
        };
        actions.append(choose, remove);
        panel.append(preview, actions);
        return panel;
      }

      function renderAtlas() {
        const nations = state.data.atlas;
        atlasList();
        const main = $("nationlist");
        main.replaceChildren();
        const nation = nations[state.sel];
        if (!nation) {
          main.textContent = "Select a nation or add one to get started.";
          return;
        }

        function field(record, key, label, list = "") {
          const wrap = document.createElement("label");
          wrap.className = "field";
          wrap.textContent = label;
          const input = document.createElement("input");
          input.type = typeof record[key] === "boolean" ? "checkbox" : "text";
          if (list) input.setAttribute("list", list);
          if (input.type === "checkbox") input.checked = record[key];
          else input.value = record[key];
          input.oninput = () => {
            record[key] = input.type === "checkbox" ? input.checked : input.value.trim();
            dirty();
            atlasList();
          };
          wrap.append(input);
          return wrap;
        }
        function action(label, run) {
          const button = document.createElement("button");
          button.className = "btn sm";
          button.textContent = label;
          button.onclick = () => {
            run();
            state.sel = nations.indexOf(nation);
            dirty();
            renderAtlas();
            if (label === "Add city") main.querySelector(".city-grid").lastElementChild.querySelector("input").focus();
          };
          return button;
        }
        function controls(items, index) {
          const row = document.createElement("div");
          row.className = "bar-row";
          for (const delta of [-1, 1]) {
            const move = action(delta < 0 ? "Move up" : "Move down", () => {
              items.splice(index + delta, 0, ...items.splice(index, 1));
            });
            move.disabled = !items[index + delta];
            row.append(move);
          }
          const isNation = items === nations;
          const remove = trashButton("Remove " + (isNation ? "nation " : "city ") + items[index].name);
          remove.onclick = async () => {
            if (await ui.confirm(isNation ? "This removes the nation and its cities from the homepage." : "This removes the city from the homepage. Its map and addresses stay available.", {title:"Remove " + items[index].name + "?", ok:"Remove", danger:true})) {
              items.splice(index, 1);
              state.sel = Math.min(state.sel, nations.length - 1);
              dirty();
              renderAtlas();
            }
          };
          row.append(remove);
          return row;
        }
        $("citynames").innerHTML = state.data.cities.map(c => `<option value="${esc(c.name)}"></option>`).join("");
        main.innerHTML = '<h2>Nation</h2><div class="grid2"></div>';
        main.querySelector(".grid2").append(field(nation,"name","English name"),field(nation,"th","Thai name"));
        main.append(controls(nations,state.sel));
        const heading = document.createElement("div");
        heading.className = "bar-row";
        heading.innerHTML = '<h2>Cities</h2>';
        heading.append(action("Add city", () => nation.cities.push({name:"",image:"",alt:"",capital:false,future:false})));
        main.append(heading);
        main.insertAdjacentHTML("beforeend", '<p class="hint">Use the exact map name. Upload a landscape photo to include a city in the homepage carousel. Future districts appear only in the carousel.</p>');
        const grid = document.createElement("div");
        grid.className = "city-grid";
        nation.cities.forEach((city, index) => {
          const box = document.createElement("section");
          box.className = "card2";
          const options = document.createElement("div");
          options.className = "city-options";
          options.append(field(city,"capital","Capital"), field(city,"future","Future district"));
          const photo = cityPhoto(city);
          if (city.image) photo.append(field(city,"alt","Image description"));
          box.append(field(city,"name","City name","citynames"), options, photo, controls(nation.cities,index));
          grid.append(box);
        });
        main.append(grid);
      }
      $("addnation").onclick = () => {
        $("atlasquery").value = "";
        state.sel = state.data.atlas.length;
        state.data.atlas.push({name:"",th:"",cities:[]});
        dirty();
        renderAtlas();
        $("nationlist").querySelector("input").focus();
      };
      $("saveatlas").onclick = async () => {
        if ($("atlasview").inert) return;
        const button = $("saveatlas");
        button.disabled = true;
        const data = structuredClone(state.data);
        try {
          const result = await post("/frozenserver2/_admin/api/set", {name:"addresses",data});
          savedMsg(result);
          if (result.ok && state.tab === "atlas" && JSON.stringify(data) === JSON.stringify(state.data)) {
            state.dirty = false;
            updateState();
          }
        } finally {
          button.disabled = false;
        }
      };


      async function switchTab(tab) {
        if ($("atlasview").inert) return;
        if (state.dirty && !(await ui.confirm("The changes you have not saved will be lost.", { title: "Leave without saving?", ok: "Leave", cancel: "Stay", danger: true }))) return;
        state.tab = tab; state.sel = -1; state.dirty = false; state.fresh = new Set(); state.q = ""; state.city = "";
        $("q").value = "";
        document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-current", String(b.dataset.tab === tab)));
        location.hash = tab;
        $("atlasview").hidden = tab !== "atlas";
        if (tab === "atlas") {
          $("editor").hidden = $("mapsview").hidden = true;
          $("openpage").href = "/frozenserver2/index.html#atlas";
          $("atlasview").hidden = true;
          const data = await api("addresses");
          if (state.tab !== tab) return;
          state.data = data;
          state.sel = 0;
          $("atlasquery").value = "";
          renderAtlas();
          updateState();
          $("atlasview").hidden = false;
          return;
        }
        if (tab === "maps") { $("editor").hidden = true; $("mapsview").hidden = false; $("openpage").href = "/frozenserver2/map.html"; return loadMaps(); }
        $("mapsview").hidden = true; $("editor").hidden = false;
        $("openpage").href = SETS[tab].page;
        if (tab === "announcements" || tab === "departments") await loadDepts();
        if (tab === "wiki") places = await (await workspaceFetch("/frozenserver2/_admin/api/places")).json();
        state.data = await loadSet(tab);
        $("newlabel").textContent = "New " + SETS[tab].label;
        $("fcity").hidden = !SETS[tab].filterCity;
        if (SETS[tab].filterCity) $("fcity").innerHTML = `<option value="">All cities</option>` + state.data.cities.map((c) => `<option>${esc(c.name)}</option>`).join("");
        const searchLabel = "Search " + (SETS[tab].plural || SETS[tab].label + "s");
        $("q").placeholder = searchLabel;
        $("q").setAttribute("aria-label", searchLabel);
        renderList(); renderEdit(); updateState();
      }

      async function loadSet(name) {
        const d = await api(name);
        if (name==="addresses") {
          const response=await workspaceFetch("/frozenserver2/_admin/api/places",{cache:"no-store"});
          const features=await response.json();
          districts=features.filter(f=>f.type==="district");
          plots=features.filter(f=>f.type==="plot").map(f=>({
            ...f,name:f.unnamed?"Plot "+f.id.slice(0,6):f.name,nameTh:f.detail
          }));
        }
        if (name === "wiki") d.entries = d.articles;          // the list on the left works on "entries"
        if (name === "laws") d.entries.forEach((e) => Object.assign(e, lawIdentity(e), { status: e.status || "draft" }));
        d.entries.forEach((e) => (e._k = uid++));
        return d;
      }
      function updateState() { $(state.tab === "atlas" ? "atlasstate" : "state").innerHTML = state.dirty ? "<b>Unsaved changes</b>" : "All changes saved"; }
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
        if (state.tab === "laws") rows = resolveLaws(state.data.entries).map((e, i) => ({ e, i }));
        if (state.city) rows = rows.filter((r) => r.e.city === state.city);
        if (q) rows = rows.filter((r) => itemText(r.e).toLowerCase().includes(q));
        if (s.sort) rows.sort((a, b) => s.sort(a.e, b.e));
        if (state.tab === "elections") rows.sort((a, b) => b.e.no - a.e.no);
        $("count").textContent = `${rows.length} of ${state.data.entries.length}`;
        $("items").innerHTML = rows.length
          ? rows.map(({ e, i }) => {
              const title = state.tab === "elections" ? `Election ${e.no}` : s.title(e);
              const sub = state.tab === "elections" ? [esc(fmt(e.d)), esc(`${(e.results || []).length} candidate${e.results?.length === 1 ? "" : "s"}`)] : s.sub(e);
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
        if (state.tab === "addresses" && e.id) parts.push(`<p>${e.plot?"District and zoning are shared across this plot. ":""}<a href="/frozenserver2/_admin/land?id=${encodeURIComponent(e.id)}">Edit on map</a></p>`);
        if (state.tab === "addresses") parts.push(`<details><summary style="cursor:pointer;font-weight:700">Cities</summary><div class="card2" style="margin-top:10px">${cityEditor()}</div></details>`);
        if (state.tab === "laws") {
          const register = resolveLaws(state.data.entries);
          const record = register[state.sel];
          parts.splice(2, 0, `<p class="hint">Register status: <span class="status">${esc(STATUS[record.effectiveStatus])}</span> (recalculated when you save or reopen)</p>`);
          if (isSecondConstitution(record)) {
            const layout = usesFourTierRegister(register) ? "New legal hierarchy" : "Existing law categories";
            parts.splice(3, 0, `<p class="hint">Register layout: <span class="status">${layout}</span>. The published register switches automatically when Constitution No. 2 takes effect.</p>`);
          }
        }
        $("edit").innerHTML = parts.join("");
        if (state.tab==="addresses") {
          $("f-city").insertAdjacentHTML("afterend",'<span class="hint" id="districtHint"></span>');
          showDistrictHint(e);
          $("plot-search").oninput=()=>refreshPlots(e);
          refreshPlots(e);
        }
        $("edit").querySelectorAll("[data-k]").forEach((el) => el.addEventListener("input", onField));
        $("edit").querySelectorAll("[data-clear]").forEach((b) => b.addEventListener("click", () => { delete e[b.dataset.clear]; dirty(); renderEdit(); }));
        const lf = $("logofile");
        if (lf) lf.addEventListener("change", async () => {
          const f = lf.files[0]; if (!f) return;
          const key = e.key || e.abbr || e.en;
          if (!key) { lf.value = ""; return ui.toast("Fill in the key first, then choose the logo.", {kind:"error"}); }
          const ext = (f.name.split(".").pop() || "").toLowerCase();
          const r = await post(`/frozenserver2/_admin/api/dept-logo?name=${encodeURIComponent(String(key).toLowerCase().replace(/[^a-z0-9]/g, ""))}&ext=${ext}`, null, f);
          if (!r.ok) return savedMsg(r);
          e.logo = r.img; dirty(); ui.toast("Logo uploaded. Save the draft to include it.", {kind:"ok"}); renderEdit();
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
        if (f.type==="plot") {
          ctl='<input type="search" id="plot-search" aria-label="Search land plots" placeholder="Search land plots"><select id="f-plot" data-k="plot"></select>';
        } else if (f.type === "select") {
          const opts = f.dynamic ? Object.fromEntries([["","Select district"],...state.data[f.dynamic].map((c) => [c.name, c.name])]) : f.options;
          ctl = `<select id="${id}" data-k="${f.k}">${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
        } else if (f.type === "law-links") {
          const selected = e[f.k] || [];
          const options = state.data.entries.filter((law) => law.id && law.id !== e.id);
          ctl = `<select id="${id}" data-k="${f.k}" multiple size="6">${options.map((law) => `<option value="${esc(law.id)}"${selected.includes(law.id) ? " selected" : ""}>${esc(law.en || law.th || law.id)}</option>`).join("")}</select><span class="hint">Use Ctrl or Command to select or deselect multiple documents.</span>`;
        } else if (f.type === "textarea") ctl = `<textarea id="${id}" data-k="${f.k}" rows="2" ${f.lang ? `lang="${f.lang}"` : ""}>${esc(v)}</textarea>`;
        else ctl = `<input id="${id}" data-k="${f.k}" type="${f.type}" value="${esc(v)}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.ph ? `placeholder="${esc(f.ph)}"` : ""} ${f.lang ? `lang="${f.lang}"` : ""} autocomplete="off" />`;
        return `<div class="field"><label for="${id}">${esc(f.label)}${f.opt ? '<span class="opt">optional</span>' : ""}</label>${ctl}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ""}</div>`;
      }
      function refreshPlots(e) {
        const query=$("plot-search").value.trim().toLowerCase();
        const select=$("f-plot");
        const options=[new Option("Choose…","")];
        for (const plot of plotChoices(e,plots)) {
          if (plot.id===e.plot || plot.search.includes(query)) options.push(new Option(plot.label,plot.id));
        }
        select.replaceChildren(...options);
        select.value=e.plot || "";
      }
      function showDistrictHint(e) {
        const district=districtFor(e,districts,state.data.cities);
        $("districtHint").textContent=district && district!==e.city ? "Pin lies in "+district+". Check the district." : "";
      }
      function onField(ev) {
        const e = cur(), k = ev.target.dataset.k;
        let v = ev.target.multiple ? [...ev.target.selectedOptions].map((option) => option.value) : ev.target.value;
        if (state.tab === "addresses" && ["street","streetTh"].includes(k)) delete e.road;
        if (["x", "y", "z"].includes(k)) { if (v === "") delete e[k]; else e[k] = Number(v); } else e[k] = v;
        if (state.tab==="addresses" && ["x","z"].includes(k)) refreshPlots(e);
        if (state.tab==="addresses" && k==="plot") {
          if (!v) delete e.plot;
          const sibling=v && state.data.entries.find(a=>a!==e && a.plot===v);
          if (sibling) {
            e.city=sibling.city;
            e.zoning=sibling.zoning || "";
          }
          renderEdit();
        }
        if (state.tab==="addresses" && ["x","z"].includes(k) &&
            !(e.plot && state.data.entries.some(a=>a!==e && a.plot===e.plot))) {
          e.city=districtFor(e,districts,state.data.cities);
          $("f-city").value=e.city;
        }
        if (state.tab==="addresses" && e.plot && ["city","zoning"].includes(k)) {
          for (const a of state.data.entries) if (a.plot===e.plot) a[k]=v;
        }
        if (state.tab==="addresses" && ["city","x","z"].includes(k)) showDistrictHint(e);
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
          if (!en || !th) return ui.toast("Give the city an English and a Thai name.", {kind:"error"});
          if (state.data.cities.some((c) => c.name === en)) return ui.toast("That city already exists.", {kind:"error"});
          state.data.cities.push({ name: en, th, flag:"" });
          $("fcity").innerHTML = `<option value="">All cities</option>` + state.data.cities.map((c) => `<option>${esc(c.name)}</option>`).join("");
          ui.toast("City added. Choose it in the City list, then save the draft.", {kind:"ok"});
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
          <p class="hint">One row per candidate or Vote No. The color is used for that person in every election chart. Choosing a name that exists already fills its color.</p>
          <datalist id="cand">${Object.keys(colors).map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist>
          <div style="display:grid;gap:8px">${rows}</div>
          <div><button type="button" class="btn" id="addrow"><i class="fa-solid fa-plus" aria-hidden="true"></i> Add candidate</button></div>
          <div class="field"><label for="e-winner">Confirmed winner <span class="opt">optional</span></label><input id="e-winner" type="text" data-k="winner" value="${esc(e.winner || "")}" placeholder="Exact candidate name" /><p class="hint">Enter the official winner when a runoff or other determination resolves the result. Leave blank for an ordinary result.</p></div>
          <div class="field"><label for="e-result-note">Result note <span class="opt">optional</span></label><textarea id="e-result-note" data-k="resultNote" rows="3" placeholder="For example, runoff results or an official determination">${esc(e.resultNote || "")}</textarea></div>`;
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
        if (state.tab === "laws") {
          e.ver = ""; e.status = "draft"; e.d = ""; e.fs2 = ""; e.file = "";
          delete e.effective; delete e.effectiveFs2; delete e.replaces; delete e.repeals;
        }
        if (state.tab === "departments") { e.key = ""; e.logo = ""; }
        if (state.tab === "elections") { e.no += 1; e.year += 1; delete e.winner; delete e.resultNote; e.results.forEach((r) => (r.votes = 0)); }
        state.data.entries.unshift(e); state.fresh.add(e._k); state.sel = 0; dirty(); renderList(); renderEdit();
      });
      $("del").addEventListener("click", async () => {
        const e = cur(); if (!e) return;
        if (!(await ui.confirm("It leaves the website after you publish. A backup is kept.", { title: "Delete this " + SETS[state.tab].label + "?", ok: "Delete", danger: true }))) return;
        state.data.entries.splice(state.sel, 1); state.sel = -1; dirty(); renderList(); renderEdit();
        ui.toast("Removed from the list. Save the draft to keep this change.");
      });
      $("save").addEventListener("click", async () => {
        const btn = $("save"); btn.disabled = true;
        const data = JSON.parse(JSON.stringify(state.data));
        if (state.tab === "wiki") { data.articles = data.entries; delete data.entries; data.articles.forEach((e) => delete e._k); } else data.entries.forEach((e) => delete e._k);
        const r = await post("/frozenserver2/_admin/api/set", { name: state.tab, data });
        btn.disabled = false;
        savedMsg(r);
        if (r.ok) { state.dirty = false; state.fresh = new Set(); const keep = state.sel; const n = state.tab; state.data = await loadSet(n); state.sel = Math.min(keep, state.data.entries.length - 1); if (n === "elections" || SETS[n].sort) state.sel = -1; renderList(); renderEdit(); updateState(); }
      });
      window.addEventListener("keydown", (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === "s" && state.tab !== "maps") { ev.preventDefault(); $(state.tab === "atlas" ? "saveatlas" : "save").click(); } });
      window.addEventListener("beforeunload", (ev) => { if (state.dirty && !ui.leaving) { ev.preventDefault(); ev.returnValue = ""; } });
      ui.guard(() => state.dirty);


      /* ---------- wiki articles ---------- */
      async function uploadPic(file, hint) {
        const ext = (file.name.split(".").pop() || "").toLowerCase();
        const base = (hint || file.name.replace(/\.[^.]+$/, "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "picture";
        const r = await post(`/frozenserver2/_admin/api/wiki-image?name=${encodeURIComponent(base)}&ext=${ext}`, null, file);
        if (!r.ok) { savedMsg(r); return null; }
        ui.toast("Picture uploaded. Save the draft to include it." + (r.note ? " " + r.note : ""), {kind:"ok"});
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
            <li><b>Pictures.</b> Press <b>Picture</b>, choose a file, and type a caption. It is made smaller (WebP) and copied into <code>img/wiki/</code>. Pictures on consecutive lines become a gallery. Add <code>{right}</code> after a picture to display it as a small image on the right.</li>
            <li><b>See also and outside links</b> (optional). Tick related articles. Outside links are pages outside the wiki, like a Facebook post.</li>
            <li><b>Save draft.</b> The admin checks the article (see the warnings below). If something is wrong, the admin explains the problem and leaves the draft unsaved. Review the saved draft in Preview, then publish when ready.</li>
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
                ${row("[[city-hanyang|ฮันยาง]]", "A link to another article with your own words. Readers see a preview when they hover over the link.")}
                ${row("[ข่าว](news.html)  [Facebook](https://…)", "A link to another page of the site, or to anywhere on the web (opens in a new tab).")}
                ${row("- item", "A bullet list. Every line that starts with - is one item.")}
                ${row("1. item", "A numbered list.")}
                ${row("> words", "A quote.")}
                ${row("text^[where it comes from]", "A footnote: a small [1] in the text, and the note listed under References. The note can hold links.")}
                ${row(":::note  …  :::", "A highlighted box. Also :::warning (amber edge) and :::tip (green edge). Put ::: alone on the closing line.")}
                ${row(":::hat Main article: [[web-name]]", "A small italic line under a heading, like Wikipedia's hatnotes.")}
                ${row("![caption](img/wiki/file.webp)", "A picture with a caption. Add {right} or {left} after it to display a small image on either side.")}
                ${row("| A | B |  then  | --- | --- |", "A table. Use the first line for the header, the second line for dashes, and one line for each row that follows.")}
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
              <li>Articles are in <b>Thai</b>. Put the English name in parentheses after the first mention: <code>**ศาลกลาง** (Central Court, ตัวย่อ **CC**)</code>.</li>
              <li>The first sentence says what the subject is. The first paragraph should make sense alone.</li>
              <li><b>Only write what is known.</b> If a date or fact is unknown, leave it out instead of guessing. Mark opinions and analysis with a note box.</li>
              <li><b>Dates</b>: <code>3 พฤษภาคม 2023</code> (Christian Era year). FS2 calendar dates are <code>DD.MM.YYYY</code>, like <code>06.11.0004</code>, and are labeled "ตามปฏิทิน FS2".</li>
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
            <div class="field"><label for="w-alias">Other names <span class="opt">optional, separated by commas</span></label><input id="w-alias" type="text" data-wlist="aliases" lang="th" value="${esc((e.aliases || []).join(", "))}" placeholder="FS2, โลกโฟรเซน" /><span class="hint">Searching for or linking to any of these names opens this article (like a Wikipedia redirect).</span></div>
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

          <div class="field"><label for="w-place">Map card</label>
            <select id="w-place" data-w="place"><option value="">No card</option>${places.map(p => `<option value="${esc(p.id)}"${p.id === e.place ? " selected" : ""}>${esc(p.type)} · ${esc(p.name)}${p.type !== "address" && !p.visible ? " (private)" : ""}</option>`).join("")}</select>
            <span class="hint">Cards update with the directory and map. Private features stay hidden on the published wiki.</span>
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
            ui.alert(`<code>## Title</code> a section, <code>### Title</code> a smaller one, <code>**bold**</code>, <code>*italic*</code>, <code>- item</code> a list, <code>&gt; quote</code>. Link to another article with <code>[[web-name|words]]</code> (use the dropdown). A picture is <code>![caption](img/wiki/file.webp)</code>; add <code>{right}</code> after it to display a small image on the right. Pictures on consecutive lines become a gallery. <code>:::note</code> … <code>:::</code> makes a highlighted box. <code>:::hat Main article: [[web-name]]</code> is a small italic note under a heading. <code>text^[a source]</code> adds a numbered footnote that is listed under References at the bottom. Red links point to articles that do not exist yet.`, {title:"Writing an article", html:true});
          }
        }));
      }

      /* ---------- maps ---------- */
      let maps = null;
      const speedForm=$("routing-speeds"), speedInputs=[...speedForm.querySelectorAll("input")];
      function updateSpeedState() {
        const saved=routingSpeeds(maps?.routingSpeeds);
        state.dirty=speedInputs.some(input=>input.valueAsNumber!==saved[input.name]);
        speedForm.querySelector("button").disabled=!maps || !state.dirty;
        $("speed-state").textContent=state.dirty?"Unsaved changes":"All changes saved";
      }
      speedForm.oninput=updateSpeedState;
      speedForm.onsubmit=async event=>{
        event.preventDefault();
        if (!maps) return;
        const speeds=Object.fromEntries(speedInputs.map(input=>[input.name,input.valueAsNumber]));
        if (!Object.values(speeds).every(validRoutingSpeed))
          return ui.toast("Enter a positive speed for each travel method.",{kind:"error"});
        const data={...maps,routingSpeeds:speeds};
        speedForm.inert=true;
        try {
          const result=await post("/frozenserver2/_admin/api/set",{name:"maps",data});
          if (result.ok) {
            maps=data;
            if (state.tab==="maps") updateSpeedState();
          }
          savedMsg(result,"Navigation speeds saved as a draft.");
        } catch (error) {
          ui.alert(error.message,{title:"Could not save navigation speeds",error:true});
        } finally { speedForm.inert=false; }
      };
      const worldImport = mapImport.bind({
        source:$("w-zoom"), terrain:$("w-detail"), line:$("w-line"), file:$("w-src"),
        current:$("worldnow"), check:$("w-check")
      });
      const parseLine = mapImport.parseLine;
      const syncCity = mapImport.resizeBox($("m-resize"),$("m-line"),"City coverage");
      let directory = [], editing = "", flagURL = "", picture = null;
      const cityMap = name => maps.maps.find(m=>m.city===name);
      const cityRecord = name => directory.find(c=>c.name===name);
      async function loadMaps() {
        const [mapData,addresses] = await Promise.all([api("maps"),api("addresses")]);
        maps = mapData;
        if (!state.dirty) {
          const saved=routingSpeeds(maps.routingSpeeds);
          for (const input of speedInputs) input.value=saved[input.name];
        }
        updateSpeedState();
        directory = addresses.cities;
        const names = new Set([...maps.maps.map(m=>m.city),...directory.map(c=>c.name)]);
        const rows = [...names].map(name=>{
          const m = cityMap(name);
          const box = m && mapImport.bounds(m);
          return `<tr><td>${flagImg(name,directory)} ${esc(name)}</td>
            <td>${m ? `<img src="/frozenserver2/${esc(m.img)}" alt="" />` : "No map"}</td>
            <td class="num">${box ? box.x0+", "+box.z0+"<br>→ "+box.x1+", "+box.z1 : "—"}</td>
            <td class="num">${box ? box.bw+" × "+box.bh+" blocks<br>"+m.w+" × "+m.h+" px · "+m.scale+":1" : "—"}</td>
            <td><button class="btn sm" data-city="${esc(name)}" type="button">Edit / resize</button>
            ${m ? `<button class="btn sm danger" data-remove="${esc(name)}" type="button">Remove map</button>` : ""}</td></tr>`;
        });
        $("maptable").innerHTML = `<thead><tr><th>City</th><th>Map</th><th>Top left → bottom right</th><th>Size</th><th></th></tr></thead><tbody>${rows.join("")}</tbody>`;
        worldImport.showCurrent(maps.world, maps.maps);
        editCity(editing);
      }
      function showFlag() {
        if (flagURL) URL.revokeObjectURL(flagURL);
        const file = $("m-flag").files[0];
        flagURL = file ? URL.createObjectURL(file) : "";
        const img = $("m-flag-preview");
        const src = flagURL || (editing && flagSource(editing,directory));
        img.hidden = !src;
        img.onerror = ()=>{img.hidden=true;};
        if (src) img.src=src;
        else img.removeAttribute("src");
      }
      $("m-flag").onchange=showFlag;
      function editCity(name) {
        editing=name;
        const m=cityMap(name);
        $("cityform-title").textContent=name ? "Edit "+name : "New city";
        $("m-city").readOnly=!!name;
        $("m-city").value=name;
        $("m-th").value=cityRecord(name)?.th || "";
        $("m-file").value=$("m-flag").value="";
        picture=null;
        $("m-line").value=m ? mapImport.bounds(m).line : "";
        $("m-zoom").value=String(m?.scale || 2);
        showFlag();
        syncCity();
        checkCity();
      }
      function openCity(name) {
        editCity(name);
        $("cityform-title").scrollIntoView({behavior:"smooth"});
        if (!name) $("m-city").focus({preventScroll:true});
      }
      $("m-new").onclick=()=>openCity("");
      $("maptable").onclick=async event=>{
        const button=event.target.closest("button");
        if (!button) return;
        if (button.dataset.city) return openCity(button.dataset.city);
        const name=button.dataset.remove;
        if (!await ui.confirm("The city and its addresses stay in the directory.", {title:"Remove the map of "+name+"?",ok:"Remove map",danger:true})) return;
        const data={...maps,maps:maps.maps.filter(m=>m.city!==name)};
        const result=await post("/frozenserver2/_admin/api/set",{name:"maps",data});
        savedMsg(result);
        if (result.ok) await loadMaps();
      };

      function cityInput() {
        const line=parseLine($("m-line").value);
        const file=$("m-file").files[0];
        const existing=cityMap(editing);
        if (!line) {
          const partial=[...$("m-resize").querySelectorAll("input")].some(input=>input.value || input.validity.badInput);
          if (file || partial || existing || $("m-line").value.trim()) return {error:"Enter valid top-left and bottom-right corners."};
          return {hint:"This city will be available in Addresses and Land & Roads. Add coverage to show it on the map."};
        }
        if (!file && existing && existing.x0===line.x0 && existing.z0===line.z0 &&
            existing.blocksW===line.bw && existing.blocksH===line.bh)
          return {hint:"Keeping the current city image. Change the corners to crop a new one."};
        const world=maps.world;
        const scale=file ? Number($("m-zoom").value) : world && world.scale/2**(world.minLevel || 0);
        const {x0,z0,bw,bh}=line;
        if (!file && (!world || x0<world.x0 || z0<world.z0 || x0+bw>world.x0+world.w/world.scale || z0+bh>world.z0+world.h/world.scale))
          return {error:"This area extends beyond the saved world. Expand the world first or upload a city image."};
        const w=bw*scale,h=bh*scale;
        if (w*h>80e6 || w>16383 || h>16383) return {error:"Choose a smaller area or a lower-resolution city export."};
        if (file && !picture) return {error:"Reading the city image…"};
        if (file && !picture.w) return {error:"Could not read the city image."};
        if (file && (picture.w!==w || picture.h!==h))
          return {error:"Expected "+w+" × "+h+" px. Your image is "+picture.w+" × "+picture.h+" px. Check the corners and zoom."};
        const hint=file ? "Size matches. "+w+" × "+h+" px at "+scale+":1." :
          "Crop from saved world tiles at "+scale+":1 ("+w+" × "+h+" px). The next full world import refreshes this area at source resolution.";
        return {hint,file,map:{x0,z0,blocksW:bw,blocksH:bh,scale}};
      }
      function checkCity() {
        const result=cityInput();
        $("m-check").textContent=result.error || result.hint;
        $("m-check").dataset.ok=result.error ? "false" : result.map ? "true" : "";
        $("m-zoom").disabled=!$("m-file").files.length;
        if (!result.file && result.map) $("m-zoom").value=String(result.map.scale);
      }
      $("m-line").addEventListener("input",checkCity);
      $("m-line").addEventListener("change",checkCity);
      $("m-zoom").onchange=checkCity;
      $("m-file").onchange=()=>{
        const file=$("m-file").files[0];
        picture=null;
        if (file) {
          const image=new Image();
          const url=URL.createObjectURL(file);
          image.onload=image.onerror=()=>{
            URL.revokeObjectURL(url);
            if ($("m-file").files[0]!==file) return;
            picture={w:image.naturalWidth,h:image.naturalHeight};
            checkCity();
          };
          image.src=url;
        }
        if (file && !$("m-city").value) $("m-city").value=file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g," ").replace(/\b\w/g,c=>c.toUpperCase());
        checkCity();
      };
      async function cropWorld(map) {
        const world=maps.world, level=world.minLevel || 0, tile=world.tile;
        const left=(map.x0-world.x0)*map.scale, top=(map.z0-world.z0)*map.scale;
        const canvas=document.createElement("canvas");
        canvas.width=map.blocksW*map.scale;
        canvas.height=map.blocksH*map.scale;
        const ctx=canvas.getContext("2d");
        for (let y=Math.floor(top/tile);y*tile<top+canvas.height;y++) {
          for (let x=Math.floor(left/tile);x*tile<left+canvas.width;x++) {
            const image=new Image();
            image.src="/frozenserver2/"+world.tiles+"/"+level+"/"+x+"_"+y+".webp";
            await image.decode();
            ctx.drawImage(image,x*tile-left,y*tile-top);
          }
        }
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",0.9));
        if (!blob) throw Error("Could not create the crop. Try a smaller area.");
        return blob;
      }
      $("m-save").onclick=async()=>{
        const name=$("m-city").value.trim(), th=$("m-th").value.trim();
        const flag=$("m-flag").files[0];
        const input=cityInput();
        if (!name || (!th && (!editing || cityRecord(editing) || flag))) return ui.toast("Enter English and Thai city names.",{kind:"error"});
        if (flag?.size>5e6) return ui.toast("Choose a flag up to 5 MB.",{kind:"error"});
        if (!editing && [...directory.map(c=>c.name),...maps.maps.map(m=>m.city)].some(n=>n.toLowerCase()===name.toLowerCase()))
          return ui.toast("This city exists. Choose Edit / resize in the list.",{kind:"error"});
        if (input.error) return ui.toast(input.error,{kind:"error"});
        const payload={name,th,create:!editing,map:input.map};
        const dismiss=ui.toast("Saving city draft…",{ms:0});
        $("mapsview").inert=true;
        $("workspace").inert=true;
        try {
          if (input.map) {
            const image=input.file || await cropWorld(input.map);
            const upload=await post("/frozenserver2/_admin/api/map-picture",null,image);
            if (!upload.ok) return savedMsg(upload);
            input.map.img=upload.img;
          }
          if (flag) {
            const upload=await post("/frozenserver2/_admin/api/city-flag",null,flag);
            if (!upload.ok) return savedMsg(upload);
            payload.flag=upload.img;
          }
          const result=await post("/frozenserver2/_admin/api/city",payload);
          if (!result.ok) return savedMsg(result);
          editing=name;
          await loadMaps();
          savedMsg(result,name+" saved as a draft.");
        } catch (error) {
          ui.alert(error.message,{title:"Check city map and connection",error:true});
        } finally {
          dismiss();
          $("mapsview").inert=false;
          $("workspace").inert=false;
        }
      };
      $("w-save").addEventListener("click", async () => {
        const line = parseLine($("w-line").value), src = $("w-src").files[0];
        if (!src || !line) return ui.toast("Choose a picture and paste the Rendered line.", {kind:"error"});
        if (!worldImport.validate()) return ui.toast($("w-check").textContent, {kind:"error"});
        const btn = $("w-save"); btn.disabled = true; const old = btn.innerHTML; btn.textContent = "Cutting tiles… Please wait.";
        const dismiss = ui.toast("Generating world tiles. Keep this page open.", {ms:0});
        const r = await post("/frozenserver2/_admin/api/world-tiles?options=" + encodeURIComponent(JSON.stringify({ x0: line.x0, z0: line.z0, bw: line.bw, bh: line.bh, scale: Number($("w-zoom").value), worldScale: Number($("w-detail").value) })), null, src);
        btn.disabled = false; btn.innerHTML = old;
        dismiss();
        if (!r.ok) return savedMsg(r);
        if (r.skipped.length) ui.alert(mapImport.summary(r), {title:"Check skipped city maps"});
        else savedMsg(r, mapImport.summary(r));
        loadMaps();
      });

      switchTab((location.hash || "#announcements").slice(1) in { ...SETS, atlas: 1, maps: 1 } ? location.hash.slice(1) : "announcements");
