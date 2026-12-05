/*
 * Assemble the result of a run from the loaded playlists and the readings.
 *
 * Each distinct video is play-tested once per run; buildRun gives every
 * playlist its own result from those shared readings.
 */
const MAX_UNTESTED_SHARE = 0.2;

const label = r => (r ? `${r.pos}. ${r.title || '(no title)'} [${r.channel || 'no channel'}] ${r.id}` : '');

/**
 * Result for one playlist from one reading per row.
 *
 * Entries that play go to playableEntries, entries whose reading says nothing
 * about the video (bot check, player error, nothing started) go to notTested,
 * and the rest go to failed. Returns { error } instead when too many entries
 * got no answer for the result to be reliable.
 */
export function buildResult(playlist, readings) {
  const { rows } = playlist;
  const untested = readings.filter(r => !r.ok && !r.conclusive);
  if (untested.length > rows.length * MAX_UNTESTED_SHARE) {
    const counts = {};
    for (const r of untested) counts[r.category] = (counts[r.category] || 0) + 1;
    const detail = Object.keys(counts).sort().map(c => `${counts[c]} ${c}`).join(', ');
    return { error: `Too many videos could not be tested (${untested.length} of ${rows.length}: ${detail}). The result would not be reliable; run the check again.` };
  }
  const failed = [], notTested = [], playableEntries = [];
  readings.forEach((reading, i) => {
    const row = rows[i];
    // A reading is shared by every playlist that holds the video, but whether
    // a title is still shown is judged per playlist, so the category here is
    // the one a run of this playlist alone would give.
    const r = reading.category === 'unavailable_no_reason' && !row.title && !reading.watchTitle
      ? { ...reading, category: 'deleted' } : reading;
    if (r.ok) playableEntries.push(label(row));
    else if (!r.conclusive) notTested.push({ pos: row.pos, id: row.id, category: r.category, rowTitle: row.title,
                                              retried: !!r.retried, navError: r.navError || '' });
    else failed.push({
      pos: row.pos, id: row.id, category: r.category, viewerDependent: r.viewerDependent,
      errText: r.errText, status: r.status, reason: r.reason,
      rowTitle: row.title, rowChannel: row.channel, watchTitle: r.watchTitle,
      previous: label(rows[i - 1]), next: label(rows[i + 1]),
      retried: !!r.retried, navError: r.navError || '',
    });
  });
  return {
    playlist: playlist.title, list: playlist.list, total: rows.length,
    playable: playableEntries.length, failedCount: failed.length, notTestedCount: notTested.length,
    youtubeHiddenNote: playlist.hiddenNote || 'YouTube showed no count of hidden videos',
    shownUnavailable: playlist.shownUnavailable,
    failed, notTested, playableEntries,
  };
}

/**
 * Every distinct video across the loaded playlists, in first-seen order:
 * [{ id, hasTitle }]. hasTitle is true when any row for that video shows a
 * title. Playlists that did not load ({ error }) are skipped.
 */
export function uniqueEntries(loaded) {
  const byId = new Map();
  for (const playlist of loaded) {
    for (const row of playlist.rows || []) {
      const entry = byId.get(row.id);
      if (!entry) byId.set(row.id, { id: row.id, hasTitle: !!row.title });
      else if (row.title) entry.hasTitle = true;
    }
  }
  return [...byId.values()];
}

/**
 * Result of the whole run.
 *
 * loaded        playlists in request order: { input, list, title, hiddenNote,
 *               shownUnavailable, rows }, or { input, list, error } for one
 *               that could not be loaded
 * readingsById  Map of video ID to its reading, for every video in `loaded`
 *
 * Returns { seconds, uniqueVideos, playlists }, each playlist being its
 * result with `input` added, or { input, list, error, ...details } for one
 * that could not be checked. Returns a top-level { error, playlistErrors }
 * when no video played anywhere: then the browser, not the playlists, is the
 * problem; playlistErrors still lists the playlists that did not load.
 */
export function buildRun(loaded, readingsById, seconds) {
  if (readingsById.size && ![...readingsById.values()].some(r => r.ok)) {
    return { error: `None of the ${readingsById.size} videos played. Play-testing is probably not working in this browser; run the check again.`,
             playlistErrors: loaded.filter(p => p.error) };
  }
  const playlists = loaded.map(playlist => {
    const { input, list } = playlist;
    if (playlist.error) return playlist;
    const readings = playlist.rows.map(row => {
      const reading = readingsById.get(row.id);
      if (!reading) throw new Error(`No reading for video ${row.id} in playlist ${list}.`);
      return reading;
    });
    const result = buildResult(playlist, readings);
    return result.error ? { input, list, error: result.error } : { input, ...result };
  });
  return { seconds, uniqueVideos: readingsById.size, playlists };
}

/** 0: every playlist has a result. 2: one or more playlists have an error. 1: the run itself failed. */
export function exitCode(run) {
  if (run.error) return 1;
  return run.playlists.some(p => p.error) ? 2 : 0;
}
