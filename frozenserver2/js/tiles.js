// Shared by the public viewer and Land & Roads. All transforms use block coordinates.
window.createWorldTiles = function(W, tilesEl, view, toX, toY, fromX, fromZ, prefix = "") {
  const S0 = W.s, T = W.tile;
  const imageryVersion = "?v=7617d8b37cca";
  const live = new Map();
  const cities = Object.values(window.FS2_MAPS || {}).filter(city => city.detail);
  const details = document.createElement("div");
  tilesEl.appendChild(details);
  function drawCities(vw,vh,want) {
    if (view.s <= S0 / 2 ** (W.minLevel || 0)) return;
    for (const city of cities) {
      const x = toX(city.x0), z = toY(city.z0);
      const w = city.w * view.s / city.s, h = city.h * view.s / city.s;
      if (x >= vw || z >= vh || x+w <= 0 || z+h <= 0) continue;
      want.add(city.img);
      let img = live.get(city.img);
      if (!img) {
        img = new Image();
        img.alt = "";
        img.draggable = false;
        img.decoding = "async";
        img.src = prefix + city.img + imageryVersion;
        details.appendChild(img);
        live.set(city.img,img);
      }
      img.style.cssText = `left:${x}px;top:${z}px;width:${w}px;height:${h}px;image-rendering:${view.s > city.s ? "pixelated" : "auto"}`;
    }
  }
  function levelFor(s) { return Math.max(W.minLevel || 0, Math.min(W.levels, Math.floor(Math.log2(S0 / s) + 1e-6))); }
  return function drawTiles(vw,vh) {
    const L = levelFor(view.s), k = 1 << L;                     // one tile pixel covers k/S0 blocks
    const dimW = Math.ceil(W.w / k), dimH = Math.ceil(W.h / k);
    const blocksPerTile = (T * k) / S0;
    const scale = view.s / (S0 / k);                              // screen px per tile px
    const x0 = Math.max(0, Math.floor((fromX(0) - W.x0) / blocksPerTile)), x1 = Math.min(Math.ceil(dimW / T) - 1, Math.floor((fromX(vw) - W.x0) / blocksPerTile));
    const z0 = Math.max(0, Math.floor((fromZ(0) - W.z0) / blocksPerTile)), z1 = Math.min(Math.ceil(dimH / T) - 1, Math.floor((fromZ(vh) - W.z0) / blocksPerTile));
    const want = new Set();
    for (let ty = z0; ty <= z1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const key = `${L}/${tx}_${ty}`;
      want.add(key);
      let img = live.get(key);
      if (!img) {
        img = new Image(); img.decoding = "async"; img.alt = ""; img.draggable = false;
        img.src = prefix + `${W.tiles}/${key}.webp` + imageryVersion;
        tilesEl.insertBefore(img,details); live.set(key, img);
      }
      const tw = Math.min(T, dimW - tx * T), th = Math.min(T, dimH - ty * T);
      const wx = W.x0 + tx * blocksPerTile, wz = W.z0 + ty * blocksPerTile;
      img.style.cssText = `left:${toX(wx)}px;top:${toY(wz)}px;width:${tw * scale + 0.6}px;height:${th * scale + 0.6}px;image-rendering:${scale > 1.001 ? "pixelated" : "auto"}`;
    }
    drawCities(vw,vh,want);
    for (const [key, img] of live) if (!want.has(key)) { img.remove(); live.delete(key); }
  }

};
