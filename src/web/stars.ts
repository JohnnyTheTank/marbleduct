/** The number of stars of the project on GitHub. */
const REPOSITORY = 'JohnnyTheTank/marbleduct';
const KEEP = 60 * 60 * 1000;

/** Asked for once an hour. Without an answer, there is simply no number. */
export async function stars(): Promise<number | null> {
  const now = Date.now();
  try {
    const kept = JSON.parse(localStorage.getItem('stars') ?? 'null');
    if (kept && now - kept.at < KEEP) return kept.count;
  } catch {
    // Nothing kept, or nothing that can be read.
  }
  try {
    const answer = await fetch(`https://api.github.com/repos/${REPOSITORY}`);
    if (!answer.ok) return null;
    const count = Number((await answer.json()).stargazers_count);
    if (!Number.isFinite(count)) return null;
    localStorage.setItem('stars', JSON.stringify({ at: now, count }));
    return count;
  } catch {
    return null;
  }
}
