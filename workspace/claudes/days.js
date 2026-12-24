// Which Claude is the Claude of the day. The ten take turns, one a day, by the visitor's own calendar.
import { SCENES } from './scenes.js';

// To choose a day's mood by hand, add a line: 'YYYY-MM-DD': 'id' (an id from scenes.js: snowman, telescope, piano,
// pushups, noodles, sunflower, coding, fishing, sleeping, painting). Every other day keeps its turn.
export const PICKS = {
  // '2027-01-01': 'telescope',
};

const FIRST = Date.UTC(2026, 11, 23) / 864e5; // the snowman's day
const pad = n => String(n).padStart(2, '0');

export function claudeOfTheDay(date = new Date(), picks = PICKS) {
  const y = date.getFullYear(), m = date.getMonth(), d = date.getDate();
  const picked = SCENES.find(x => x.id === picks[`${y}-${pad(m + 1)}-${pad(d)}`]);
  if (picked) return picked;
  const n = SCENES.length;
  return SCENES[(((Date.UTC(y, m, d) / 864e5 - FIRST) % n) + n) % n];
}
