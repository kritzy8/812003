// Minimum scale is measured in screen pixels per Minecraft block.
const styles = {
  "Primary road":   { color:"#f6a578", edge:"#ac593e", width:5, min:0 },
  "Secondary road": { color:"#f7dc77", edge:"#aa8c39", width:4, min:0 },
  "Local street":   { color:"#ffffff", edge:"#8894a1", width:3, min:.2 },
  "Service road":   { color:"#d2d9e1", edge:"#748191", width:2, min:1 },
  "Track":          { color:"#b88a57", edge:"#754724", width:2, min:.5 },
  "Pedestrian street": { color:"#d6b4df", edge:"#86618d", width:3, min:.5 },
  "Footpath":       { color:"#e97680", edge:"#963942", width:2, min:1 },
  "Cycleway":       { color:"#529cd9", edge:"#265b91", width:2, min:1 },
  "Steps":          { color:"#a16ab7", edge:"#603e78", width:2, min:1 },
  "Unclassified":   { color:"#aec8bb", edge:"#527a6a", width:3, min:.2 }
};

const hybridColors={
  "Primary road":["#f6b443","#986326"],
  "Secondary road":["#f4d489","#9b793e"],
  "Local street":["#939395","#505155"],
  "Service road":["#818286","#44474c"],
  "Track":["#aa9682","#5b5046"],
  "Pedestrian street":["#b4aaa2","#645f5d"],
  "Footpath":["#c3b8a8","#756b60"],
  "Cycleway":["#78ad9d","#395f57"],
  "Steps":["#bab5ae","#646263"],
  "Unclassified":["#a19f9c","#535457"]
};
const darkColors={
  "Primary road":["#647d9e","#26384d"],
  "Secondary road":["#506680","#223247"],
  "Local street":["#394b60","#101c2b"],
  "Service road":["#303f51","#101a29"],
  "Track":["#75644f","#342c27"],
  "Pedestrian street":["#675975","#332a43"],
  "Footpath":["#976478","#492f42"],
  "Cycleway":["#408781","#183a40"],
  "Steps":["#866ea1","#3a304e"],
  "Unclassified":["#435461","#1c2a35"]
};
function recolor(colors) {
  return Object.fromEntries(Object.entries(styles).map(([type,style])=>{
    const [color,edge]=colors[type];
    return [type,{...style,color,edge}];
  }));
}
const hybridStyles=recolor(hybridColors), darkStyles=recolor(darkColors);

export function roadStyle(road,mode="map") {
  const type=road.roadType || (road.path?"Footpath":"Unclassified");
  const palette=mode==="hybrid"?hybridStyles:mode==="dark"?darkStyles:styles;
  return palette[type] || palette.Unclassified;
}

export function roadLegend(container,mode="map") {
  container.querySelector(".road-swatches")?.remove();
  const grid=document.createElement("div");
  grid.className="road-swatches";
  grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;padding:10px 0;font-size:13px";
  for (const name of Object.keys(styles)) {
    const style=roadStyle({roadType:name},mode);
    const row=document.createElement("span");
    const sample=document.createElement("i");
    sample.style.cssText="display:inline-block;width:21px;height:7px;border-radius:4px;vertical-align:middle;margin-right:6px";
    sample.style.background=style.color;
    sample.style.border="1px solid "+style.edge;
    row.append(sample,name);
    grid.append(row);
  }
  container.append(grid);
}
