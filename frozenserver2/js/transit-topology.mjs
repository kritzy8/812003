// Extensions leave a main-line junction and run outwards from it. The
// configured junction wins over the nearest main stop in storage order.
// "end" identifies an extension continuing past a non-loop line's endpoint.
export function extensionsOf(line) {
  const st = line.stops, out = [];
  const main = st.filter((p) => !p.ext);
  st.forEach((p) => {
    if (!p.ext || out.some((e) => e.name === p.ext)) return;
    const idx = st.map((q, j) => (q.ext === p.ext ? j : -1)).filter((j) => j >= 0);
    const before = st.slice(0, idx[0]).reverse().find((q) => !q.ext);
    const after = st.slice(idx[idx.length - 1] + 1).find((q) => !q.ext);
    const set = line.exts?.[p.ext]?.from;
    const junction = main.find((q) => q.st === set) || before || after || null;
    const jAt = st.indexOf(junction), ji = main.indexOf(junction);
    let stops = idx.map((j) => st[j]);
    if (junction && jAt > idx[0]) stops = stops.reverse();
    const end = !!junction && !line.loop && ((ji === main.length - 1 && jAt < idx[0]) || (ji === 0 && jAt > idx[0]));
    out.push({ name: p.ext, shuttle: !!line.exts?.[p.ext]?.shuttle, junction: junction?.st || null, junctionStop: junction, stops, end, color: line.color });
  });
  return out;
}

export function trackPairs(line) {
  const main = line.stops.filter((p) => !p.ext);
  const pairs = main.slice(0, -1).map((p, i) => [p, main[i + 1]]);
  if (line.loop && main.length > 2) pairs.push([main[main.length - 1], main[0]]);
  for (const e of extensionsOf(line)) {
    const chain = e.junctionStop ? [e.junctionStop, ...e.stops] : e.stops;
    chain.slice(0, -1).forEach((p, i) => pairs.push([p, chain[i + 1]]));
  }
  return pairs;
}

// Choose the display start for a loop without changing its circular sequence.
export function mainLineDisplayStops(line) {
  const main = line.stops.filter((stop) => !stop.ext);
  const start = line.loop ? main.findIndex((stop) => /^0*1$/.test(String(stop.n))) : -1;
  return start > 0 ? [...main.slice(start), ...main.slice(0, start)] : main;
}
