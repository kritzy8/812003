// Match public address names only. Private zoning and ownership don't determine pins.
const entries=[
  ["location-dot","Place","#546e84"],
  ["train","Train station","#406184",/\b(train station|fmrt|railway station)\b/i],
  ["landmark","Government","#526496",/\b(government|town ?hall|city hall|embassy|ministry|parliament)\b/i],
  ["shield-halved","Police","#3367ae",/\bpolice\b/i],
  ["fire-extinguisher","Fire station","#d43d36",/\bfire station\b/i],
  ["hospital","Hospital or clinic","#cc354e",/\b(hospital|clinic|medical cent(er|re))\b/i],
  ["prescription-bottle-medical","Pharmacy","#cc354e",/\bpharmacy\b/i],
  ["book-open","Library","#8d5f42",/\blibrary\b/i],
  ["school","School","#96643d",/\bschool\b/i],
  ["bed","Hotel or dormitory","#9343a7",/\b(hotel|resort|dorm(itory)?|hostel|inn)\b/i],
  ["futbol","Sports","#228354",/\b(stadium|arena|sports?|gym)\b/i],
  ["masks-theater","Performing arts","#9044b7",/\b(amphitheater|theater|theatre|concert hall)\b/i],
  ["building-columns","Museum","#8751b1",/\b(museum|gallery)\b/i],
  ["monument","Monument","#8355ac",/\b(monument|memorial|statue)\b/i],
  ["camera","Attraction","#8854c5",/\b(aquarium|zoo|observation deck|theme park)\b/i],
  ["place-of-worship","Place of worship","#85664e",/\b(temple|shrine|church|mosque|cathedral)\b/i],
  ["tree","Park","#198455",/\b(park|garden|gardens)\b/i],
  ["wheat-awn","Farm","#689034",/\bfarm\b/i],
  ["utensils","Restaurant","#c65916",/\b(restaurant|shabu|pizza|sushi|burger|kitchen)\b/i],
  ["mug-saucer","Café","#aa581e",/\b(caf[eé]|coffee|starbucks|chapayom|tea)(?!\w)/i],
  ["cake-candles","Bakery","#cd5a35",/\b(bakery|cake|pastry)\b/i],
  ["martini-glass","Bar","#a65384",/\b(bar|pub)\b/i],
  ["cart-shopping","Market or grocery","#2274bb",/\b(supermarket|market|grocery|7-11)\b/i],
  ["bag-shopping","Shopping mall","#2274bb",/\bmall\b/i],
  ["store","Shop","#2274bb",/\b(shop|store|boutique)\b/i],
  ["money-bill","Bank or ATM","#207c7a",/\b(bank|atm)\b/i],
  ["people-group","Convention center","#8053a2",/\bconvention cent(er|re)\b/i],
  ["server","Server facility","#476780",/\b(server building|control center|data center)\b/i],
  ["dungeon","Portal","#8746ac",/\bportal\b/i],
  ["industry","Industry","#657481",/\b(factory|plant|mill)\b/i],
  ["warehouse","Warehouse","#637888",/\bwarehouse\b/i],
  ["plane","Airport","#2667a3",/\bairport\b/i],
  ["anchor","Harbor","#2667a3",/\b(harbo[u]?r|pier|port)\b/i],
  ["bus","Bus stop","#2667a3",/\bbus (stop|terminal)\b/i],
  ["square-parking","Parking","#2667a3",/\bparking\b/i],
  ["building","Office","#58748f",/\b(office|headquarters|tower|co-working)\b/i],
  ["graduation-cap","University","#91613f",/\b(university|faculty|college|campus)\b/i],
  ["house","Home","#627d90",/\b(house|home|rowhouse|residence|apartment)\b/i]
];
export const placeIcons=new Map(entries.map(([icon,label,color,pattern])=>[icon,{icon,label,color,pattern}]));
export function placeIcon(address) {
  if (address.placeIcon==="dot") return null;
  const explicit=placeIcons.get(address.placeIcon);
  if (explicit) return explicit;
  for (const item of placeIcons.values()) if (item.pattern?.test(address.name || "")) return item;
  return null;
}
