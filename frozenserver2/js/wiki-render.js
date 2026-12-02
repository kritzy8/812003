/* Frozen Server 2 wiki: turns an article's text into HTML.
   Used by the wiki page and by the admin preview, so both always look the same.

   What an article can contain (the admin has buttons for all of it):
     ## Heading            ### Smaller heading        #### Smallest heading
     **bold**   *italic*   `code`
     [[history-of-frozen-server-2]]   [[history-of-frozen-server-2|a link with other words]]   (a link to another wiki article)
     [words](https://example.com)     (a link to anywhere else)
     - list item      1. numbered item
     > a quote
     ![A caption](img/wiki/picture.webp)          a picture with a caption
     ![A caption](img/wiki/picture.webp){right}   a smaller picture floating on the right ({left} works too)
     Several picture lines in a row become a gallery.
     :::note  ...  :::     a highlighted box (also :::warning and :::tip)
     :::hat Main article: [[web-name]]   a small italic note under a heading, like Wikipedia's hatnotes
     text^[A source or note.]            a footnote: it becomes a small number, and the note is listed under References
     | A | B |             a table (the second line is | --- | --- |)
     ---                   a divider line
*/
(function () {
  const basic = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const esc = (s) => (window.FS2 && window.FS2.esc ? window.FS2.esc(s) : basic(s));   // the site's version also keeps "Frozen Server 2" on one line
  const slug = (s) => String(s).toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "section";

  const safeUrl = (u) => (/^(https?:\/\/|mailto:|\/|#|img\/|\.\/|\.\.\/|[\w-]+\.html)/i.test(u) ? u : "#");

  /* ---------- inline ---------- */
  function inline(text, ctx) {
    const keep = [];
    // `code` is set aside first, so nothing written inside it (a footnote, a link, **) is turned into formatting
    const codes = [];
    text = String(text).replace(/`([^`]+)`/g, (_, c) => (codes.push(c), `\u0003${codes.length - 1}\u0003`));
    // footnotes: ^[ ... ]  (the text inside may hold links, so brackets are matched in pairs)
    if (ctx.notes && text.includes("^[")) {
      let out = "", k = 0;
      while (k < text.length) {
        const at = text.indexOf("^[", k);
        if (at < 0) { out += text.slice(k); break; }
        out += text.slice(k, at);
        let depth = 0, j = at + 1;
        for (; j < text.length; j++) { if (text[j] === "[") depth++; else if (text[j] === "]" && --depth === 0) break; }
        if (j >= text.length) { out += text.slice(at); break; }
        ctx.notes.push(text.slice(at + 2, j));
        out += "\u0002" + ctx.notes.length + "\u0002";
        k = j + 1;
      }
      text = out;
    }
    let s = esc(text).replace(/\u0003(\d+)\u0003/g, (_, i) => (keep.push(`<code>${basic(codes[+i])}</code>`), `\u0000${keep.length - 1}\u0000`));
    s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => {
      const a = ctx.resolve ? ctx.resolve(target.trim()) : null;
      const shown = label || (a ? a.th || a.en : target);
      const html = a ? `<a class="wl" href="${esc(ctx.href(a.id))}"${ctx.blank ? ' target="_blank" rel="noopener"' : ""}>${shown}</a>` : `<a class="wl missing" href="${esc(ctx.href(slug(target)))}" title="This article does not exist yet"${ctx.blank ? ' target="_blank" rel="noopener"' : ""}>${shown}</a>`;
      keep.push(html);
      return `\u0000${keep.length - 1}\u0000`;
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
      const u = safeUrl(url.replace(/&amp;/g, "&"));
      const ext = /^https?:/i.test(u);
      /* a plain link to another article, [label](wiki.html?a=id), behaves like [[id|label]]: same style and hover preview */
      const wiki = !ext && /^wiki\.html\?a=[^&#]+$/.test(u);
      keep.push(`<a${wiki ? ' class="wl"' : ""} href="${esc(u)}"${ext ? ' target="_blank" rel="noopener"' : ""}>${label}</a>`);
      return `\u0000${keep.length - 1}\u0000`;
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\s][^*]*)\*(?!\*)/g, "$1<em>$2</em>");
    s = s.replace(/\u0002(\d+)\u0002/g, (_, n) => `<sup class="fn" id="ref-${n}"><a href="#cite-${n}" aria-label="Note ${n}">[${n}]</a></sup>`);
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
  }

  /* ---------- blocks ---------- */
  function blocks(lines, ctx, toc) {
    const out = [];
    let i = 0;
    const isImg = (l) => /^!\[[^\]]*\]\([^)\s]+\)(\{[a-z]+\})?\s*$/.test(l);
    const fig = (l, inGallery) => {
      const m = /^!\[([^\]]*)\]\(([^)\s]+)\)(?:\{([a-z]+)\})?\s*$/.exec(l);
      const cap = m[1].trim(), src = ctx.img ? ctx.img(m[2]) : m[2], pos = m[3] || "";
      return `<figure class="wf${pos ? " " + esc(pos) : ""}"><a class="zoom" href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${esc(cap)}" loading="lazy"></a>${cap ? `<figcaption>${inline(cap, ctx)}</figcaption>` : ""}</figure>`;
    };
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) { i++; continue; }
      let m;
      if ((m = /^(#{2,4})\s+(.*)$/.exec(l))) {
        const level = m[1].length, text = m[2].trim();
        let id = slug(text); if (toc.ids[id]) id += "-" + (++toc.ids[id]); else toc.ids[id] = 1;
        toc.items.push({ level, id, text });
        out.push(`<h${level} id="${esc(id)}">${inline(text, ctx)}<a class="anc" href="#${esc(id)}" aria-label="Link to this section">#</a></h${level}>`);
        i++; continue;
      }
      if (/^-{3,}\s*$/.test(l)) { out.push("<hr>"); i++; continue; }
      if ((m = /^:::hat\s+(.+)$/.exec(l))) { out.push(`<div class="hatnote">${inline(m[1], ctx)}</div>`); i++; continue; }
      if ((m = /^:::(note|warning|tip)\s*$/.exec(l))) {
        const kind = m[1], inner = [];
        i++;
        while (i < lines.length && !/^:::\s*$/.test(lines[i])) inner.push(lines[i++]);
        i++;
        out.push(`<aside class="callout ${kind}">${blocks(inner, ctx, toc)}</aside>`);
        continue;
      }
      if (/^>\s?/.test(l)) {
        const q = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ""));
        out.push(`<blockquote>${blocks(q, ctx, toc)}</blockquote>`);
        continue;
      }
      if (isImg(l.trim())) {
        const imgs = [];
        while (i < lines.length && isImg(lines[i].trim())) imgs.push(lines[i++].trim());
        out.push(imgs.length > 1 ? `<div class="gal n${imgs.length === 2 ? 2 : imgs.length === 4 ? 4 : 3}">${imgs.map((x) => fig(x)).join("")}</div>` : fig(imgs[0]));
        continue;
      }
      if (/^\s*([-*]|\d+[.)])\s+/.test(l)) {
        const ordered = /^\s*\d+[.)]\s+/.test(l), items = [];
        while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+[.)])\s+/, ""));
        out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${inline(x, ctx)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`);
        continue;
      }
      if (/^\|/.test(l) && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].replace(/^\|/, ""))) {
        /* a | inside `code` or inside [[web-name|words]] does not start a new cell */
        const cells = (r) => {
          const s = r.trim().replace(/^\|/, "").replace(/\|$/, ""), out = [];
          let cur = "", code = false, link = 0;
          for (let k = 0; k < s.length; k++) {
            const ch = s[k];
            if (ch === "`") code = !code;
            else if (!code && s.startsWith("[[", k)) { link++; cur += "[["; k++; continue; }
            else if (!code && link && s.startsWith("]]", k)) { link--; cur += "]]"; k++; continue; }
            if (ch === "|" && !code && !link) { out.push(cur.trim()); cur = ""; } else cur += ch;
          }
          out.push(cur.trim());
          return out;
        };
        const head = cells(l); i += 2;
        const rows = [];
        while (i < lines.length && /^\|/.test(lines[i])) rows.push(cells(lines[i++]));
        /* a short cell (a code such as RD05 or a one-word header) never breaks in the middle */
        const nw = (c) => { const t = c.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim(); return t.length > 0 && (t.length <= 6 || /^[A-Za-z0-9\-–./+ ]{1,12}$/.test(t)) ? ' class="nw"' : ""; };
        out.push(`<div class="tw"><table><thead><tr>${head.map((c) => `<th${nw(c)}>${inline(c, ctx)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td${nw(c)}>${inline(c, ctx)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
        continue;
      }
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{2,4}\s|:::|>|\||-{3,}\s*$)/.test(lines[i]) && !isImg(lines[i].trim()) && !/^\s*([-*]|\d+[.)])\s+/.test(lines[i])) para.push(lines[i++].trim());
      if (para.length) out.push(`<p>${inline(para.join(" "), ctx)}</p>`);
      else i++;
    }
    return out.join("\n");
  }

  /* ---------- public ---------- */
  function render(md, ctx) {
    ctx = Object.assign({ href: (id) => "wiki.html?a=" + encodeURIComponent(id), resolve: null }, ctx || {});
    const toc = { items: [], ids: {} };
    ctx.notes = [];
    const html = blocks(String(md || "").replace(/\r/g, "").split("\n"), ctx, toc);
    const notes = ctx.notes.map((t) => inline(t, Object.assign({}, ctx, { notes: null })));
    // numbering like 1, 1.1, 1.2, 2 ...
    const n = [0, 0, 0];
    toc.items.forEach((t) => {
      const d = t.level - 2;
      n[d]++; for (let k = d + 1; k < 3; k++) n[k] = 0;
      t.num = n.slice(0, d + 1).join(".");
    });
    return { html, toc: toc.items, notes };
  }

  /* plain text of an article body, for search */
  function plain(md) {
    return String(md || "")
      .replace(/!\[[^\]]*\]\([^)]*\)(\{[a-z]+\})?/g, " ")
      .replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, a, b) => b || a)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^:::.*$/gm, " ").replace(/^#{2,4}\s+/gm, "").replace(/^[>|-]\s?/gm, " ")
      .replace(/[*`]/g, "").replace(/\s+/g, " ").trim();
  }

  window.FS2Wiki = { render, plain, slug, esc, inline };
})();
