#!/usr/bin/env node
/*
 * Check YouTube playlists: load each in full and play-test every entry.
 *
 * Usage: node check_playlist.mjs <playlist> [<playlist> ...] [--out <file>] [--concurrency <n>]
 *        A playlist is a playlist link, a watch link with list=, or a bare ID.
 *
 * Opens a visible Google Chrome window, loads the playlists one after another,
 * tests each distinct video once, and
 * prints one JSON document (to --out if given, otherwise to standard output):
 *
 *   { seconds, uniqueVideos, playlists: [ <result> | { input, list, error } ] }
 *
 * Progress goes to standard error. Exit code 0: every playlist has a result.
 * 2: one or more playlists have an error; any others were checked.
 * 1: the run itself failed; the document is { "error": ... }.
 *
 * Everything happens in one tab, one video after another, so the visit looks
 * like ordinary viewing. --concurrency <n> (2 to 6) tests n videos at a time in
 * n tabs: faster, but more likely to make YouTube throttle or block the
 * computer. Use it only when the user asks for it.
 *
 * Run only one of these at a time: runs share a Chrome profile.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs, playlistIds } from './lib/args.mjs';
import { launch, playTest, testAll } from './lib/browser.mjs';
import { loadPlaylist } from './lib/playlist.mjs';
import { buildRun, exitCode, uniqueEntries } from './lib/result.mjs';

const USAGE = 'Usage: node check_playlist.mjs <playlist link or ID> [<playlist> ...] [--out <file>] [--concurrency <n>]';
const WARM_UP_TRIES = 5;

const log = msg => process.stderr.write(msg + '\n');

async function check(wanted, concurrency) {
  const started = Date.now();
  const context = await launch();
  try {
    const page = context.pages()[0] || await context.newPage();
    const loaded = [];
    for (const [i, { input, list }] of wanted.entries()) {
      log(`Loading playlist ${i + 1}/${wanted.length} ${list} ...`);
      let playlist;
      try {
        playlist = await loadPlaylist(page, list);
      } catch (e) {
        playlist = { error: `The playlist page could not be read: ${String(e && e.message || e).split('\n')[0]}` };
      }
      log(playlist.error ? `  could not load: ${playlist.error}` : `  "${playlist.title}": ${playlist.rows.length} entries`);
      loaded.push({ ...playlist, input, list });
    }

    const entries = uniqueEntries(loaded);
    const readingsById = new Map();
    if (entries.length) {
      log(`Play-testing ${entries.length} distinct videos, ${concurrency === 1 ? 'one at a time in one tab' : `${concurrency} at a time in ${concurrency} tabs`} ...`);
      // Warm-up: a fresh Chrome profile may not start any video at first. Play
      // the first few entries until one plays. Nothing is decided here: the
      // result is rejected later if nothing played or too much went untested.
      for (const entry of entries.slice(0, WARM_UP_TRIES)) {
        if ((await playTest(page, entry.id, entry.hasTitle)).ok) break;
      }
      await page.goto('about:blank').catch(() => {});

      const readings = await testAll(context, entries, {
        concurrency,
        page,
        onProgress: (done, total) => { if (done % 10 === 0 || done === total) log(`tested ${done}/${total}`); },
      });
      entries.forEach((entry, i) => readingsById.set(entry.id, readings[i]));
    }
    return buildRun(loaded, readingsById, Math.round((Date.now() - started) / 1000));
  } finally {
    await context.close().catch(() => {});
  }
}

function summary(run, out) {
  if (run.error) return `Error: ${run.error}`;
  const done = run.playlists.filter(p => !p.error);
  const sum = key => done.reduce((n, p) => n + p[key], 0);
  const errors = run.playlists.length - done.length;
  if (run.playlists.length === 1) {
    const p = run.playlists[0];
    return p.error ? `Error: ${p.error} Result: ${out}` :
      `Done in ${run.seconds}s: ${p.total} entries, ${p.playable} play, ${p.failedCount} do not, ${p.notTestedCount} not tested. Result: ${out}`;
  }
  return `Done in ${run.seconds}s: ${run.playlists.length} playlists, ${run.uniqueVideos} distinct videos tested, ` +
    `${sum('failedCount')} entries do not play, ${sum('notTestedCount')} not tested, ${errors} could not be checked. Result: ${out}`;
}

let args = { positional: [], out: null, concurrency: 1 };
let run;
try {
  args = parseArgs(process.argv.slice(2));
} catch (e) {
  run = { error: `${e.message} ${USAGE}` };
}
if (run) {
  // malformed options: nothing to do
} else if (!args.positional.length) {
  run = { error: USAGE };
} else {
  try {
    run = await check(playlistIds(args.positional), args.concurrency);
  } catch (e) {
    run = { error: String(e && e.message || e) };
  }
}
const json = JSON.stringify(run, null, 2) + '\n';
// exitCode, not process.exit(): output to a pipe must be allowed to drain.
process.exitCode = exitCode(run);
if (args.out) {
  try {
    mkdirSync(dirname(resolve(args.out)), { recursive: true });
    writeFileSync(args.out, json);
    log(summary(run, args.out));
  } catch (e) {
    log(`Error: could not write ${args.out}: ${e.message}`);
    process.stdout.write(json);
    process.exitCode = 1;
  }
} else {
  process.stdout.write(json);
}
