      import { BLOCK, DEFAULTS, PRESETS, styleOf, STATUSES, buildSign, drawCanvas, toSVG, paintCanvas, svgFile, extensionsOf, signStops } from "/frozenserver2/_admin/transit-render.js";
      import { buildOverview, OVERVIEW_DEFAULTS, overviewCols, nameSides } from "/frozenserver2/_admin/transit-overview.js";
      import { mountMap } from "/frozenserver2/_admin/transit-editor.js";
      import { mapOf } from "/frozenserver2/_admin/transit-map.js";

      const $ = (s, el = document) => el.querySelector(s);
      const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const textOn = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 160 ? "#0b1a36" : "#fff"; };

      let data = null, saved = "";
      let view = "signs", current = { signs: null, lines: null, stations: null, map: null };
      let mapEd = null;
      let zoom = 0; // 0 = fit the board
      let showGrid = true;

      /* ---------- loading and saving ---------- */
      /* ---------- plans: other copies of the network, each stored privately in the database ---------- */
      let plan = new URLSearchParams(location.search).get("plan") || ""; // "" = the main network
      let plans = [];
      const setName = () => (plan ? `transit:${plan}` : "transit");
      async function loadPlans() {
        plans = await workspaceFetch("/frozenserver2/_admin/api/transit-plans", { cache: "no-store" }).then((r) => r.json()).catch(() => []);
        if (!Array.isArray(plans)) plans = []; // an admin started before plans existed
        if (plan && !plans.some((p) => p.id === plan)) plan = "";
        const sel = $("#plan");
        sel.innerHTML = `<option value="">Main network (on the website)</option>`
          + (plans.length ? `<optgroup label="Plans">${plans.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</optgroup>` : "")
          + `<option value="__new">+ New plan…</option>`;
        sel.value = plan;
        sel.classList.toggle("isplan", !!plan);
        $("#plandel").hidden = !plan;
        const cur = plans.find((p) => p.id === plan);
        $("#plannote").hidden = !plan;
        $("#plannote").innerHTML = cur ? `You are editing the plan <b>${esc(cur.name)}</b>. It is saved apart from the main network, and it is not on the website.` : "";
        history.replaceState(null, "", plan ? `?plan=${encodeURIComponent(plan)}` : location.pathname);
      }
      async function openPlan(id) {
        plan = id;
        await loadPlans(); await load(); render();
      }
      $("#plan").addEventListener("change", async (e) => {
        const v = e.target.value;
        e.target.value = plan; // stays as it is until the switch goes through
        if (dirty() && !(await ui.confirm("The changes you have not saved will be lost.", { title: "Throw away the unsaved changes?", ok: "Throw away", danger: true }))) return;
        if (v === "__new") {
          $("#newplan").returnValue = "";
          $("#npname").value = "";
          $("#newplan button[value=ok]").disabled = true;
          $("#newplan").showModal();
          return;
        }
        await openPlan(v);
      });
      $("#plandel").addEventListener("click", async () => {
        const cur = plans.find((p) => p.id === plan);
        if (!cur || !(await ui.confirm("You can recover recent versions in History.", { title: `Delete the plan “${cur.name}”?`, ok: "Delete plan", danger: true }))) return;
        const r = await workspaceFetch(`/frozenserver2/_admin/api/transit-plan-delete?id=${encodeURIComponent(plan)}`, { method: "POST", headers: { "X-Admin": "1" } });
        if (!r.ok) { ui.toast("The plan could not be deleted.", { kind: "error" }); return; }
        ui.toast(`Plan “${cur.name}” deleted.`, { kind: "ok" });
        await openPlan("");
      });
      /** a copy of the main network with only its open stops (and the stations, footpaths and lines they keep) */
      function openOnly(src) {
        const d = JSON.parse(JSON.stringify(src));
        d.lines = d.lines.map((l) => ({ ...l, stops: l.stops.filter((p) => p.status === "open") })).filter((l) => l.stops.length);
        d.lines.forEach((l) => { if (l.overview) delete l.overview.here; }); // a stop number from the old list of stops
        const used = new Set(d.lines.flatMap((l) => l.stops.map((p) => p.st)));
        d.stations = d.stations.filter((s) => used.has(s.id)).map((s) => (s.walk ? { ...s, walk: s.walk.filter((w) => used.has(w)) } : s));
        d.signs = []; // signs point at stops by their place in the old list
        return d;
      }
      /** nothing on it, but the main network's canvas size, colors and legend */
      function blankFrom(src) {
        const map = Object.fromEntries(Object.entries(src.map || {}).filter(([k]) => !["nodes", "segs", "shapes", "texts", "icons"].includes(k)));
        return { stations: [], lines: [], signs: [], map };
      }
      $("#npname").addEventListener("input", event => {
        $("#newplan button[value=ok]").disabled = !event.target.value.trim();
      });
      $("#newplan").addEventListener("close", async () => {
        if ($("#newplan").returnValue !== "ok") return;
        const name = $("#npname").value.trim();
        if (!name) return;
        const from = document.querySelector('input[name="npfrom"]:checked').value;
        let id = slug(name) || "plan";
        for (let k = 2; plans.some((p) => p.id === id) || id === "transit"; k++) id = `${slug(name) || "plan"}-${k}`;
        const main = await (await workspaceFetch("/frozenserver2/_admin/api/set?name=transit", { cache: "no-store" })).json();
        const d = from === "blank" ? blankFrom(main) : openOnly(main);
        d.plan = { name, from, made: new Date().toISOString().slice(0, 10) };
        const r = await workspaceFetch("/frozenserver2/_admin/api/set", { method: "POST", headers: { "X-Admin": "1", "Content-Type": "application/json" }, body: JSON.stringify({ name: `transit:${id}`, data: d }) });
        const body = await r.json().catch(() => ({ ok: false, errors: ["The admin did not answer."] }));
        if (!body.ok) { await ui.alert((body.errors || []).join("\n"), { title: "Could not create the plan", error: true }); return; }
        ui.toast(`Plan “${name}” created.`, { kind: "ok" });
        await openPlan(id);
      });

      async function load() {
        const d = await (await workspaceFetch(`/frozenserver2/_admin/api/set?name=${encodeURIComponent(setName())}`, { cache: "no-store" })).json();
        d.lines ||= []; d.stations ||= []; d.signs ||= [];
        mapOf(d); // fill in settings added since the last save, so they do not count as a change
        data = d; saved = JSON.stringify(d);
        for (const k of Object.keys(current)) if (!list(k).some((x) => key(k, x) === current[k])) current[k] = list(k)[0] ? key(k, list(k)[0]) : null;
      }
      const list = (v) => data[v === "map" ? "stations" : v];
      const key = (v, x) => (v === "lines" ? x.code : x.id);
      const getCur = () => list(view).find((x) => key(view, x) === current[view]) || null;

      function dirty() {
        const d = JSON.stringify(data) !== saved;
        $("#save").disabled = !d; $("#undo").disabled = !d;
        $("#state").innerHTML = d ? "<b>Unsaved changes.</b> Save to keep them." : "Everything is saved.";
        return d;
      }
      function changed() { dirty(); renderList(); }

      $("#save").addEventListener("click", async () => {
        $("#save").disabled = true;
        const r = await workspaceFetch("/frozenserver2/_admin/api/set", { method: "POST", headers: { "X-Admin": "1", "Content-Type": "application/json" }, body: JSON.stringify({ name: setName(), data }) });
        const body = await r.json().catch(() => ({ ok: false, errors: ["The admin did not answer."] }));
        if (!body.ok) {
          dirty();
          return ui.alert(body.errors.join("\n"), {title:"Could not save transit changes", error:true});
        }
        ui.toast(plan ? "Private plan saved." : "Network draft saved. Preview before publishing.", {kind:"ok"});
        await load();
        render();
      });
      $("#undo").addEventListener("click", async () => { if (!(await ui.confirm("Everything goes back to how it was when you last saved.", { title: "Throw away the unsaved changes?", ok: "Throw away", danger: true }))) return; data = JSON.parse(saved); render(); ui.toast("Changes thrown away."); });
      window.addEventListener("beforeunload", (e) => { if (dirty() && !ui.leaving) e.preventDefault(); });
      ui.guard(() => dirty());

      /* ---------- side list ---------- */
      const stationName = (id) => data.stations.find((s) => s.id === id)?.en || id;
      const lineChip = (l) => `<span class="chip" style="background:${l.color};color:${textOn(l.color)}">${esc(l.code)}</span>`;
      /** station codes, so "LM05", "lm 05", "LM5" or "05a" find the station (or the line) */
      const codesOf = (x) => {
        const stops = view === "lines" ? x.stops.map((p) => [x, p]) : view === "signs" ? [] : data.lines.flatMap((l) => l.stops.filter((p) => p.st === x.id).map((p) => [l, p]));
        return stops.flatMap(([l, p]) => { const n = String(p.n || ""), short = n.replace(/^0+(?=\w)/, ""); return [l.code + n, l.code + short, n]; });
      };
      const squash = (t) => t.toLowerCase().replace(/[\s·\-]+/g, "");
      // a whole code ("LM05") finds just that station; part of one ("LM0") finds every code starting with it
      const exact = (x, q) => { const sq = squash(q); return !!sq && codesOf(x).some((c) => squash(c) === sq); };
      function matches(x, q, anyExact) {
        if (JSON.stringify(x).toLowerCase().includes(q)) return true;
        const sq = squash(q);
        return anyExact ? exact(x, q) : sq.length > 2 && codesOf(x).some((c) => squash(c).startsWith(sq));
      }
      function renderList() {
        const q = $("#q").value.trim().toLowerCase();
        const anyExact = !!q && list(view).some((x) => exact(x, q));
        let items = list(view).filter((x) => !q || matches(x, q, anyExact));
        if (view === "map") items = [...items].sort((a, b) => (!!data.map?.nodes?.[a.id] - !!data.map?.nodes?.[b.id]) || a.en.localeCompare(b.en));
        const row = (x) => {
          const k = key(view, x);
          let inner;
          if (view === "signs") {
            const l = data.lines.find((l) => l.code === x.line);
            inner = `${l ? lineChip(l) : ""}<span class="txt"><span class="ttl">${esc(x.name || "Untitled sign")}</span><span class="isub">${x.bw ?? DEFAULTS.bw} × ${x.bh ?? DEFAULTS.bh} blocks · ${(x.bw ?? DEFAULTS.bw) * BLOCK} × ${(x.bh ?? DEFAULTS.bh) * BLOCK} px</span></span>`;
          } else if (view === "lines") {
            inner = `${lineChip(x)}<span class="txt"><span class="ttl">${esc(x.name)}</span><span class="isub">${x.stops.length} stop${x.stops.length === 1 ? "" : "s"} · ${{ underground: "underground", elevated: "elevated" }[x.level] || "ground level"}${x.loop ? " · loop" : ""}${x.kind === "intercity" ? " · intercity" : ""}</span></span>`;
          } else if (view === "map") {
            const placed = !!data.map?.nodes?.[x.id];
            const on = data.lines.flatMap((l) => l.stops.filter((p) => p.st === x.id).map((p) => l.code + p.n));
            inner = `<span class="dot ${placed ? "on" : ""}" aria-hidden="true"></span><span class="txt"><span class="ttl">${esc(x.en || x.id)}</span><span class="isub">${placed ? "On the map" : "Not on the map: click to place"}${on.length ? " · " + on.join(" · ") : ""}</span></span>`;
          } else {
            const on = data.lines.flatMap((l) => l.stops.filter((p) => p.st === x.id).map((p) => l.code + p.n));
            inner = `<span class="txt"><span class="ttl">${esc(x.en || "New station")}</span><span class="isub">${on.join(" · ") || "Not on any line"}${x.th ? ` · <span lang="th">${esc(x.th)}</span>` : ""}</span></span>`;
          }
          return `<li><button type="button" data-k="${esc(k)}" aria-current="${k === current[view]}">${inner}</button></li>`;
        };
        $("#items").innerHTML = items.map(row).join("") || `<li class="empty">Nothing here yet.</li>`;
      }
      $("#items").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-k]"); if (!b) return;
        current[view] = b.dataset.k;
        if (view === "map" && mapEd) { mapEd.pick(b.dataset.k); renderList(); return; }
        render();
      });
      $("#q").addEventListener("input", renderList);
      document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => { view = b.dataset.view; $("#q").value = ""; render(); }));

      $("#new").addEventListener("click", () => {
        if (view === "signs") {
          if (!data.lines.length) return ui.toast("Add a line first: a sign belongs to a line.", { kind: "error" });
          const base = data.lines.find((l) => l.code === getCur()?.line) || data.lines[0];
          let id = slug(base.name) + "-sign", n = 1;
          while (data.signs.some((s) => s.id === id)) id = slug(base.name) + "-sign-" + ++n;
          data.signs.push({ id, name: base.name + " sign", line: base.code, bw: 3, bh: 1 });
          current.signs = id;
        } else if (view === "lines") {
          let code = "NEW", n = 1;
          while (data.lines.some((l) => l.code === code)) code = "NEW" + ++n;
          data.lines.push({ code, name: "New Line", color: "#0b5cab", kind: "fmrt", level: "ground", loop: false, stops: [] });
          current.lines = code;
        } else {
          let id = "new-station", n = 1;
          while (data.stations.some((s) => s.id === id)) id = "new-station-" + ++n;
          data.stations.push({ id, en: "", th: "" });
          current.stations = id;
        }
        render();
      });

      /* ---------- the whole page ---------- */
      function render() {
        document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-current", String(b.dataset.view === view)));
        $("#new span").textContent = { signs: "New sign", lines: "New line", stations: "New station", map: "" }[view];
        $("#new").hidden = view === "map";
        renderList();
        const x = getCur();
        const pane = $("#pane");
        if (mapEd) { mapEd.destroy(); mapEd = null; }
        if (view === "map") {
          mapEd = mountMap(pane, {
            data: () => data, changed, dirty, download, stationName, refreshList: renderList,
            onSelect: (id) => { current.map = id; renderList(); },
          });
        } else if (!x) pane.innerHTML = `<p class="hint">Pick something on the left, or make a new one.</p>`;
        else if (view === "signs") renderSign(pane, x);
        else if (view === "lines") renderLine(pane, x);
        else renderStation(pane, x);
        dirty();
      }

      /* ---------- small form helpers ---------- */
      // fields: [key, label, kind, extra]
      function field(obj, [k, label, kind = "text", ex = {}]) {
        const v = obj[k] ?? ex.def ?? styleOf(obj)[k] ?? "";
        const id = "f-" + k;
        if (kind === "check") return `<label class="f check ${ex.wide ? "wide" : ""}"><input type="checkbox" id="${id}" data-k="${k}" data-kind="check" ${v ? "checked" : ""}/> <span>${label}</span></label>`;
        let input;
        if (kind === "select") input = `<select id="${id}" data-k="${k}" data-kind="${ex.num ? "num" : "text"}">${ex.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? "selected" : ""}>${esc(ol)}</option>`).join("")}</select>`;
        else if (kind === "color") input = `<span class="colorrow"><input type="color" id="${id}" data-k="${k}" data-kind="text" value="${esc(v)}"/><input type="text" data-k="${k}" data-kind="text" value="${esc(v)}" aria-label="${label} (hex)" spellcheck="false"/></span>`;
        else if (kind === "num") input = `<input type="number" id="${id}" data-k="${k}" data-kind="num" value="${esc(v)}" ${ex.min !== undefined ? `min="${ex.min}"` : ""} ${ex.max !== undefined ? `max="${ex.max}"` : ""} step="${ex.step || 1}"/>`;
        else input = `<input type="text" id="${id}" data-k="${k}" data-kind="text" value="${esc(v)}" ${ex.lang ? `lang="${ex.lang}"` : ""} ${ex.ph ? `placeholder="${esc(ex.ph)}"` : ""} spellcheck="false"/>`;
        return `<label class="f ${ex.wide ? "wide" : ""}" for="${id}"><span>${label}</span>${input}</label>`;
      }
      function bindFields(root, obj, after) {
        root.querySelectorAll("[data-k]").forEach((el) => {
          el.addEventListener(el.type === "checkbox" || el.tagName === "SELECT" ? "change" : "input", () => {
            const k = el.dataset.k;
            let v = el.type === "checkbox" ? el.checked : el.value;
            if (el.dataset.kind === "num") { if (el.value === "") return; v = Number(el.value); if (!Number.isFinite(v)) return; }
            obj[k] = v;
            if (el.type === "color") root.querySelector(`input[type="text"][data-k="${k}"]`).value = v;
            if (el.type === "text" && root.querySelector(`input[type="color"][data-k="${k}"]`) && /^#[0-9a-f]{6}$/i.test(v)) root.querySelector(`input[type="color"][data-k="${k}"]`).value = v;
            after(k, v);
          });
        });
      }

      /* ---------- signs ---------- */
      let lastBuilt = null;
      function renderSign(pane, sign) {
        const line = data.lines.find((l) => l.code === sign.line);
        const exts = line ? extensionsOf(line) : [];
        if (sign.ext && !exts.some((e) => e.name === sign.ext)) delete sign.ext;
        // the stops this sign can show: the main line, or the chosen extension from its junction out
        const stopOpts = signStops(line, sign.ext).map((p) => [line.stops.indexOf(p), `${line.code}${p.n} · ${stationName(p.st)}${p.status !== "open" ? ` (${STATUSES[p.status] || p.status})` : ""}`]);
        const loop = !!line?.loop && !sign.ext;
        const groups = [
          ["Sign", [
            ["name", "Name", "text", { wide: true }],
            ["line", "Line", "select", { wide: true, options: data.lines.map((l) => [l.code, `${l.code} · ${l.name}`]) }],
            ...(exts.length ? [["ext", "Part of the line", "select", { wide: true, def: "", options: [["", "Main line (without extensions)"], ...exts.map((e) => [e.name, `${e.name}${e.junction ? ` (from ${stationName(e.junction)})` : ""}`])] }]] : []),
            ["openOnly", "Only open stations", "check", { wide: true }],
            ["bw", "Width (blocks)", "num", { min: 1, max: 16 }],
            ["bh", "Height (blocks)", "num", { min: 1, max: 16 }],
            ...(loop ? [["top", "Top-left stop", "select", { num: true, wide: true, options: stopOpts }]] : [
              ["from", "First stop", "select", { num: true, options: stopOpts }],
              ["to", "Last stop", "select", { num: true, options: [[-1, "The last stop"], ...stopOpts] }],
            ]),
            ["reverse", loop ? "Run the other way" : "Reverse the line", "check", { wide: true }],
          ]],
          ["You are here", [
            ["here", "Station", "select", { num: true, wide: true, options: [[-1, "None (same sign for every station)"], ...stopOpts] }],
            ...(loop ? [] : [["hereText", "Marker text", "text", { wide: true }]]),
          ]],
          ["Labels", [
            ["codes", "Show codes like [LM03]", "check", { wide: true }],
            ["codeBreak", "Code on its own line", "check", { wide: true }],
            ["wrap", "Letters per line", "num", { min: 4, max: 80 }],
            ["font", "Text size", "num", { min: 6, max: 120 }],
            ["weight", "Weight", "select", { num: true, options: [[400, "Regular"], [500, "Medium"], [600, "Semibold"], [700, "Bold"]] }],
            ["angle", "Angle (°)", "num", { min: 0, max: 90 }],
          ]],
          ["Line and stations", [
            ["spacing", "Station spacing", "num", { min: 20, max: 1000, step: 5 }],
            ["thick", "Line thickness", "num", { min: 2, max: 200 }],
            ["r", "Circle radius", "num", { min: 2, max: 200 }],
            ["ring", "Circle outline", "num", { min: 0, max: 40, step: 0.5 }],
            ...(loop ? [["corner", "Corner radius", "num", { min: 4, max: 400 }], ["rowGap", "Row distance (0 = auto)", "num", { min: 0, max: 2000, step: 5 }]] : []),
          ]],
          ["Transfer bars", [
            ["bars", "Show transfer bars", "check", { wide: true }],
            ["barW", "Bar width", "num", { min: 1, max: 100 }],
            ["barH", "Bar length", "num", { min: 1, max: 400 }],
            ["barGap", "Gap between bars", "num", { min: 0, max: 100 }],
            ["barTop", "Gap below the line", "num", { min: 0, max: 200 }],
          ]],
          ["Canvas", [
            ["pad", "Edge margin (px)", "num", { min: 0, max: 200 }],
            ["fit", "Size (% of fit)", "num", { min: 10, max: 100 }],
            ["bg", "Background", "color"],
            ["ink", "Text and outlines", "color"],
          ]],
        ];
        pane.innerHTML = `
          <div class="signed">
            <div class="stage">
              <div class="stage-bar">
                <b id="px"></b><span class="grow"></span>
                <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="grid" ${showGrid ? "checked" : ""}/> Block lines</label>
                <button class="iconbtn" id="zout" type="button" aria-label="Zoom out"><i class="fa-solid fa-minus"></i></button>
                <span id="zl" style="min-width:52px;text-align:center"></span>
                <button class="iconbtn" id="zin" type="button" aria-label="Zoom in"><i class="fa-solid fa-plus"></i></button>
                <button class="btn sm" id="zfit" type="button">Fit</button>
              </div>
              <div class="board" id="board"><div class="frame" id="frame"><canvas id="cv"></canvas><div class="blocks" id="blocks"></div></div></div>
              <div class="readout" id="readout"></div>
              <div class="exports">
                <button class="btn primary sm" id="png" type="button"><i class="fa-solid fa-download" aria-hidden="true"></i> Download PNG for image2map</button>
                <button class="btn sm" id="copy" type="button"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy picture</button>
                <button class="btn sm" id="svg" type="button"><i class="fa-solid fa-bezier-curve" aria-hidden="true"></i> SVG</button>
                <span class="grow"></span>
                <button class="btn sm" id="dup" type="button"><i class="fa-regular fa-clone" aria-hidden="true"></i> Duplicate</button>
                <button class="btn sm danger" id="del" type="button"><i class="fa-regular fa-trash-can" aria-hidden="true"></i> Delete</button>
              </div>
              <p class="hint">The preview is the real picture: one block is ${BLOCK} × ${BLOCK} px of map art, shown enlarged. Stop names, numbers, statuses, label breaks and transfer bars come from the <b>Lines</b> tab, so every sign of a line stays the same.</p>
            </div>
            <div class="settings" id="settings">
              <section><h3>Preset</h3><div class="grid"><label class="f wide" for="preset"><span>Look</span><select id="preset">${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${(sign.preset || "default") === k ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label></div><p class="hint">Picking a preset clears this sign's own sizes, text and color settings. Its line, stops and size in blocks stay.</p></section>
              ${groups.map(([t, fs]) => `<section><h3>${t}</h3><div class="grid">${fs.map((f) => field(sign, f)).join("")}</div></section>`).join("")}
              <button class="btn sm" id="reset" type="button">Reset the look to the preset</button>
            </div>
          </div>`;
        bindFields($("#settings"), sign, (k) => {
          if (k === "line" || k === "ext") {
            if (k === "line") delete sign.ext;
            if (!sign.ext) delete sign.ext;
            const first = signStops(data.lines.find((l) => l.code === sign.line), sign.ext)[0];
            sign.from = 0; sign.to = -1; sign.here = -1; sign.top = first ? data.lines.find((l) => l.code === sign.line).stops.indexOf(first) : 0;
            changed(); return renderSign(pane, sign);
          }
          if (k === "name") renderList();
          draw(sign); dirty();
        });
        $("#grid").addEventListener("change", (e) => { showGrid = e.target.checked; draw(sign); });
        $("#zin").addEventListener("click", () => { zoom = Math.min(16, (zoom || curZoom) + (zoom >= 1 || curZoom >= 1 ? 1 : 0.25)); draw(sign); });
        $("#zout").addEventListener("click", () => { const z = zoom || curZoom; zoom = Math.max(0.25, z > 1 ? z - 1 : z - 0.25); draw(sign); });
        $("#zfit").addEventListener("click", () => { zoom = 0; draw(sign); });
        $("#png").addEventListener("click", () => $("#cv").toBlob((b) => download(b, fileName(sign, "png"))));
        $("#svg").addEventListener("click", () => download(new Blob([toSVG(lastBuilt)], { type: "image/svg+xml" }), fileName(sign, "svg")));
        $("#copy").addEventListener("click", () => $("#cv").toBlob(async (b) => {
          try { await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); flash("Copied the picture."); } catch { flash("This browser would not copy the picture. Use Download instead.", true); }
        }));
        $("#dup").addEventListener("click", () => {
          const c = JSON.parse(JSON.stringify(sign)); let n = 2;
          while (data.signs.some((s) => s.id === `${sign.id}-${n}`)) n++;
          c.id = `${sign.id}-${n}`; c.name = `${sign.name} (copy)`;
          data.signs.splice(data.signs.indexOf(sign) + 1, 0, c); current.signs = c.id; render();
        });
        $("#del").addEventListener("click", async () => {
          if (!(await ui.confirm("It goes away when you save.", { title: `Delete the sign “${sign.name}”?`, ok: "Delete", danger: true }))) return;
          data.signs.splice(data.signs.indexOf(sign), 1); current.signs = data.signs[0]?.id || null; render();
        });
        const clearLook = () => {
          const keep = ["id", "name", "line", "bw", "bh", "from", "to", "top", "reverse", "here", "hereText", "preset", "ext", "openOnly"];
          for (const k of Object.keys(sign)) if (!keep.includes(k)) delete sign[k];
        };
        $("#reset").addEventListener("click", () => { clearLook(); renderSign(pane, sign); dirty(); });
        $("#preset").addEventListener("change", (e) => {
          clearLook();
          if (e.target.value === "default") delete sign.preset; else sign.preset = e.target.value;
          renderSign(pane, sign); dirty();
        });
        draw(sign);
      }

      let curZoom = 1;
      function draw(sign) {
        const cv = $("#cv"); if (!cv) return;
        lastBuilt = buildSign(data, sign);
        const L = drawCanvas(cv, lastBuilt);
        const board = $("#board");
        const avail = Math.max(100, board.clientWidth - 50);
        const fitZ = L.W <= avail ? Math.max(1, Math.floor(avail / L.W)) : avail / L.W;
        curZoom = zoom || Math.min(fitZ, 8);
        cv.style.width = L.W * curZoom + "px"; cv.style.height = L.H * curZoom + "px";
        const step = BLOCK * curZoom;
        $("#blocks").style.background = showGrid ? `linear-gradient(to right, rgba(230,40,90,.55) 1px, transparent 1px) 0 0 / ${step}px ${step}px, linear-gradient(to bottom, rgba(230,40,90,.55) 1px, transparent 1px) 0 0 / ${step}px ${step}px` : "none";
        $("#zl").textContent = Math.round(curZoom * 100) + "%";
        $("#px").textContent = `${lastBuilt.sign.bw} × ${lastBuilt.sign.bh} blocks · ${L.W} × ${L.H} px`;
        const t = L.textPx;
        const ro = $("#readout");
        if (!lastBuilt.stops.length) { ro.className = "readout warn"; ro.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> This line has no stops yet. Add them in the Lines tab.`; return; }
        const small = t < 8;
        ro.className = "readout" + (small ? " warn" : "");
        ro.innerHTML = small
          ? `<i class="fa-solid fa-triangle-exclamation" style="margin-top:3px"></i><span>The station names are only <b>${t.toFixed(1)} px</b> tall, which is hard to read on map art. Use more blocks, fewer stops, a bigger text size or closer station spacing.</span>`
          : `<i class="fa-solid fa-circle-check" style="margin-top:3px;color:#1f8a4c"></i><span>The station names are <b>${t.toFixed(1)} px</b> tall on the map art.</span>`;
      }
      new ResizeObserver(() => { if (!data) return; const s = view === "signs" && getCur(); if (s && zoom === 0) draw(s); }).observe(document.body);

      const fileName = (sign, ext) => `${sign.id}-${sign.bw ?? DEFAULTS.bw}x${sign.bh ?? DEFAULTS.bh}.${ext}`;
      function download(blob, name) {
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
      function flash(text, bad) {
        ui.toast(text, {kind:bad ? "error" : "ok"});
      }

      /* ---------- lines ---------- */
      function renderLine(pane, line) {
        const stations = [...data.stations].sort((a, b) => a.en.localeCompare(b.en));
        const signs = data.signs.filter((s) => s.line === line.code);
        const ov = line.overview || {};
        const exts = extensionsOf(line);
        pane.innerHTML = `
          <h2>Line</h2>
          <div class="grid" id="lf">
            ${field(line, ["code", "Code", "text", { ph: "LM" }])}
            ${field(line, ["name", "Name", "text", { wide: true }])}
            ${field(line, ["color", "Color", "color"])}
            ${field(line, ["kind", "System", "select", { options: [["fmrt", "FMRT"], ["intercity", "Intercity"]] }])}
            ${field(line, ["level", "Level (map layering)", "select", { def: "ground", options: [["underground", "Underground (drawn below)"], ["ground", "Ground level"], ["elevated", "Elevated (drawn on top)"]] }])}
            ${field(line, ["layer", "Order within the level", "num", { step: 1 }])}
            ${field(line, ["loop", "Loop line (drawn as a ring)", "check", { wide: true }])}
          </div>
          <p class="hint" style="margin-top:-10px">Where lines cross on the network map, elevated lines are drawn over ground-level lines, and those over underground ones. Lines on the same level: a higher order is drawn on top (then the order of this list). If part of the line runs on another level, click that stretch on the map and change its level there.</p>
          <div hidden>
          </div>
          <div>
            <h2 style="margin-bottom:10px">Stops, in order</h2>
            <p class="hint" style="margin-bottom:10px">
              <b>Label</b> changes how the name is broken on signs: a <code>|</code> starts a new line, and a label that starts with <code>|</code> puts the code alone on the first line.
              <b>Transfer bars</b> are found from the other lines at the same station (and stations linked by a footpath). Type codes, like <code>PP PK LM</code>, to set them by hand.
            </p>
            <table class="stops">
              <thead><tr><th></th><th>Station</th><th>Number</th><th>Status</th><th>Extension</th><th>Label on signs</th><th>Transfer bars</th><th></th></tr></thead>
              <tbody id="stops">
                ${line.stops.map((p, i) => {
                  const auto = autoBars(line, p);
                  return `<tr data-i="${i}" data-status="${p.status}">
                    <td class="no">${i + 1}</td>
                    <td><select data-p="st" aria-label="Station">${stations.map((s) => `<option value="${esc(s.id)}" ${s.id === p.st ? "selected" : ""}>${esc(s.en || s.id)}</option>`).join("")}</select></td>
                    <td class="num"><input type="text" data-p="n" value="${esc(p.n)}" aria-label="Number"/></td>
                    <td class="status"><select data-p="status" aria-label="Status">${Object.entries(STATUSES).map(([k, t]) => `<option value="${k}" ${k === p.status ? "selected" : ""}>${t}</option>`).join("")}</select></td>
                    <td class="ext"><input type="text" data-p="ext" list="extnames" value="${esc(p.ext || "")}" placeholder="Main line" aria-label="Extension"/></td>
                    <td><input type="text" data-p="label" value="${esc(p.label || "")}" placeholder="${esc(stationName(p.st))}" aria-label="Label on signs"/></td>
                    <td><input type="text" data-p="bars" value="${esc(p.bars || "")}" placeholder="${esc(auto.join(" ") || "none")}" aria-label="Transfer bars"/></td>
                    <td class="act">
                      <button class="iconbtn" type="button" data-act="up" aria-label="Move up" ${i ? "" : "disabled"}><i class="fa-solid fa-arrow-up"></i></button>
                      <button class="iconbtn" type="button" data-act="down" aria-label="Move down" ${i < line.stops.length - 1 ? "" : "disabled"}><i class="fa-solid fa-arrow-down"></i></button>
                      <button class="iconbtn" type="button" data-act="del" aria-label="Remove stop"><i class="fa-solid fa-xmark"></i></button>
                    </td></tr>`;
                }).join("")}
              </tbody>
            </table>
            <datalist id="extnames">${exts.map((e) => `<option value="${esc(e.name)}">`).join("")}</datalist>
            ${exts.length ? `<div class="exts" id="exts">
              <h3>Extensions</h3>
              ${exts.map((e) => {
                const set = line.exts?.[e.name]?.from || "";
                const main = line.stops.filter((p) => !p.ext);
                return `<div class="extrow">
                  <b>${esc(e.name)}</b>
                  <label class="from">Leaves the line at
                    <select data-from="${esc(e.name)}" aria-label="Where ${esc(e.name)} leaves the line">
                      <option value="" ${set ? "" : "selected"}>Automatic${!set && e.junction ? ` (${esc(stationName(e.junction))})` : ""}</option>
                      ${main.map((p) => `<option value="${esc(p.st)}" ${p.st === set ? "selected" : ""}>${esc(line.code + p.n)} · ${esc(stationName(p.st))}</option>`).join("")}
                    </select></label>
                  <label><input type="checkbox" data-ext="${esc(e.name)}" ${e.shuttle ? "checked" : ""}/> <span>Runs as its own shuttle${e.junction ? `: change at ${esc(stationName(e.junction))}` : ""}</span></label>
                  <span class="isub">${e.end ? "Carries on from the end of the line." : "A branch: the main line runs straight past it."}</span>
                </div>`;
              }).join("")}
              <p class="hint">Mark its stops in the Extension column; they can sit anywhere in the list. "Automatic" means the main-line stop just above them (or below, for stops at the top). An extension is drawn as an outlined (double) line in the line's color, on the map, the legend and the overview. A shuttle also says where to change, and the overview's "Towards" header skips it.</p>
            </div>` : ""}
            <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap">
              <button class="btn sm" id="addstop" type="button"><i class="fa-solid fa-plus"></i> Add stop</button>
              <label class="hint" style="display:flex;align-items:center;gap:6px;margin:0">Set every stop to
                <select id="allstatus" aria-label="Set the status of every stop"><option value="">…</option>${Object.entries(STATUSES).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label>
              <span class="grow"></span>
              <button class="btn sm danger" id="delline" type="button"><i class="fa-regular fa-trash-can"></i> Delete line</button>
            </div>
          </div>
          <div>
            <h2 style="margin-bottom:10px">Line overview</h2>
            <p class="hint" style="margin-bottom:10px">A poster of the whole line for screens, the wiki or print (not map art). It uses the stops above, their statuses and transfers.</p>
            <div class="ovw">
              <div class="ovboard"><canvas id="ovcv"></canvas></div>
              <div class="settings">
                <section><div class="grid" id="ovf">
                  ${field(ov, ["cols", "Layout", "select", { def: OVERVIEW_DEFAULTS.cols, wide: true, options: [["auto", "Automatic"], ["1", "One column"], ["2", "Two columns"]] }])}
                  ${field(ov, ["names", "Station names", "select", { def: OVERVIEW_DEFAULTS.names, wide: true, options: nameSides(overviewCols(data, line, ov)) }])}
                  ${field(ov, ["header", "Header", "select", { def: OVERVIEW_DEFAULTS.header, wide: true, options: [["line", "Line code and name"], ["towards", "Towards the last stop"]] }])}
                  ${field(ov, ["reverse", "Run the line the other way", "check", { def: OVERVIEW_DEFAULTS.reverse, wide: true }])}
                  ${line.loop ? field(ov, ["top", "Top-left stop", "select", { num: true, def: OVERVIEW_DEFAULTS.top, wide: true, options: [[-1, "Where the line starts"], ...line.stops.map((p, i) => [i, p]).filter(([, p]) => !p.ext).map(([i, p]) => [i, `${line.code}${p.n} · ${stationName(p.st)}`])] }]) : ""}
                  ${field(ov, ["labels", "Use the stops' labels on signs for names", "check", { def: OVERVIEW_DEFAULTS.labels, wide: true }])}
                  ${field(ov, ["here", "You are here", "select", { num: true, def: OVERVIEW_DEFAULTS.here, wide: true, options: [[-1, "None"], ...line.stops.map((p, i) => [i, `${line.code}${p.n} · ${stationName(p.st)}`])] }])}
                  ${field(ov, ["hereText", "Marker text", "text", { def: OVERVIEW_DEFAULTS.hereText, wide: true }])}
                  ${line.loop ? "" : field(ov, ["passed", "Gray out the stops already passed", "check", { def: OVERVIEW_DEFAULTS.passed, wide: true }])}
                  ${field(ov, ["th", "Thai names", "check", { def: OVERVIEW_DEFAULTS.th, wide: true }])}
                  ${field(ov, ["legend", "Legend at the bottom", "check", { def: OVERVIEW_DEFAULTS.legend, wide: true }])}
                  ${field(ov, ["scale", "PNG size", "select", { num: true, def: OVERVIEW_DEFAULTS.scale, wide: true, options: [[1, "1×"], [2, "2×"], [3, "3×"]] }])}
                </div><p class="hint" id="ovpx"></p></section>
                <div class="exports">
                  <button class="btn primary sm" id="ovpng" type="button"><i class="fa-solid fa-download" aria-hidden="true"></i> PNG</button>
                  <button class="btn sm" id="ovsvg" type="button"><i class="fa-solid fa-bezier-curve" aria-hidden="true"></i> SVG</button>
                  <button class="btn sm" id="ovcopy" type="button"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy</button>
                </div>
              </div>
            </div>
          </div>
          <div>
            <h2 style="margin-bottom:10px">Signs of this line</h2>
            <div class="used">${signs.map((s) => `<button class="btn sm" type="button" data-sign="${esc(s.id)}">${esc(s.name)}</button>`).join("") || `<span class="hint">None yet.</span>`}</div>
          </div>`;
        bindFields($("#lf"), line, (k, v) => {
          if (k === "code") {
            const old = current.lines, nv = String(v).toUpperCase().trim();
            data.signs.forEach((s) => { if (s.line === old) s.line = nv; });
            if (data.map) {
              for (const k of Object.keys(data.map.segs || {})) if (k.startsWith(old + ":")) { data.map.segs[nv + k.slice(old.length)] = data.map.segs[k]; delete data.map.segs[k]; }
              const swap = (t) => t && t.split(/\s+/).map((c) => (c === old ? nv : c)).join(" ");
              Object.values(data.map.nodes || {}).forEach((n) => { if (n.ring) n.ring = swap(n.ring); if (n.cells) n.cells = swap(n.cells); });
            }
            line.code = nv; current.lines = nv;
          }
          changed();
        });
        const tb = $("#stops");
        tb.addEventListener("input", (e) => {
          const el = e.target.closest("[data-p]"); if (!el || el.tagName === "SELECT") return;
          const p = line.stops[+el.closest("tr").dataset.i];
          if (el.dataset.p === "ext" && !el.value.trim()) delete p.ext; else p[el.dataset.p] = el.value;
          changed(); drawOv();
        });
        // a new or renamed extension: show it in the Extensions list
        tb.addEventListener("change", (e) => { if (e.target.matches("input[data-p=ext]")) renderLine(pane, line); });
        $("#exts")?.addEventListener("change", (e) => {
          const fr = e.target.closest("[data-from]");
          if (fr) {
            line.exts ||= {};
            const cur = { ...(line.exts[fr.dataset.from] || {}) };
            if (fr.value) cur.from = fr.value; else delete cur.from;
            line.exts[fr.dataset.from] = cur;
            changed(); renderLine(pane, line); return;
          }
          const el = e.target.closest("[data-ext]"); if (!el) return;
          line.exts ||= {};
          line.exts[el.dataset.ext] = { ...(line.exts[el.dataset.ext] || {}), shuttle: el.checked };
          changed(); drawOv();
        });
        tb.addEventListener("change", (e) => {
          const el = e.target.closest("select[data-p]"); if (!el) return;
          line.stops[+el.closest("tr").dataset.i][el.dataset.p] = el.value; changed(); renderLine(pane, line);
        });
        tb.addEventListener("click", (e) => {
          const b = e.target.closest("[data-act]"); if (!b) return;
          const i = +b.closest("tr").dataset.i, s = line.stops;
          if (b.dataset.act === "up") [s[i - 1], s[i]] = [s[i], s[i - 1]];
          if (b.dataset.act === "down") [s[i + 1], s[i]] = [s[i], s[i + 1]];
          if (b.dataset.act === "del") s.splice(i, 1);
          changed(); renderLine(pane, line);
        });
        $("#addstop").addEventListener("click", () => {
          const last = line.stops[line.stops.length - 1];
          const next = last && /^\d+$/.test(last.n) ? String(+last.n + 1).padStart(last.n.length, "0") : "01";
          line.stops.push({ st: data.stations[0]?.id || "", n: next, status: "open" });
          changed(); renderLine(pane, line);
        });
        // a whole line at once, like a planned line
        $("#allstatus").addEventListener("change", (e) => {
          if (!e.target.value) return;
          line.stops.forEach((p) => (p.status = e.target.value));
          changed(); renderLine(pane, line);
        });
        $("#delline").addEventListener("click", async () => {
          const used = data.signs.filter((s) => s.line === line.code).length;
          if (!(await ui.confirm(`${used ? `Its ${used} ${used === 1 ? "sign will" : "signs will"} also be deleted. ` : ""}The line will be removed when you save.`, { title: `Delete ${line.name}?`, ok: "Delete", danger: true }))) return;
          data.signs = data.signs.filter((s) => s.line !== line.code);
          data.lines.splice(data.lines.indexOf(line), 1); current.lines = data.lines[0]?.code || null; render();
        });
        pane.querySelectorAll("[data-sign]").forEach((b) => b.addEventListener("click", () => { view = "signs"; current.signs = b.dataset.sign; render(); }));
        // the overview poster
        const drawOv = () => {
          const o = buildOverview(data, line, ov);
          paintCanvas($("#ovcv"), o.scene, { W: o.W, H: o.H, s: 1, ox: 0, oy: 0, bg: o.bg });
          const k = ov.scale ?? OVERVIEW_DEFAULTS.scale;
          $("#ovpx").textContent = `${o.W * k} × ${o.H * k} px`;
          return o;
        };
        const ovFile = (ext) => `${slug(line.name || line.code)}-overview.${ext}`;
        const ovBlob = () => new Promise((res) => {
          const o = buildOverview(data, line, ov), k = ov.scale ?? OVERVIEW_DEFAULTS.scale, c = document.createElement("canvas");
          paintCanvas(c, o.scene, { W: o.W * k, H: o.H * k, s: k, ox: 0, oy: 0, bg: o.bg });
          c.toBlob(res);
        });
        bindFields($("#ovf"), ov, () => {
          line.overview = ov; drawOv(); dirty();
          // one column: the names go left or right of the track; two: inside or outside
          const ns = $("#ovf").querySelector('select[data-k="names"]');
          if (ns) nameSides(overviewCols(data, line, ov)).forEach(([v, t]) => { const op = ns.querySelector(`option[value="${v}"]`); if (op) op.textContent = t; });
        });
        $("#ovpng").addEventListener("click", async () => download(await ovBlob(), ovFile("png")));
        $("#ovsvg").addEventListener("click", () => { const o = buildOverview(data, line, ov); download(new Blob([svgFile(o.scene, { W: o.W, H: o.H, s: 1, ox: 0, oy: 0, bg: o.bg })], { type: "image/svg+xml" }), ovFile("svg")); });
        $("#ovcopy").addEventListener("click", async () => {
          try { await navigator.clipboard.write([new ClipboardItem({ "image/png": ovBlob() })]); flash("Copied the overview."); } catch { flash("This browser would not copy the picture. Use PNG instead.", true); }
        });
        document.fonts.ready.then(drawOv);
        drawOv();
      }
      function autoBars(line, p) {
        const st = data.stations.find((s) => s.id === p.st);
        if (!st) return [];
        const near = new Set([st.id, ...(st.walk || [])]);
        data.stations.forEach((o) => { if ((o.walk || []).includes(st.id)) near.add(o.id); });
        return data.lines.filter((l) => l.code !== line.code && l.stops.some((q) => near.has(q.st))).map((l) => l.code);
      }

      /* ---------- stations ---------- */
      function renderStation(pane, st) {
        const on = data.lines.flatMap((l) => l.stops.filter((p) => p.st === st.id).map((p) => ({ l, p })));
        const others = data.stations.filter((s) => s.id !== st.id && !(st.walk || []).includes(s.id)).sort((a, b) => a.en.localeCompare(b.en));
        pane.innerHTML = `
          <h2>Station</h2>
          <div class="grid" id="sf">
            ${field(st, ["en", "English name", "text", { wide: true }])}
            ${field(st, ["th", "Thai name (network map only)", "text", { wide: true, lang: "th" }])}
            ${field(st, ["mapLabel", "Label on the network map", "text", { wide: true, ph: "Same as the English name (| = new line)" }])}
          </div>
          <div>
            <h2 style="margin-bottom:10px">Footpath links</h2>
            <p class="hint" style="margin-bottom:10px">Stations you can walk to, like Faculty of Political Science and Mumu University Amphitheater. Their lines show as transfer bars on signs.</p>
            <div class="walk">
              ${(st.walk || []).map((w) => `<span class="tag">${esc(stationName(w))}<button type="button" data-unwalk="${esc(w)}" aria-label="Remove link"><i class="fa-solid fa-xmark"></i></button></span>`).join("")}
              <select id="addwalk" style="width:auto"><option value="">Add a footpath link…</option>${others.map((s) => `<option value="${esc(s.id)}">${esc(s.en || s.id)}</option>`).join("")}</select>
            </div>
          </div>
          <div>
            <h2 style="margin-bottom:10px">Lines at this station</h2>
            <div class="used">${on.map(({ l, p }) => `<span class="chip" style="background:${l.color};color:${textOn(l.color)};height:26px;padding:0 10px">${esc(l.code + p.n)} · ${STATUSES[p.status]}</span>`).join("") || `<span class="hint">Not on any line yet. Add it from the Lines tab.</span>`}</div>
          </div>
          <div><button class="btn sm danger" id="delst" type="button" ${on.length ? "disabled title='Remove it from its lines first'" : ""}><i class="fa-regular fa-trash-can"></i> Delete station</button></div>`;
        bindFields($("#sf"), st, (k, v) => {
          if (k === "en" && st.id.startsWith("new-station")) {
            const id = slug(v);
            if (id && !data.stations.some((s) => s !== st && s.id === id)) { st.id = id; current.stations = id; }
          }
          changed();
        });
        $("#addwalk").addEventListener("change", (e) => { if (!e.target.value) return; st.walk = [...(st.walk || []), e.target.value]; changed(); renderStation(pane, st); });
        pane.querySelectorAll("[data-unwalk]").forEach((b) => b.addEventListener("click", () => {
          st.walk = st.walk.filter((w) => w !== b.dataset.unwalk); if (!st.walk.length) delete st.walk; changed(); renderStation(pane, st);
        }));
        $("#delst").addEventListener("click", async () => {
          if (!(await ui.confirm("It goes away when you save.", { title: `Delete ${st.en || "this station"}?`, ok: "Delete", danger: true }))) return;
          data.stations.forEach((s) => { if (s.walk) { s.walk = s.walk.filter((w) => w !== st.id); if (!s.walk.length) delete s.walk; } });
          if (data.map?.nodes) delete data.map.nodes[st.id];
          data.stations.splice(data.stations.indexOf(st), 1); current.stations = data.stations[0]?.id || null; render();
        });
      }

      /* ---------- start ---------- */
      await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 24px Inter`))).catch(() => {});
      await loadPlans();
      await load();
      render();
