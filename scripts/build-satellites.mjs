// Builds satellites.json: the orbits of a few well-known satellites, from CelesTrak.
//
//   node scripts/build-satellites.mjs <output file>
//
// CelesTrak asks for one download per update, CSV format, and to stop at the first error,
// so this runs once a day and gives up rather than retrying.
import { writeFileSync } from 'node:fs';

const [output] = process.argv.slice(2);
if (!output) {
  console.error('Usage: node scripts/build-satellites.mjs <output file>');
  process.exit(1);
}

// Add or remove satellites here. `id` is the catalog number at celestrak.org/satcat, and `check`
// must appear in the name CelesTrak gives for it, so that a mistyped number is caught.
// All are in low orbit: anything much higher would be off the screen at the page's normal zoom.
const SATELLITES = [
  { id: 25544, check: 'ISS', name: 'Space Station', about: 'International Space Station, with a crew on board' },
  { id: 48274, check: 'CSS', name: 'Tiangong', about: 'China\u2019s space station, with a crew on board' },
  { id: 20580, check: 'HST', name: 'Hubble', about: 'Hubble Space Telescope, launched in 1990' },
  { id: 33053, check: 'GLAST', name: 'Fermi', about: 'NASA gamma-ray telescope' },
  { id: 39084, check: 'LANDSAT 8', name: 'Landsat 8', about: 'Photographs Earth\u2019s land for NASA and USGS' },
  { id: 49260, check: 'LANDSAT 9', name: 'Landsat 9', about: 'Photographs Earth\u2019s land for NASA and USGS' },
  { id: 25994, check: 'TERRA', name: 'Terra', about: 'NASA Earth science satellite, launched in 1999' },
  { id: 27424, check: 'AQUA', name: 'Aqua', about: 'NASA Earth science satellite, launched in 2002' },
  { id: 43013, check: 'NOAA 20', name: 'NOAA-20', about: 'US weather satellite that passes over both poles' },
  { id: 54754, check: 'SWOT', name: 'SWOT', about: 'US and French satellite that measures water height' },
];
const FIELDS = ['EPOCH', 'MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT'];

const fetchOrbit = async ({ id, check, name, about }) => {
  const response = await fetch(`https://celestrak.org/NORAD/elements/gp.php?CATNR=${id}&FORMAT=csv`, {
    headers: { 'User-Agent': 'airview-globe' }, signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`CelesTrak answered ${response.status} for ${name}`);
  const [names, values] = (await response.text()).trim().split(/\r?\n/).map(line => line.split(','));
  const row = Object.fromEntries(names.map((field, i) => [field, values?.[i]]));
  if (!row.EPOCH) { // no orbit any more, for example after re-entry
    console.warn(`No orbit listed for ${name}, leaving it out`);
    return null;
  }
  if (!row.OBJECT_NAME.includes(check)) throw new Error(`${id} is ${row.OBJECT_NAME}, not ${name}`);
  const orbit = { NORAD_CAT_ID: id };
  for (const field of FIELDS) {
    orbit[field] = field === 'EPOCH' ? row.EPOCH : Number(row[field]);
    if (field !== 'EPOCH' && !Number.isFinite(orbit[field])) throw new Error(`Bad ${field} for ${name}`);
  }
  console.log(`${row.OBJECT_NAME}: orbit from ${row.EPOCH}`);
  return { name, about, orbit };
};

const satellites = [];
for (const wanted of SATELLITES) {
  const found = await fetchOrbit(wanted);
  if (found) satellites.push(found);
}
if (!satellites.length) throw new Error('No orbits found; keeping the last file');
writeFileSync(output, JSON.stringify({ time: Math.floor(Date.now() / 1000), satellites }));
