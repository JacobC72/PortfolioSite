// Reads Strava's activities.csv (from the bulk export) and adds it up per hobby.

/** Activity types that are plainly one of the site's hobbies. Anything else (walks, virtual rides,
 * workouts) is reported, never guessed. Compared without spaces or case. */
const HOBBY_OF = {
  hike: 'hiking',
  run: 'running',
  trailrun: 'running',
  ride: 'cycling',
  gravelride: 'cycling',
  mountainbikeride: 'cycling',
  swim: 'swimming',
};
const RACE = /\b(race|marathon|triathlon|parkrun|duathlon|ironman|10k|sportive)\b/i;

/** @typedef {{ id: string, month: string, name: string, type: string, hobby: string | null, file: string,
 *   distanceM: number, climbM: number, movingS: number, race: boolean }} Activity */

/** CSV with quoted fields, which may hold commas, doubled quotes and line breaks. @param {string} text */
export function parseCsv(text) {
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (src[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length > 0) rows.push([...row, field]);
  return rows;
}

/** @param {string} text activities.csv @returns {Activity[]} */
export function readActivities(text) {
  const [head = [], ...rows] = parseCsv(text);
  // Distance is listed twice: first as shown in the app (km, but metres for swims), then in metres.
  const metres = head.lastIndexOf('Distance');
  if (metres === head.indexOf('Distance')) throw new Error('activities.csv: expected two Distance columns (the second in metres)');
  const column = (/** @type {string} */ name) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`activities.csv has no "${name}" column; it has: ${head.join(', ')}`);
    return i;
  };
  const [id, date, name, type, file, moving, climb] = [
    'Activity ID',
    'Activity Date',
    'Activity Name',
    'Activity Type',
    'Filename',
    'Moving Time',
    'Elevation Gain',
  ].map(column);
  return rows
    .filter((r) => r.length > 1)
    .map((r) => {
      const get = (/** @type {number | undefined} */ i) => r[i ?? -1] ?? '';
      const amount = (/** @type {number | undefined} */ i) => {
        const v = Number(get(i));
        if (!Number.isFinite(v) || v < 0) throw new Error(`activities.csv: activity ${get(id)} has "${get(i)}" for ${head[i ?? -1]}`);
        return v;
      };
      const when = new Date(`${get(date)} UTC`);
      if (Number.isNaN(when.getTime())) throw new Error(`activities.csv: can't read the date "${get(date)}"`);
      const key = get(type).replace(/[\s-]/g, '').toLowerCase();
      return {
        id: get(id),
        month: when.toISOString().slice(0, 7),
        name: get(name),
        type: get(type),
        hobby: Object.hasOwn(HOBBY_OF, key) ? HOBBY_OF[/** @type {keyof typeof HOBBY_OF} */ (key)] : null,
        file: get(file),
        distanceM: amount(metres),
        climbM: amount(climb),
        movingS: amount(moving),
        race: RACE.test(get(name)),
      };
    });
}

const LIST_HOBBY = { H: 'hiking', R: 'running', B: 'cycling', S: 'swimming', X: null };

/**
 * A hand-made list, for when Strava's bulk export can't be had: one activity a line, as
 * "R 2026-11-20 1:41:35 20.01 95" (kind, date, moving time, km, climb in metres). Kinds are
 * H(ike), R(un), B(ike), S(wim) and X (left out of the totals).
 * @param {string} text @returns {Activity[]}
 */
export function readList(text) {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .map((line) => {
      const m = /^([HRBSX]) (\d{4}-\d{2})-\d{2} ((?:\d+:)?\d+:\d{2}) (\d+(?:\.\d+)?) (\d+)$/.exec(line.trim());
      if (!m) throw new Error(`Can't read this line of the list: "${line}"`);
      const [, kind = 'X', month = '', time = '', km, climb] = m;
      return {
        id: '',
        month,
        name: '',
        type: kind === 'X' ? 'left out in the list' : kind,
        hobby: LIST_HOBBY[/** @type {keyof typeof LIST_HOBBY} */ (kind)],
        file: '',
        distanceM: Number(km) * 1000,
        climbM: Number(climb),
        movingS: time.split(':').reduce((s, part) => s * 60 + Number(part), 0),
        race: false,
      };
    });
}

/** Totals per hobby over all time and for each year, and the types left out (with how many of
 * each). @param {Activity[]} activities */
export function totals(activities) {
  /** @type {Record<string, number>} */
  const leftOut = {};
  for (const a of activities) if (a.hobby === null) leftOut[a.type] = (leftOut[a.type] ?? 0) + 1;
  const asOf = activities.reduce((m, a) => (a.month > m ? a.month : m), '');
  const years = [...new Set(activities.filter((a) => a.hobby !== null).map((a) => a.month.slice(0, 4)))].sort();
  return {
    asOf,
    hobbies: perHobby(activities),
    years: Object.fromEntries(years.map((y) => [y, perHobby(activities.filter((a) => a.month.startsWith(y)))])),
    leftOut,
  };
}

/** @param {Activity[]} activities */
function perHobby(activities) {
  /** @type {Record<string, { count: number, distanceKm: number, longestKm: number, climbM: number, hours: number }>} */
  const hobbies = {};
  for (const hobby of ['hiking', 'running', 'cycling', 'swimming']) {
    const mine = activities.filter((a) => a.hobby === hobby);
    if (mine.length === 0) continue;
    const sum = (/** @type {(a: Activity) => number} */ f) => mine.reduce((t, a) => t + f(a), 0);
    hobbies[hobby] = {
      count: mine.length,
      distanceKm: Math.round(sum((a) => a.distanceM) / 100) / 10,
      longestKm: Math.round(Math.max(...mine.map((a) => a.distanceM)) / 100) / 10,
      climbM: Math.round(sum((a) => a.climbM)),
      hours: Math.round(sum((a) => a.movingS) / 360) / 10,
    };
  }
  return hobbies;
}

/**
 * Candidates to feature, per hobby: the longest, the hilliest and anything named like a race.
 * Only activities with a track file. @param {Activity[]} activities @param {number} [each]
 */
export function shortlist(activities, each = 6) {
  const tracked = activities.filter((a) => a.hobby !== null && a.file !== '');
  const picked = new Set();
  for (const hobby of new Set(tracked.map((a) => a.hobby))) {
    const mine = tracked.filter((a) => a.hobby === hobby);
    for (const a of mine.toSorted((x, y) => y.distanceM - x.distanceM).slice(0, each)) picked.add(a);
    for (const a of mine.toSorted((x, y) => y.climbM - x.climbM).slice(0, each)) picked.add(a);
    for (const a of mine) if (a.race) picked.add(a);
  }
  return tracked
    .filter((a) => picked.has(a))
    .sort((x, y) => (x.hobby ?? '').localeCompare(y.hobby ?? '') || y.distanceM - x.distanceM);
}
