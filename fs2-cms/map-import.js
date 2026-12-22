// Both map editors use the export's native resolution for city images.
const mapImportStyle = document.createElement("style");
mapImportStyle.textContent = `
  .current-map { display:grid; gap:10px; padding:14px; border-radius:9px; background:var(--elev,#eef5fc); font-size:14px }
  .current-map small { display:block; font-size:13px; color:var(--muted,#526987) }
  .map-facts { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr)); gap:10px; font-variant-numeric:tabular-nums }
  .map-line { display:flex; align-items:center; flex-wrap:wrap; gap:7px }
  .map-line code { font:13px/1.5 monospace; user-select:all; overflow-wrap:anywhere; margin-right:auto }
  .map-line button { padding:5px 9px; font-size:13px }
  .resize-box { border:1px solid var(--line-2,#c8d4e2); padding:12px; border-radius:8px; display:grid; gap:9px; min-width:0 }
  .resize-box .map-facts { grid-template-columns:repeat(auto-fit,minmax(min(115px,100%),1fr)) }
  .resize-box label { display:grid; gap:4px; font-size:13px; font-weight:600 }
  .resize-box input { width:100%; min-width:0; box-sizing:border-box }
  .resize-box small { font-size:13px; color:var(--muted,#526987) }
`;
document.head.appendChild(mapImportStyle);
window.mapImport = {
  bounds(map) {
    const {x0,z0} = map;
    const scale = map.scale ?? map.s;
    const bw = map.blocksW ?? map.w / scale;
    const bh = map.blocksH ?? map.h / scale;
    const x1 = x0 + bw - 1, z1 = z0 + bh - 1;
    return {x0,z0,x1,z1,bw,bh,scale,line:"b("+x0+"; "+z0+") to b("+x1+"; "+z1+")"};
  },
  parseLine(text) {
    const match = /b\(\s*(-?\d+)\s*;\s*(-?\d+)\s*\)\s*to\s*b\(\s*(-?\d+)\s*;\s*(-?\d+)\s*\)/i.exec(text);
    if (!match) return null;
    const [x0,z0,x1,z1] = match.slice(1).map(Number);
    if (x1 < x0 || z1 < z0 || ![x0,z0,x1,z1].every(n=>Number.isInteger(n) && Math.abs(n)<=30000000)) return null;
    return {x0,z0,bw:x1-x0+1,bh:z1-z0+1};
  },
  resizeBox(container,line,title) {
    const labels = ["West · X min","North · Z min","East · X max","South · Z max"];
    container.innerHTML = '<strong></strong><div class="map-facts"></div>'+
      '<div class="map-line"><small></small><button type="button" class="btn sm">Expand 16 blocks per side</button>'+
      '<button type="button" class="btn sm">Copy new line</button></div>';
    container.querySelector("strong").textContent = title;
    const fields = labels.map(label=>{
      const wrapper = document.createElement("label");
      wrapper.textContent = label;
      const input = document.createElement("input");
      input.type = "number";
      input.step = "1";
      wrapper.append(input);
      container.querySelector(".map-facts").append(wrapper);
      return input;
    });
    const [expand,copy] = container.querySelectorAll("button");
    function show(box) {
      expand.disabled = copy.disabled = !box;
      container.querySelector("small").textContent = box ?
        box.bw+" × "+box.bh+" blocks" : "Enter both corners, with minimums first.";
    }
    function sync() {
      const box = mapImport.parseLine(line.value);
      const values = box ? [box.x0,box.z0,box.x0+box.bw-1,box.z0+box.bh-1] : [];
      fields.forEach((input,i)=>{ input.value=values[i] ?? ""; });
      show(box);
    }
    function apply() {
      const [west,north,east,south] = fields.map(input=>input.valueAsNumber);
      const text = "b("+west+"; "+north+") to b("+east+"; "+south+")";
      const box = mapImport.parseLine(text);
      line.value = box ? text : "";
      show(box);
      line.dispatchEvent(new Event("change"));
    }
    fields.forEach(input=>input.addEventListener("input",apply));
    expand.onclick = ()=>{
      fields.forEach((input,i)=>{input.valueAsNumber += i<2 ? -16 : 16;});
      apply();
    };
    copy.onclick = async ()=>{
      try {
        await navigator.clipboard.writeText(line.value);
        copy.textContent="Copied";
      } catch {
        line.select();
        copy.textContent="Press Ctrl+C";
      }
      setTimeout(()=>{copy.textContent="Copy new line";},2000);
    };
    line.addEventListener("input",sync);
    sync();
    return sync;
  },
  bind({source,terrain,line,file,current,check}) {
    let dimensions, cities = [], lastLine;
    const resize = document.createElement("div");
    resize.className="resize-box";
    current.after(resize);
    const sync = mapImport.resizeBox(resize,line,"Resize world coverage");
    const note = document.createElement("small");
    note.textContent="To add terrain, export the new area in uNmINeD and choose the matching image below. Existing addresses stay at their world coordinates.";
    resize.append(note);
    function validate() {
      const area = mapImport.parseLine(line.value);
      const scale = Number(source.value);
      const show = (text, ok="") => {
        check.textContent = text;
        check.dataset.ok = String(ok);
        return ok === true;
      };
      if (!area) return show("Paste the Rendered line with the top-left block first and bottom-right block last.",line.value ? false : "");
      const {x0,z0,bw,bh} = area;
      const w = bw*scale, h = bh*scale;
      const expected = "An area of "+bw+" × "+bh+" blocks at "+scale+":1 requires "+w+" × "+h+" px.";
      if (w*h > 300e6) return show(expected+" Reduce the export area or zoom to stay within 300 million pixels.",false);
      const image = file.files[0];
      if (image?.size > 200e6) return show("Choose an image up to 200 MB.",false);
      if (image && !dimensions) return show("Reading image dimensions…");
      if (image && !dimensions.w) return show("Could not read the image. Choose a PNG, JPEG or WebP file.",false);
      if (image && (dimensions.w !== w || dimensions.h !== h)) {
        const zoom = dimensions.w/bw;
        const tip = [1,2,4].includes(zoom) && zoom === dimensions.h/bh ?
          "Choose "+zoom+":1 for these corners." : "Check the Rendered line and zoom.";
        return show(expected+" Selected image is "+dimensions.w+" × "+dimensions.h+" px. "+tip,false);
      }
      const skipped = cities.filter(city => {
        const box = mapImport.bounds(city);
        return box.x0 < x0 || box.z0 < z0 || box.x1 >= x0+bw || box.z1 >= z0+bh ||
          box.bw*scale > 16383 || box.bh*scale > 16383;
      });
      const coverage = cities.length ? " City maps to refresh: "+(cities.length-skipped.length)+" of "+cities.length+"." : "";
      const kept = skipped.length ? " Previous images kept for "+skipped.map(c=>c.city).join(", ")+"." : "";
      return show((image ? "Size matches. " : "")+expected+coverage+kept,image ? true : "");
    }
    file.addEventListener("change", () => {
      dimensions = null;
      validate();
      const selected = file.files[0];
      if (!selected || selected.size > 200e6) return;
      const image = new Image();
      const url = URL.createObjectURL(selected);
      image.onload = image.onerror = () => {
        URL.revokeObjectURL(url);
        if (file.files[0] !== selected) return;
        dimensions = {w:image.naturalWidth,h:image.naturalHeight};
        validate();
      };
      image.src = url;
    });
    line.addEventListener("input", validate);
    line.addEventListener("change", validate);
    function update() {
      const scale = Number(source.value);
      const previous = Number(terrain.value) || 1;
      terrain.replaceChildren();
      for (const level of [1, 2, 4]) {
        if (level > scale) break;
        const label = level === scale ? level+":1 everywhere" : level+":1 world · "+scale+":1 cities";
        terrain.add(new Option(label, String(level)));
      }
      terrain.value = String(Math.min(previous, scale));
      validate();
    }
    source.addEventListener("change", update);
    update();
    function showCurrent(world, maps) {
      cities = maps;
      if (!world) {
        current.textContent = "No saved world map yet.";
        validate();
        return;
      }
      const box = mapImport.bounds(world);
      current.innerHTML = '<strong>Current world</strong><div class="map-facts"></div>'+
        '<div class="map-line"><code></code><button type="button" class="btn sm">Copy line</button>'+
        '<button type="button" class="btn sm">Use current area</button></div>'+
        '<small>Both corners are included. If the export area changed, paste the new Rendered line below.</small>';
      const facts = [
        ["Top left","X "+box.x0+" · Z "+box.z0],
        ["Bottom right","X "+box.x1+" · Z "+box.z1],
        ["Area",box.bw+" × "+box.bh+" blocks"],
        ["Source",world.w+" × "+world.h+" px at "+box.scale+":1"],
        ["Saved resolution",mapImport.resolution(world,cities)]
      ];
      for (const [label,value] of facts) {
        const fact = document.createElement("div");
        const caption = document.createElement("small");
        caption.textContent = label;
        fact.append(caption,value);
        current.querySelector(".map-facts").append(fact);
      }
      const code = current.querySelector("code");
      code.textContent = box.line;
      const [copy,use] = current.querySelectorAll("button");
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(box.line);
          copy.textContent = "Copied";
        } catch {
          window.getSelection().selectAllChildren(code);
          copy.textContent = "Press Ctrl+C";
        }
        setTimeout(()=>{ copy.textContent = "Copy line"; },2000);
      };
      use.onclick = () => {
        line.value = box.line;
        sync();
        source.value = String(box.scale);
        update();
      };
      if (lastLine === undefined || line.value === lastLine) use.onclick();
      else validate();
      lastLine = box.line;
    }
    return {showCurrent,validate};
  },
  resolution(world, cities) {
    const scale = world.scale ?? world.s;
    const terrain = scale / 2 ** (world.minLevel || 0);
    const detail = cities.some(city => city.detail);
    return "World "+terrain+":1" + (detail ? " · Cities "+scale+":1" : "");
  },
  summary(result) {
    const skipped = result.skipped || [];
    const saved = "World draft saved. "+result.cities+(result.cities===1?" city map":" city maps")+" updated · "+result.tiles+(result.tiles===1?" tile":" tiles")+" · "+result.megabytes+" MB.";
    return skipped.length ? saved+" Previous images kept for "+skipped.join(", ")+". Check coverage and image size." : saved;
  }
};
