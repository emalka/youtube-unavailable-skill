import test from 'node:test';
import assert from 'node:assert/strict';
import { playlistId, parseArgs } from '../skills/youtube-unavailable-finder/scripts/lib/args.mjs';

const ID = 'PLaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1';
test('playlist link', () => assert.equal(playlistId(`https://www.youtube.com/playlist?list=${ID}`), ID));
test('watch link', () => assert.equal(playlistId(`https://www.youtube.com/watch?v=aaaaaaaaaaa&list=${ID}`), ID));
test('bare id', () => assert.equal(playlistId(ID), ID));
test('watch link without list', () => assert.throws(() => playlistId('https://www.youtube.com/watch?v=aaaaaaaaaaa'), /No playlist ID/));
test('a bare video id is not a playlist', () => assert.throws(() => playlistId('aaaaaaaaaaa'), /No playlist ID/));
test('defaults', () => assert.deepEqual(parseArgs(['X']), { positional: ['X'], out: null, concurrency: 1 }));
test('more tabs only when asked', () => assert.equal(parseArgs(['X', '--concurrency', '4']).concurrency, 4));
test('options', () => assert.deepEqual(parseArgs(['X', '--out', 'r.json', '--concurrency', '9']), { positional: ['X'], out: 'r.json', concurrency: 6 }));
test('link without https://', () => assert.equal(playlistId(`www.youtube.com/playlist?list=${ID}`), ID));
test('watch link without https://', () => assert.equal(playlistId(`youtube.com/watch?v=aaaaaaaaaaa&list=${ID}`), ID));

import { playlistIds } from '../skills/youtube-unavailable-finder/scripts/lib/args.mjs';
const ID2 = 'PLaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2';
test('several playlists keep their order', () =>
  assert.deepEqual(playlistIds([ID, `https://www.youtube.com/playlist?list=${ID2}`]),
    [{ input: ID, list: ID }, { input: `https://www.youtube.com/playlist?list=${ID2}`, list: ID2 }]));
test('the same playlist twice is checked once', () =>
  assert.deepEqual(playlistIds([`https://www.youtube.com/watch?v=x&list=${ID}`, ID2, ID]).map(p => p.list), [ID, ID2]));
test('every bad argument is named', () =>
  assert.throws(() => playlistIds([ID, 'nope', 'https://www.youtube.com/watch?v=aaaaaaaaaaa']),
    /No playlist ID found in: "nope", "https:\/\/www\.youtube\.com\/watch\?v=aaaaaaaaaaa"\. Give playlist links or IDs\./));
test('no playlist at all', () => assert.throws(() => playlistIds([]), /No playlist given/));
test('--concurrency needs a number', () => assert.throws(() => parseArgs(['A', '--concurrency', ID]), /--concurrency needs a number/));
test('--out needs a file', () => assert.throws(() => parseArgs(['A', '--out']), /--out needs a file path/));
test('--out followed by a playlist is a mistake', () => assert.throws(() => parseArgs(['A', '--out', ID]), /--out needs a file path/));
test('--out followed by a playlist link is a mistake', () => assert.throws(() => parseArgs(['A', '--out', `https://www.youtube.com/playlist?list=${ID}`]), /--out needs a file path/));
test('unknown option', () => assert.throws(() => parseArgs(['A', '--fast']), /Unknown option --fast/));
