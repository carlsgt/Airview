// Builds flights.json: every airliner adsb.lol can see right now, matched to its
// route so the page can tell intercontinental flights from the rest.
//
//   node scripts/build-flights.mjs <reference folder> <output file>
//
// The reference folder holds two free downloads (see .github/workflows/flights.yml):
//   routes/        from github.com/vradarserver/standing-data (public domain)
//   airports.csv   from github.com/davidmegginson/ourairports-data (public domain)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [reference, output] = process.argv.slice(2);
if (!reference || !output) {
  console.error('Usage: node scripts/build-flights.mjs <reference folder> <output file>');
  process.exit(1);
}

// Airliner type codes. One request per group returns those types worldwide.
const TYPES = [
  // Long-haul size
  'A306,A30B,A310,A332,A333,A337,A338,A339,A342,A343,A345,A346,A359,A35K,A388,B742,B744,B748,' +
  'B752,B753,B762,B763,B764,B772,B773,B77L,B77W,B788,B789,B78X,MD11',
  // Single-aisle and regional
  'A318,A319,A320,A321,A19N,A20N,A21N,BCS1,BCS3,B712,B732,B733,B734,B735,B736,B737,B738,B739,' +
  'B37M,B38M,B39M,B3XM,MD82,MD83,MD88,MD90,C919,E170,E75L,E75S,E190,E195,E290,E295,CRJ1,CRJ2,' +
  'CRJ7,CRJ9,CRJX,E135,E145,E45X,AJ27,SU95,F70,F100,RJ85,RJ1H,B461,B462,B463,AT43,AT45,AT46,' +
  'AT72,AT73,AT75,AT76,DH8A,DH8B,DH8C,DH8D,SF34,D328,SB20',
];
const MAX_AGE = 120;          // seconds; ignore positions older than this
const AIRLINE_FLIGHT = /^[A-Z]{3}\d/; // three-letter airline code, then a number

const parseCsv = text => {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  const [names, ...body] = rows;
  return body.map(cells => Object.fromEntries(names.map((name, i) => [name, cells[i]])));
};

const loadAirports = () => {
  const airports = new Map();
  for (const a of parseCsv(readFileSync(join(reference, 'airports.csv'), 'utf8'))) {
    if (a.type === 'closed') continue;
    const airport = {
      iata: a.iata_code, city: a.municipality || a.name, continent: a.continent,
      country: a.iso_country, lat: +a.latitude_deg, lng: +a.longitude_deg,
    };
    for (const code of [a.ident, a.gps_code, a.icao_code]) {
      if (code && (code === a.icao_code || !airports.has(code))) airports.set(code, airport);
    }
  }
  return airports;
};

const loadRoutes = wanted => {
  const routes = new Map(), folder = join(reference, 'routes');
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!file.endsWith('.csv')) continue;
    for (const line of readFileSync(join(folder, file), 'utf8').split('\n')) {
      const callsign = line.slice(0, line.indexOf(','));
      if (wanted.has(callsign)) routes.set(callsign, line.trim().split(',')[4].split('-'));
    }
  }
  return routes;
};

const rad = Math.PI / 180;
const distance = (a, b) => { // km
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
};
const bearing = (a, b) => Math.atan2(
  Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad),
  Math.cos(a.lat * rad) * Math.sin(b.lat * rad) -
  Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad)) / rad;

// A callsign can cover several legs (Atlanta to El Paso and back). Pick the leg the
// plane is on: the one it is least out of the way for, and heading along.
// Returns null when no leg fits, which means the listed route is out of date.
const currentLeg = (plane, stops) => {
  let best = null;
  for (let i = 0; i + 1 < stops.length; i++) {
    const [from, to] = [stops[i], stops[i + 1]];
    const length = distance(from, to);
    const detour = distance(from, plane) + distance(plane, to) - length;
    if (from === to || detour > 300 + 0.35 * length) continue;
    const off = Math.abs((bearing(plane, to) - plane.track + 540) % 360 - 180);
    const score = detour + 2 * off;
    if (!best || score < best.score) best = { from, to, score };
  }
  return best;
};

// Same-country flights never count, so Los Angeles to Honolulu is not intercontinental.
const isIntercontinental = ({ from, to }) => from.continent !== to.continent && from.country !== to.country;

const fetchPlanes = async types => {
  const response = await fetch(`https://api.adsb.lol/v2/type/${types}`, {
    headers: { 'User-Agent': 'airview-globe' }, signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`adsb.lol answered ${response.status}`);
  const { now, ac } = await response.json();
  return ac.map(plane => ({ ...plane, time: now / 1000 - plane.seen_pos }));
};

const seen = new Map();
let newest = 0;
for (const types of TYPES) {
  for (const p of await fetchPlanes(types)) {
    const callsign = (p.flight ?? '').trim();
    if (!AIRLINE_FLIGHT.test(callsign) || p.alt_baro === 'ground' || !(p.seen_pos <= MAX_AGE)) continue;
    if (![p.lat, p.lon, p.track, p.gs].every(Number.isFinite)) continue;
    newest = Math.max(newest, p.time);
    seen.set(p.hex, {
      callsign, type: p.t, lat: p.lat, lng: p.lon, track: p.track, speed: p.gs,
      altitude: p.alt_baro ?? p.alt_geom ?? 0, time: p.time,
    });
  }
}
const planes = [...seen.values()];
if (!planes.length) throw new Error('adsb.lol returned no planes; keeping the last file');

const airports = loadAirports();
const routes = loadRoutes(new Set(planes.map(p => p.callsign)));
const usedAirports = {};
const label = airport => {
  const id = airport.iata || airport.city;
  usedAirports[id] = [airport.city, airport.country, +airport.lat.toFixed(2), +airport.lng.toFixed(2)];
  return id;
};

const time = Math.round(newest);
const count = { intercontinental: 0, within: 0, unknown: 0 };
const rows = planes.map(p => {
  const stops = (routes.get(p.callsign) ?? []).map(code => airports.get(code)).filter(Boolean);
  const leg = currentLeg(p, stops);
  const kind = !leg ? 'unknown' : isIntercontinental(leg) ? 'intercontinental' : 'within';
  count[kind]++;
  return [
    p.callsign, p.type, +p.lat.toFixed(3), +p.lng.toFixed(3), Math.round(p.track), Math.round(p.speed),
    p.altitude, Math.max(0, Math.round(time - p.time)),
    leg ? label(leg.from) : null, leg ? label(leg.to) : null, kind[0],
  ];
});

writeFileSync(output, JSON.stringify({
  time,
  source: 'Positions: adsb.lol contributors, Open Database License 1.0. Routes: Virtual Radar Server standing data. Airports: OurAirports.',
  license: 'https://opendatacommons.org/licenses/odbl/1-0/',
  columns: ['callsign', 'type', 'lat', 'lng', 'track', 'speed', 'altitude', 'age', 'from', 'to', 'kind'],
  flights: rows,
  airports: usedAirports,
}));
console.log(`${rows.length} flights`, count);
