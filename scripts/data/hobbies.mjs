// Turns a Strava export into the site's hobby figures and trails (BW-1). Runs locally only:
// the export stays in data/raw/strava/ (gitignored), and only what this script writes is committed.
//
//   npm run data:hobbies                            print the totals; write a local shortlist
//   npm run data:hobbies -- --write                 also write src/content/hobby-stats.json
//   npm run data:hobbies -- --trail <file> <slug>   write src/trails/routes/<slug>.json from one track
//
// Totals come from the bulk export's activities.csv or, without one, from list.txt (a hand-made
// list: see readList). <file> is a GPX, TCX or FIT file in data/raw/strava/activities/.
//
// A trail needs data/raw/strava/private.json, e.g. [{ "name": "home", "lat": 53.1, "lon": -4.1 }]:
// nothing within 500 m of those places is published. Without that file, add --nothing-private to
// say that this one track passes nowhere private. --clip 200 also cuts 200 m off each end.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { tileOf, toGrid } from './activities/grid.mjs';
import { readTrack } from './activities/read.mjs';
import { readActivities, readList, shortlist, totals } from './activities/totals.mjs';
import { toTrail, trailProblems, zoneFor } from './activities/trail.mjs';

const EXPORT = 'data/raw/strava';
const TERRAIN = 'data/raw/terr50_gagg_gb.zip';

const track = async (file) => readTrack(file, new Uint8Array(await readFile(`${EXPORT}/${file}`)));

const onTerrain = (points, tiles) =>
  points.every((p) => {
    const g = toGrid(p.lat, p.lon);
    return tiles.has(tileOf(g.east, g.north));
  });

/** The OS tiles that exist: Great Britain's land. Null if the terrain hasn't been downloaded. */
async function terrainTiles() {
  if (!existsSync(TERRAIN)) return null;
  const tiles = new Set();
  unzipSync(new Uint8Array(await readFile(TERRAIN)), {
    filter: (f) => {
      const m = /\/([a-z]{2}\d{2})_[^/]*\.zip$/i.exec(f.name);
      if (m) tiles.add(m[1].toLowerCase());
      return false;
    },
  });
  if (tiles.size === 0) throw new Error(`No terrain tiles found in ${TERRAIN}`);
  return tiles;
}

/** Private places, and a salt made once, so the hidden circles stay the same from run to run. */
async function privateZones(nothingPrivate) {
  const file = `${EXPORT}/private.json`;
  if (!existsSync(file)) {
    if (nothingPrivate) return [];
    throw new Error(`${file} is missing: list the private places first, or add --nothing-private for this track`);
  }
  const places = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(places) || !places.every((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon))) {
    throw new Error(`${file} must be a list of places, each with a "lat" and "lon" number`);
  }
  const saltFile = `${EXPORT}/salt.txt`;
  if (!existsSync(saltFile)) await writeFile(saltFile, randomBytes(32).toString('hex'));
  const salt = (await readFile(saltFile, 'utf8')).trim();
  return places.map((p) => zoneFor(p, salt));
}

async function writeTrail(file, slug, nothingPrivate, clip) {
  if (!Number.isFinite(clip) || clip < 0) throw new Error('--clip needs a number of metres, e.g. --clip 200');
  if (!file || !/^[a-z0-9][a-z0-9-]*$/.test(slug ?? '')) throw new Error('Usage: npm run data:hobbies -- --trail <file> <slug>');
  const points = await track(`activities/${file}`);
  const tiles = await terrainTiles();
  if (!tiles) throw new Error('Run npm run data:terrain first: the trail is checked against the terrain');
  if (!onTerrain(points, tiles)) throw new Error('This track leaves the OS terrain (abroad or at sea)');
  const trail = toTrail(points, await privateZones(nothingPrivate), { clip });
  const problems = trailProblems(trail);
  if (problems.length) throw new Error(`Not written: ${problems.join('; ')}`);
  const json = `${JSON.stringify(trail)}\n`;
  await mkdir('src/trails/routes', { recursive: true });
  await writeFile(`src/trails/routes/${slug}.json`, json);
  const kept = trail.segments.reduce((n, s) => n + s.length, 0);
  const km = trail.segments.at(-1).at(-1)[3] / 1000;
  console.log(
    `src/trails/routes/${slug}.json: ${points.length} points to ${kept} in ${trail.segments.length} part(s), ${km.toFixed(1)} km on the map, ${(json.length / 1024).toFixed(0)} KB`,
  );
}

async function writeShortlist(activities) {
  const tiles = await terrainTiles();
  const lines = ['| ID | Hobby | Month | Name | km | Climb m | Notes |', '| --- | --- | --- | --- | --- | --- | --- |'];
  for (const a of shortlist(activities)) {
    const notes = a.race ? ['race?'] : [];
    try {
      const points = await track(a.file);
      if (points.length === 0) notes.push('no GPS route');
      else if (!tiles) notes.push('terrain not checked');
      else if (!onTerrain(points, tiles)) notes.push('leaves the OS terrain (abroad or at sea)');
    } catch (e) {
      notes.push(`unreadable: ${e instanceof Error ? e.message : e}`);
    }
    lines.push(
      `| ${a.id} | ${a.hobby} | ${a.month} | ${a.name.replaceAll('|', '/')} | ${(a.distanceM / 1000).toFixed(1)} | ${Math.round(a.climbM)} | ${notes.join(', ')} |`,
    );
  }
  await writeFile(`${EXPORT}/shortlist.md`, `${lines.join('\n')}\n`);
  console.log(`\nShortlist: ${EXPORT}/shortlist.md (local only)`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--trail') return writeTrail(args[1], args[2], args.includes('--nothing-private'), args.includes('--clip') ? Number(args[args.indexOf('--clip') + 1]) : 0);

  const csv = `${EXPORT}/activities.csv`;
  const list = `${EXPORT}/list.txt`;
  const exported = existsSync(csv);
  if (!exported && !existsSync(list)) throw new Error(`Neither ${csv} (Strava's bulk export) nor ${list} (a hand-made list) exists`);
  const activities = exported ? readActivities(await readFile(csv, 'utf8')) : readList(await readFile(list, 'utf8'));

  const { asOf, hobbies, years, leftOut } = totals(activities);
  console.log(`${activities.length} activities, up to ${asOf}`);
  console.table(hobbies);
  for (const [year, of] of Object.entries(years)) {
    console.log(year);
    console.table(of);
  }
  if (Object.keys(leftOut).length) console.log('Not counted (no matching hobby):', leftOut);
  if (args[0] === '--write') {
    await writeFile('src/content/hobby-stats.json', `${JSON.stringify({ asOf, hobbies, years }, null, 2)}\n`);
    console.log('Wrote src/content/hobby-stats.json');
  }
  if (exported) await writeShortlist(activities);
}

try {
  await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
