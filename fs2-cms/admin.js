      (function () {
        const { entryHTML, fmtFs, MONTHS, tags } = window.FS2;
        const $ = (id) => document.getElementById(id);
        const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
        const TAG_HELP = {
          version: ["code-branch", "Minecraft or mod updates"],
          law: ["scale-balanced", "Acts, codes, and constitution amendments"],
          world: ["earth-asia", "Events, anniversaries, and new districts"],
          gov: ["landmark", "Announcements, policies, and elections"],
          court: ["gavel", "Verdicts and rulings of the courts"],
          build: ["cube", "New buildings, lines, and districts"],
        };
        let entries = [];
        let selected = null; // id
        let dirty = false;
        let fsError = "";
        const fresh = new Set(); // ids added in this session
        const f = $("f");

        const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        const newId = () => "n-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        const byDate = (a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
        const current = () => entries.find((e) => e.id === selected);

        /* ---------- FS2 date input ---------- */
        function parseFs2(s) {
          s = s.trim();
          if (!s) return { value: "" };
          let m = /^(\d{1,2})\.(\d{1,2})\.(\d{1,4})$/.exec(s), dd, mm, yy;
          if (m) { dd = +m[1]; mm = +m[2]; yy = +m[3]; }
          else if ((m = /^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{1,4})$/.exec(s))) {
            dd = +m[2]; yy = +m[3];
            mm = MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase()) + 1;
          } else return { error: "Write the FS2 date like Jun 15, 5 or 15.06.0005." };
          if (!(mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31)) return { error: "That FS2 date is not a valid day and month." };
          return { value: `${String(dd).padStart(2, "0")}.${String(mm).padStart(2, "0")}.${String(yy).padStart(4, "0")}` };
        }

        /* ---------- checks ---------- */
        function check(e) {
          const list = [];
          if (!/^\d{4}-\d{2}-\d{2}$/.test(e.d || "")) list.push(["error", "Pick a date."]);
          if (!tags[e.tag]) list.push(["error", "Pick a type."]);
          if (!(e.th || "").trim()) list.push(["error", "Add a Thai headline."]);
          else if (!/[฀-๿]/.test(e.th)) list.push(["warn", "The Thai headline has no Thai letters. That is fine for names and titles."]);
          if (!(e.en || "").trim()) list.push(["error", "Add an English headline."]);
          if (e.url && !/^https?:\/\/\S+$/.test(e.url)) list.push(["error", "The link must start with http:// or https://."]);
          const dupe = entries.find((n) => n.id !== e.id && n.d === e.d && (n.en === e.en || n.th === e.th) && (e.en || e.th));
          if (dupe) list.push(["warn", "Another post with this headline exists on the same date."]);
          return list;
        }
        const badOnes = () => entries.filter((e) => check(e).some(([k]) => k === "error"));

        /* ---------- list ---------- */
        function years() { return [...new Set(entries.map((e) => e.d.slice(0, 4)))].sort().reverse(); }

        function renderFilters() {
          const t = $("ftag"), y = $("fyear"), tv = t.value, yv = y.value;
          t.innerHTML = `<option value="">All types</option>` + Object.entries(tags).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
          y.innerHTML = `<option value="">All years</option>` + years().map((x) => `<option>${x}</option>`).join("");
          t.value = tv; y.value = yv;
        }

        function renderList() {
          const q = $("q").value.trim().toLowerCase(), ft = $("ftag").value, fy = $("fyear").value;
          const rows = entries.map((e, i) => [e, i]).sort((a, b) => byDate(a[0], b[0]) || a[1] - b[1]).map((x) => x[0]).filter((e) =>
            (!ft || e.tag === ft) && (!fy || e.d.startsWith(fy)) && (!q || (e.th + " " + e.en + " " + (e.x || "")).toLowerCase().includes(q)));
          $("count").textContent = `${rows.length} of ${entries.length} posts`;
          $("items").innerHTML = rows.length ? rows.map((e) => `
            <li><button type="button" data-id="${esc(e.id)}"${e.id === selected ? ' aria-current="true"' : ""}>
              <span class="top"><span>${esc(window.FS2.fmt(e.d))}</span><span class="tag" data-tag="${esc(e.tag)}">${esc((tags[e.tag] || { label: e.tag }).label)}</span>${fresh.has(e.id) ? '<span class="new">NEW</span>' : ""}</span>
              <span class="ttl">${esc(e.th || e.en || "(empty)")}</span>
            </button></li>`).join("") : `<li class="empty">No posts match.</li>`;
        }

        /* ---------- editor ---------- */
        function fill() {
          const e = current();
          $("edit").hidden = !e;
          $("none").hidden = !!e;
          $("selbtns").hidden = !e;
          if (!e) { $("none").textContent = entries.length ? "Pick a post on the left, or start a new one." : "No posts yet. Press New post."; return; }
          fsError = "";
          f.elements.tag.value = e.tag || "gov";
          f.elements.d.value = e.d || "";
          f.elements.fs2.value = e.fs2 ? fmtFs(e.fs2) : "";
          f.elements.th.value = e.th || "";
          f.elements.en.value = e.en || "";
          f.elements.x.value = e.x || "";
          f.elements.url.value = e.url || "";
          preview();
        }

        function preview() {
          const e = current();
          if (!e) return;
          const shown = Object.assign({ d: today(), tag: "gov", th: "หัวข้อข่าวภาษาไทย", en: "English headline" }, Object.fromEntries(Object.entries(e).filter(([, v]) => v)));
          $("pv").innerHTML = entryHTML(shown);
          const list = check(e);
          if (fsError) list.unshift(["error", fsError]);
          $("problems").innerHTML = list.map(([k, t]) => `<li data-kind="${k}"><i class="fa-solid fa-${k === "error" ? "circle-exclamation" : "triangle-exclamation"}" aria-hidden="true"></i>${esc(t)}</li>`).join("");
          $("caption").disabled = list.some(([k]) => k === "error");
        }

        function readForm() {
          const e = current();
          const v = (n) => f.elements[n].value.trim();
          e.tag = f.elements.tag.value;
          e.d = f.elements.d.value;
          e.th = f.elements.th.value;
          e.en = f.elements.en.value;
          const fs = parseFs2(v("fs2"));
          fsError = fs.error || "";
          if (!fs.error) { if (fs.value) e.fs2 = fs.value; else delete e.fs2; }
          if (v("x")) e.x = f.elements.x.value; else delete e.x;
          if (v("url")) e.url = v("url"); else delete e.url;
        }

        function touch() { dirty = true; updateState(); }
        function updateState() {
          const bad = badOnes().length;
          $("save").disabled = !dirty || !!fsError || bad > 0;
          $("state").innerHTML = dirty
            ? `<b>Unsaved changes</b>${bad ? ` · ${bad} post${bad > 1 ? "s" : ""} need fixing` : ""}`
            : "All changes saved";
        }

        /* ---------- events ---------- */
        $("picks").innerHTML = Object.entries(tags).map(([k, v]) => `
          <label class="pick"><input type="radio" name="tag" value="${k}">
            <span class="tag" data-tag="${k}">${v.label}</span>
            <small><i class="fa-solid fa-${TAG_HELP[k][0]}" aria-hidden="true"></i>${TAG_HELP[k][1]}</small></label>`).join("");

        f.addEventListener("input", () => { if (!current()) return; readForm(); preview(); renderList(); touch(); });
        f.addEventListener("change", () => { if (!current()) return; readForm(); preview(); renderList(); renderFilters(); touch(); });
        ["q", "ftag", "fyear"].forEach((id) => $(id).addEventListener("input", renderList));
        $("items").addEventListener("click", (ev) => {
          const b = ev.target.closest("button[data-id]");
          if (!b) return;
          selected = b.dataset.id; banner(null); fill(); renderList();
        });

        $("new").addEventListener("click", () => {
          const e = { id: newId(), d: today(), tag: "gov", th: "", en: "" };
          entries.unshift(e); fresh.add(e.id); selected = e.id;
          $("q").value = ""; $("ftag").value = ""; $("fyear").value = "";
          banner(null); renderFilters(); renderList(); fill(); touch();
          f.elements.th.focus();
          $("items").scrollTop = 0;
        });
        $("dup").addEventListener("click", () => {
          const e = current(); if (!e) return;
          const copy = Object.assign({}, e, { id: newId() });
          entries.splice(entries.indexOf(e) + 1, 0, copy); fresh.add(copy.id); selected = copy.id;
          banner(null); renderList(); fill(); touch();
        });
        $("del").addEventListener("click", async () => {
          const e = current(); if (!e) return;
          if (!(await ui.confirm(`“${e.th || e.en || "(empty)"}”\n\nIt is removed from the list when you press Save draft.`, { title: "Delete this post?", ok: "Delete", danger: true }))) return;
          entries = entries.filter((x) => x !== e); fresh.delete(e.id); selected = null;
          banner(null); renderFilters(); renderList(); fill(); touch();
        });
        $("caption").addEventListener("click", async () => {
          const e = current(); if (!e) return;
          const text = [e.th, e.en, e.x ? "\n" + e.x : "", e.url ? "\n" + e.url : "", "\n#FrozenServer2"].filter((s) => s !== "").join("\n");
          try { await navigator.clipboard.writeText(text); banner("ok", "Caption copied."); } catch (err) { banner("error", "Copying was blocked by the browser."); }
        });

        function banner(kind, html) {
          const b = $("banner");
          b.hidden = !kind;
          if (!kind) return;
          b.dataset.kind = kind; b.innerHTML = html;
        }

        $("save").addEventListener("click", async () => {
          const bad = badOnes();
          if (bad.length || fsError) { banner("error", "<b>Fix these first:</b><ul>" + bad.map((e) => `<li>${esc(e.th || e.en || "(empty post)")}</li>`).join("") + "</ul>"); return; }
          $("save").disabled = true;
          try {
            const r = await workspaceFetch("/frozenserver2/_admin/api/save", { method: "POST", headers: { "Content-Type": "application/json", "X-Admin": "1" }, body: JSON.stringify({ entries }) });
            const j = await r.json();
            if (!j.ok) { banner("error", "<b>Not saved.</b><ul>" + (j.errors || ["Unknown error"]).map((x) => `<li>${esc(x)}</li>`).join("") + "</ul>"); updateState(); return; }
            dirty = false; fresh.clear(); updateState(); renderList();
            banner("ok", "News draft saved. Preview before publishing.");
          } catch (err) {
            banner("error", "<b>Could not reach the admin.</b> Check your connection."); updateState();
          }
        });

        document.addEventListener("keydown", (ev) => {
          if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") { ev.preventDefault(); if (!$("save").disabled) $("save").click(); }
        });
        window.addEventListener("beforeunload", (ev) => { if (dirty && !ui.leaving) { ev.preventDefault(); ev.returnValue = ""; } });
        ui.guard(() => dirty);

        /* ---------- start ---------- */
        workspaceFetch("/frozenserver2/_admin/api/news").then((r) => r.json()).then((j) => {
          entries = j.entries;
          renderFilters(); renderList(); fill(); updateState();
        }).catch(() => { $("none").textContent = "Could not load the posts. Sign in and try again."; });
      })();
