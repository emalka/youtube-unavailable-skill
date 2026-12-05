import test from 'node:test';
import assert from 'node:assert/strict';
import { buildResult, buildRun, uniqueEntries, exitCode } from '../skills/youtube-unavailable-finder/scripts/lib/result.mjs';

const playlist = {
  list: 'PLx', title: 'Demo', hiddenNote: '', shownUnavailable: true,
  rows: [
    { pos: 1, id: 'aaa', title: 'Song A', channel: 'Chan A' },
    { pos: 2, id: 'bbb', title: '', channel: '' },
    { pos: 3, id: 'ccc', title: 'Song C', channel: 'Chan C' },
    { pos: 4, id: 'ddd', title: 'Song D', channel: 'Chan D' },
    { pos: 5, id: 'eee', title: 'Song E', channel: 'Chan E' },
  ],
};
const ok = { ok: true, category: 'playable', viewerDependent: false, conclusive: true, errText: '', status: 'OK', reason: '', watchTitle: 'x' };
const bad = (category, extra = {}) => ({ ok: false, category, viewerDependent: false, conclusive: true, errText: 'E', status: 'UNPLAYABLE', reason: 'R', watchTitle: '', ...extra });
const readings = [ok, bad('deleted', { status: 'ERROR' }), bad('age_restricted', { viewerDependent: true, watchTitle: 'Song C' }), bad('bot_check', { conclusive: false }), ok];

test('counts add up', () => {
  const r = buildResult(playlist, readings);
  assert.deepEqual([r.total, r.playable, r.failedCount, r.notTestedCount], [5, 2, 2, 1]);
  assert.ok(!('seconds' in r));
  assert.equal(r.playlist, 'Demo');
  assert.equal(r.list, 'PLx');
  assert.equal(r.shownUnavailable, true);
});
test('failed entry carries its details and neighbours', () => {
  const f = buildResult(playlist, readings).failed[0];
  assert.deepEqual(f, {
    pos: 2, id: 'bbb', category: 'deleted', viewerDependent: false,
    errText: 'E', status: 'ERROR', reason: 'R', rowTitle: '', rowChannel: '', watchTitle: '',
    previous: '1. Song A [Chan A] aaa', next: '3. Song C [Chan C] ccc',
    retried: false, navError: '',
  });
});
test('viewer-dependent flag is kept', () => assert.equal(buildResult(playlist, readings).failed[1].viewerDependent, true));
test('a bot check is not a failure', () => {
  const r = buildResult(playlist, readings);
  assert.deepEqual(r.notTested, [{ pos: 4, id: 'ddd', category: 'bot_check', rowTitle: 'Song D', retried: false, navError: '' }]);
  assert.ok(!r.failed.some(f => f.pos === 4));
});
test('playable entries are labelled for the duplicate check', () =>
  assert.deepEqual(buildResult(playlist, readings).playableEntries, ['1. Song A [Chan A] aaa', '5. Song E [Chan E] eee']));
test('no hidden note gives the standard sentence', () =>
  assert.equal(buildResult(playlist, readings).youtubeHiddenNote, 'YouTube showed no count of hidden videos'));
test('first and last entries have one neighbour', () => {
  const r = buildResult(playlist, [bad('deleted'), ok, ok, ok, bad('deleted')]);
  assert.equal(r.failed[0].previous, '');
  assert.equal(r.failed[1].next, '');
});
test('too many untested entries is an error, not a result', () => {
  const none = bad('no_start', { conclusive: false });
  const bot = bad('bot_check', { conclusive: false });
  assert.deepEqual(buildResult(playlist, [ok, none, bot, ok, ok]),
    { error: 'Too many videos could not be tested (2 of 5: 1 bot_check, 1 no_start). The result would not be reliable; run the check again.' });
});
test('one in five untested is still a result', () => {
  const bot = bad('bot_check', { conclusive: false });
  assert.equal(buildResult(playlist, [ok, bot, ok, ok, ok]).notTestedCount, 1);
});
test('retry and navigation details are kept', () => {
  const r = buildResult(playlist, [ok, bad('deleted', { retried: true }), ok, bad('no_start', { conclusive: false, retried: true, navError: 'Timeout 30000ms exceeded' }), ok]);
  assert.equal(r.failed[0].retried, true);
  assert.deepEqual(r.notTested[0], { pos: 4, id: 'ddd', category: 'no_start', rowTitle: 'Song D', retried: true, navError: 'Timeout 30000ms exceeded' });
});
test('hidden note from the playlist is passed through', () =>
  assert.equal(buildResult({ ...playlist, hiddenNote: '3 unavailable videos are hidden' }, readings).youtubeHiddenNote, '3 unavailable videos are hidden'));

// Several playlists in one run.
const listA = { input: 'A', list: 'PLa', title: 'A', hiddenNote: '', shownUnavailable: false,
  rows: [{ pos: 1, id: 'aaa', title: 'Song A', channel: 'c' }, { pos: 2, id: 'sh', title: '', channel: '' }] };
const listB = { input: 'B', list: 'PLb', title: 'B', hiddenNote: '', shownUnavailable: true,
  rows: [{ pos: 1, id: 'sh', title: 'Shared song', channel: 'c' }, { pos: 2, id: 'bbb', title: 'Song B', channel: 'c' }] };
const broken = { input: 'C', list: 'PLc', error: 'The playlist does not exist. It is private or deleted; ask the user to set it to Public or Unlisted.' };
const byId = new Map([['aaa', ok], ['sh', bad('blocked_claim')], ['bbb', ok]]);

test('a shared video is listed once, with a title if any row has one', () =>
  assert.deepEqual(uniqueEntries([listA, broken, listB]),
    [{ id: 'aaa', hasTitle: true }, { id: 'sh', hasTitle: true }, { id: 'bbb', hasTitle: true }]));
test('a video with no title anywhere has none', () =>
  assert.deepEqual(uniqueEntries([listA]), [{ id: 'aaa', hasTitle: true }, { id: 'sh', hasTitle: false }]));
test('one result per playlist, in request order', () => {
  const run = buildRun([listA, broken, listB], byId, 30);
  assert.deepEqual([run.seconds, run.uniqueVideos, run.playlists.length], [30, 3, 3]);
  assert.deepEqual(run.playlists.map(p => p.input), ['A', 'C', 'B']);
});
test('a shared dead video fails in both playlists', () => {
  const run = buildRun([listA, listB], byId, 0);
  assert.deepEqual(run.playlists.map(p => [p.playlist, p.total, p.playable, p.failedCount]), [['A', 2, 1, 1], ['B', 2, 1, 1]]);
  assert.equal(run.playlists[0].failed[0].category, 'blocked_claim');
  assert.equal(run.playlists[1].failed[0].category, 'blocked_claim');
});
test('a playlist that did not load keeps its error', () =>
  assert.deepEqual(buildRun([broken, listA], byId, 0).playlists[0], { input: 'C', list: 'PLc', error: broken.error }));
test('an all-dead playlist beside a healthy one is a result', () => {
  const dead = { ...listB, rows: [{ pos: 1, id: 'sh', title: 'Shared song', channel: 'c' }] };
  const p = buildRun([listA, dead], byId, 0).playlists[1];
  assert.deepEqual([p.total, p.playable, p.failedCount], [1, 0, 1]);
});
test('nothing played anywhere is a run error', () =>
  assert.deepEqual(buildRun([listA], new Map([['aaa', bad('other')], ['sh', bad('other')]]), 0),
    { error: 'None of the 2 videos played. Play-testing is probably not working in this browser; run the check again.', playlistErrors: [] }));
test('too many untested entries is an error for each playlist it affects', () => {
  const bot = bad('bot_check', { conclusive: false });
  const healthy = { input: 'H', list: 'PLh', title: 'H', hiddenNote: '', shownUnavailable: false, rows: [{ pos: 1, id: 'aaa', title: 'Song A', channel: 'c' }] };
  const run = buildRun([healthy, listB], new Map([['aaa', ok], ['sh', bot], ['bbb', bot]]), 0);
  assert.equal(run.playlists[0].playable, 1);
  assert.match(run.playlists[1].error, /Too many videos could not be tested \(2 of 2/);
  assert.deepEqual([run.playlists[1].input, run.playlists[1].list], ['B', 'PLb']);
});
test('no playlist loaded is still a run with errors, not a crash', () => {
  const run = buildRun([broken], new Map(), 0);
  assert.deepEqual([run.uniqueVideos, run.playlists.length], [0, 1]);
});
test('exit codes', () => {
  assert.equal(exitCode({ error: 'x' }), 1);
  assert.equal(exitCode(buildRun([listA, broken], byId, 0)), 2);
  assert.equal(exitCode(buildRun([listA, listB], byId, 0)), 0);
});

// Findings from the review of the several-playlists change.
test('a load error keeps its detail figures', () => {
  const partial = { input: 'P', list: 'PLp', error: 'Playlist did not load completely; do not continue on a partial list.', headerCount: 50, rowsLoaded: 48, positions: '1,2' };
  assert.deepEqual(buildRun([partial, listA], byId, 0).playlists[0], partial);
});
test('category does not depend on the other playlists in the run', () => {
  const noReason = bad('unavailable_no_reason', { watchTitle: '' });
  const run = buildRun([listA, listB], new Map([['aaa', ok], ['sh', noReason], ['bbb', ok]]), 0);
  assert.equal(run.playlists[0].failed[0].category, 'deleted');                 // no title in A
  assert.equal(run.playlists[1].failed[0].category, 'unavailable_no_reason');   // title shown in B
});
test('a watch-page title counts as a title', () => {
  const noReason = bad('unavailable_no_reason', { watchTitle: 'Shared song' });
  const run = buildRun([listA], new Map([['aaa', ok], ['sh', noReason]]), 0);
  assert.equal(run.playlists[0].failed[0].category, 'unavailable_no_reason');
});
test('nothing played still reports the playlists that did not load', () =>
  assert.deepEqual(buildRun([listA, broken], new Map([['aaa', bad('other')], ['sh', bad('other')]]), 0), {
    error: 'None of the 2 videos played. Play-testing is probably not working in this browser; run the check again.',
    playlistErrors: [broken],
  }));
test('a missing reading is named, not a crash', () =>
  assert.throws(() => buildRun([listA], new Map([['aaa', ok]]), 0), /No reading for video sh in playlist PLa/));
