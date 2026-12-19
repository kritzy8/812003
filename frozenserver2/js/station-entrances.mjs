export function entranceLabel(index) {
  return "Entrance " + (index + 1);
}

export function stationStops(lines, station) {
  return lines.flatMap(line => line.stops.filter(stop => stop.st === station.id));
}

export function exitServesLine(door, code) {
  return !door.lineCodes || door.lineCodes.includes(code);
}

export function assignEntrance(stop, door, previous) {
  // Stops created before track points were introduced use the entrance as their track point.
  if (!stop.track && previous && (previous[0] !== door.point[0] || previous[1] !== door.point[1]))
    stop.track = previous;
  stop.door = door.id;
  stop.entrance = door.point;
}

export function reuseEntrances(station, stops, shared, makeId) {
  const doors = [];
  function entrance(point) {
    if (!point) return;
    let door = doors.find(door => door.point[0] === point[0] && door.point[1] === point[1]);
    if (!door) {
      door = {id:makeId(), name:entranceLabel(doors.length), point};
      doors.push(door);
    }
    return door;
  }
  const main = entrance(shared);
  for (const stop of stops) {
    const door = entrance(stop.entrance) || main;
    if (door) assignEntrance(stop, door);
  }
  station.doors = doors;
  if (doors.length) station.mainDoor = (main || doors[0]).id;
}

export function mergeEntrances(station, stops, source, target) {
  if (source === target || !station.doors.includes(source) || !station.doors.includes(target)) return;
  if (source.address && target.address && source.address!==target.address) return;
  if (source.lineCodes && target.lineCodes) target.lineCodes=[...new Set([...target.lineCodes,...source.lineCodes])];
  else delete target.lineCodes;
  if (source.address && !target.address) {
    target.address=source.address;
    moveEntrance(stops,target,source.point);
  }
  for (const stop of stops) if (stop.door === source.id) assignEntrance(stop, target, source.point);
  station.doors = station.doors.filter(door => door !== source);
  if (station.mainDoor === source.id) station.mainDoor = target.id;
}

export const addressPoint = address => [address.x+.5,address.z+.5];

export function moveEntrance(stops, door, point) {
  const previous=door.point;
  if (previous[0]===point[0] && previous[1]===point[1]) return;
  door.point=point;
  for (const stop of stops) if (stop.door===door.id) assignEntrance(stop,door,previous);
}

export function syncEntranceAddresses(transit, addresses) {
  const byId=new Map(addresses.map(address=>[address.id,address]));
  for (const station of transit.stations) for (const door of station.doors || []) {
    const address=byId.get(door.address);
    if (!address || ![address.x,address.z].every(Number.isSafeInteger)) continue;
    moveEntrance(stationStops(transit.lines,station),door,addressPoint(address));
  }
}
