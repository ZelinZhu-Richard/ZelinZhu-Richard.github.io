// The great book's small sums, on their own so that they can be tested without a page.

/** The leaves that show together with leaf i, two to an opening (or one): their numbers, in order. */
export function leavesAt(i, per, count) {
  const first = Math.max(0, Math.min(count - 1, i)); const from = first - (first % per);
  return Array.from({ length: per }, (_, k) => from + k).filter(k => k < count);
}
/** Entries in the book's order into topics, for the hall: [{ id, name, entries }]. */
export function drawn(entries) {
  const topics = [];
  for (const { name, ...entry } of entries) { let t = topics.find(x => x.id === entry.topic); if (!t) topics.push(t = { id: entry.topic, name, entries: [] }); t.entries.push(entry); }
  return topics;
}
