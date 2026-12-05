/* Command-line arguments shared by the scripts. */

const BARE_PLAYLIST_ID = /^(PL|UU|LL|FL|OL|RD)[\w-]{10,}$/;

/** Playlist ID from a playlist link, a watch link with `list=`, or a bare ID. */
export function playlistId(input) {
  const text = String(input || '').trim();
  if (BARE_PLAYLIST_ID.test(text)) return text;
  try {
    // Links are often pasted without the scheme.
    const link = /^[a-z]+:\/\//i.test(text) ? text : `https://${text}`;
    const list = new URL(link).searchParams.get('list');
    if (list) return list;
  } catch (e) { /* not a link */ }
  throw new Error(`No playlist ID found in "${text}". Give a playlist link or ID.`);
}

/**
 * { positional, out, concurrency } from process.argv.slice(2). Throws on a
 * malformed option. concurrency is the number of tabs: 1 unless asked for, 6 at most.
 */
export function parseArgs(argv) {
  const result = { positional: [], out: null, concurrency: 1 };
  const looksLikePlaylist = text => { try { playlistId(text); return true; } catch (e) { return false; } };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out') {
      const value = argv[++i];
      // A playlist here means the file path was left out and would be lost.
      if (!value || value.startsWith('--') || looksLikePlaylist(value)) throw new Error('--out needs a file path after it.');
      result.out = value;
    } else if (arg === '--concurrency') {
      const value = argv[++i];
      if (!/^\d+$/.test(value || '')) throw new Error('--concurrency needs a number after it.');
      result.concurrency = Math.min(6, Math.max(1, parseInt(value, 10)));
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option ${arg}.`);
    } else result.positional.push(arg);
  }
  return result;
}

/**
 * Distinct playlists from several arguments, in order of first mention:
 * [{ input, list }]. Throws naming every argument that holds no playlist ID.
 */
export function playlistIds(inputs) {
  if (!inputs.length) throw new Error('No playlist given.');
  const found = [], bad = [], seen = new Set();
  for (const input of inputs) {
    let list;
    try { list = playlistId(input); } catch (e) { bad.push(input); continue; }
    if (!seen.has(list)) { seen.add(list); found.push({ input, list }); }
  }
  if (bad.length) {
    throw new Error(`No playlist ID found in: ${bad.map(b => `"${b}"`).join(', ')}. Give playlist links or IDs.`);
  }
  return found;
}
