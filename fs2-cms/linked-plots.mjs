// Keep both IDs for geometry, pins and wiki links. The first entrance supplies
// the lot's identity. Other entrances can have their own tenants and names.
export function syncPlots(features,addresses,previous=[],edit=x=>x) {
  const old=new Map(previous.map(a=>[a.id,a]));
  const groups=new Map();
  for (const a of addresses) {
    if (!a.plot) continue;
    if (!groups.has(a.plot)) groups.set(a.plot,[]);
    groups.get(a.plot).push(a);
  }
  function assign(item,values) {
    if (Object.keys(values).some(k=>item[k]!==values[k])) Object.assign(edit(item),values);
  }
  for (const plot of features) {
    const linked=groups.get(plot.id);
    if (plot.type!=="plot" || !linked) continue;
    const primary=linked[0];
    const shared={};
    for (const key of ["city","zoning"]) {
      const changed=linked.find(a=>{
        const before=old.get(a.id);
        return before?.plot===plot.id && before[key]!==a[key];
      });
      shared[key]=changed ? changed[key] : linked.find(a=>a[key])?.[key] || plot[key] || "";
    }
    assign(plot,{...shared,name:primary.name,owner:primary.owner,nameTh:primary.nameTh,ownerTh:primary.ownerTh});
    for (const a of linked) assign(a,shared);
  }
}
