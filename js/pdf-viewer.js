// Small PDF page viewer (pdf.js). Works on phones, where an embedded PDF often shows nothing.
// Usage: <div class="pdfview" data-src="/files/pdf/name.pdf"></div>
// Only the pages you look at are downloaded (the server sends the file in ranges).
(function () {
  const holders = document.querySelectorAll(".pdfview[data-src]");
  if (!holders.length) return;

  const LIB = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
  const CDN = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/";
  const WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  function loadLib() {
    if (window.pdfjsLib) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = LIB;
      s.onload = () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER;
        resolve();
      };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function setup(holder) {
    const src = holder.dataset.src;
    holder.innerHTML =
      '<div class="pdf-stage"><canvas></canvas><span class="pdf-msg mono">Loading...</span></div>' +
      '<div class="pdf-bar">' +
      '<button type="button" class="btn pdf-prev" aria-label="Previous page"><i class="fa-solid fa-chevron-left"></i></button>' +
      '<span class="mono pdf-count">- / -</span>' +
      '<button type="button" class="btn pdf-next" aria-label="Next page"><i class="fa-solid fa-chevron-right"></i></button>' +
      '<a class="btn primary pdf-dl" href="' + src + '" download><i class="fa-solid fa-download"></i> PDF</a>' +
      "</div>";
    const canvas = holder.querySelector("canvas");
    const msg = holder.querySelector(".pdf-msg");
    const count = holder.querySelector(".pdf-count");
    const prev = holder.querySelector(".pdf-prev");
    const next = holder.querySelector(".pdf-next");
    let doc = null;
    let page = 1;
    let busy = false;
    let queued = null;

    function render(n) {
      if (busy) {
        queued = n;
        return;
      }
      busy = true;
      doc.getPage(n).then((p) => {
        const width = canvas.parentElement.clientWidth;
        const base = p.getViewport({ scale: 1 });
        const scale = (width / base.width) * Math.min(window.devicePixelRatio || 1, 2);
        const vp = p.getViewport({ scale });
        canvas.width = vp.width;
        canvas.height = vp.height;
        canvas.style.aspectRatio = base.width + " / " + base.height;
        return p.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise.then(() => {
          msg.hidden = true;
          count.textContent = n + " / " + doc.numPages;
          prev.disabled = n <= 1;
          next.disabled = n >= doc.numPages;
          busy = false;
          if (queued && queued !== n) {
            const q = queued;
            queued = null;
            render(q);
          }
        });
      }).catch(() => {
        busy = false;
        msg.hidden = false;
        msg.textContent = "Could not show this page. Use the PDF button.";
      });
    }

    function go(n) {
      if (!doc || n < 1 || n > doc.numPages) return;
      page = n;
      render(page);
    }
    prev.addEventListener("click", () => go(page - 1));
    next.addEventListener("click", () => go(page + 1));
    holder.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") go(page - 1);
      if (e.key === "ArrowRight") go(page + 1);
    });
    holder.tabIndex = 0;

    loadLib()
      .then(() => window.pdfjsLib.getDocument({
          url: encodeURI(decodeURI(src)),
          cMapUrl: CDN + "cmaps/",
          cMapPacked: true,
          disableFontFace: true, // draw glyphs as shapes; some Canva fonts render wrong as web fonts
          standardFontDataUrl: CDN + "standard_fonts/",
        }).promise)
      .then((d) => {
        doc = d;
        render(1);
      })
      .catch(() => {
        msg.textContent = "Could not load the viewer. Use the PDF button.";
      });
  }

  // Start each viewer when it comes near the screen.
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            io.unobserve(e.target);
            setup(e.target);
          }
        });
      },
      { rootMargin: "300px" }
    );
    holders.forEach((h) => io.observe(h));
  } else {
    holders.forEach(setup);
  }
})();
