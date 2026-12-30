// A Modrinth pack is a ZIP containing a manifest. Mod files stay on Modrinth.
function packArchive(pack) {
  const manifest = {
    formatVersion: 1, game: "minecraft", versionId: pack.version, name: "Frozen Server 2",
    summary: pack.notes,
    dependencies: { minecraft: pack.game, "fabric-loader": pack.loader },
    files: pack.pins.map(pin => ({
      path: "mods/" + pin.filename,
      hashes: {sha1: pin.sha1, sha512: pin.sha512},
      downloads: [pin.url], fileSize: pin.size
    }))
  };
  const encoder = new TextEncoder();
  const data = encoder.encode(JSON.stringify(manifest, null, 2));
  return zipArchive([{path:"modrinth.index.json",data}], "application/x-modrinth-modpack+zip");
}

// JARs already contain compressed data. Store them byte-for-byte in a ZIP.
function zipArchive(files, type = "application/zip") {
  const encoder = new TextEncoder();
  const table = Uint32Array.from({length:256}, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value;
  });
  const contents = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const {path,data} of files) {
    const name = encoder.encode(path);
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 255];
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x800, true); // UTF-8 filenames
    local.setUint16(12, 33, true); // DOS date 1980-01-01
    local.setUint32(14, ~crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer).set(new Uint8Array(local.buffer, 4), 6);
    central.setUint32(42, offset, true);
    contents.push(local,name,data);
    directory.push(central,name);
    offset += local.byteLength + name.length + data.length;
    directorySize += central.byteLength + name.length;
    if (offset + directorySize >= 0xffffffff) throw Error("This release exceeds the ZIP size limit.");
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...contents,...directory,end], {type});
}

async function downloadZip(pack, report) {
  const files = [];
  const queue = pack.pins.slice();
  const controller = new AbortController();
  async function worker() {
    while (queue.length && !controller.signal.aborted) {
      const pin = queue.shift();
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]);
        const response = await fetch(pin.url, {signal});
        if (!response.ok) throw Error();
        const data = new Uint8Array(await response.arrayBuffer());
        const digest = await crypto.subtle.digest("SHA-512",data);
        const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
        if (data.length !== pin.size || hash !== pin.sha512) throw Error();
        if (controller.signal.aborted) return;
        files.push({path:"mods/" + pin.filename,data});
        report("Verified " + files.length + " of " + pack.pins.length + " mods…");
      } catch {
        if (controller.signal.aborted) return;
        controller.abort();
        throw Error("Could not download and verify " + pin.name + ".");
      }
    }
  }
  report("Downloading " + pack.pins.length + " mods from Modrinth…");
  await Promise.all(Array.from({length:4},worker));
  saveDownload(pack, "zip", zipArchive(files));
}

function downloadRelease(pack, format) {
  const lines = [
    "Frozen Server 2 " + pack.version + " · " + pack.state,
    "Minecraft " + pack.game + " · Fabric Loader " + pack.loader,
    pack.date && "Tested " + pack.date, pack.notes, "",
    ...pack.pins.map(pin => [pin.name, pin.version, pin.filename, pin.note].filter(Boolean).join(" · "))
  ];
  const file = format === "mrpack" ? packArchive(pack) : new Blob([lines.join("\r\n")], {type:"text/plain;charset=utf-8"});
  saveDownload(pack, format, file);
}

function saveDownload(pack, format, file) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(file);
  anchor.download = "FS2-" + pack.version + "." + format;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
}
