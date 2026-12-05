/*
 * Start Chrome and play-test videos.
 *
 * Chrome is the installed Google Chrome, started visibly: headless Chrome is
 * served "Sign in to confirm you're not a bot" by YouTube. The profile is kept
 * between runs so each run is not a brand-new visitor.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { classify } from './classify.mjs';

export const PROFILE_DIR = join(homedir(), '.cache', 'youtube-unavailable', 'chrome-profile');

const PER_VIDEO_MS = 8000;      // how long to wait for a video to start
const POLL_MS = 500;
const EXTRA_ERROR_POLLS = 2;    // YouTube fills in the error detail late
const RETRY_PAUSE_MS = 5000;

export async function launch() {
  mkdirSync(PROFILE_DIR, { recursive: true });
  try {
    return await chromium.launchPersistentContext(PROFILE_DIR, {
      channel: 'chrome',
      headless: false,
      viewport: null,
      args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-media-suspend'],
    });
  } catch (e) {
    const cause = String(e && e.message || e).split('\n')[0];
    const inUse = /ProcessSingleton|SingletonLock|profile.*in use|already running|existing browser session/i.test(String(e && e.message));
    throw new Error(`Could not start Google Chrome: ${cause}` +
      (inUse ? ' Close the Chrome window left by an earlier run and try again.' : ''));
  }
}

// Runs in the page: one look at the player.
const readPlayer = () => {
  const v = document.querySelector('video');
  if (v && v.paused) { v.muted = true; v.play().catch(() => {}); }
  const err = document.querySelector('yt-playability-error-supported-renderers, .ytp-error');
  const errText = err && err.offsetParent !== null ? err.innerText.replace(/\s+/g, ' ').trim() : '';
  const pr = window.ytInitialPlayerResponse && window.ytInitialPlayerResponse.playabilityStatus;
  return { t: v ? v.currentTime : -1, ad: !!document.querySelector('.ad-showing'), errText,
           status: pr ? pr.status : '', reason: pr ? (pr.reason || '') : '',
           title: document.title.replace(/ - YouTube$/, '') };
};

/**
 * Open one video and see whether it plays.
 * hasTitle: the playlist row still showed a title for it.
 */
export async function playTest(page, id, hasTitle = true) {
  let r = null, errText = '', pollsAfterError = 0, navError = '';
  try {
    await page.goto(`https://www.youtube.com/watch?v=${id}&hl=en`, { waitUntil: 'domcontentloaded' });
    const started = Date.now();
    while (Date.now() - started < PER_VIDEO_MS) {
      await page.waitForTimeout(POLL_MS);
      r = await page.evaluate(readPlayer).catch(() => r);
      if (!r) continue;
      if (r.errText) {
        if (r.errText.length > errText.length) errText = r.errText;
        if (++pollsAfterError > EXTRA_ERROR_POLLS) break;
      } else if (r.t > 0.5 || r.ad) break;
    }
  } catch (e) {
    navError = String(e && e.message || e).split('\n')[0].slice(0, 200);
  }
  r = r || { t: -1, ad: false, errText: '', status: '', reason: '', title: '' };
  const watchTitle = r.title && r.title !== 'YouTube' ? r.title : '';
  const reading = {
    id, ok: !errText && !navError && (r.t > 0.5 || r.ad),
    status: r.status, reason: r.reason, errText, watchTitle,
  };
  if (navError) reading.navError = navError;
  return { ...reading, ...classify({ ...reading, hasTitle: hasTitle || !!watchTitle }) };
}

/**
 * Run jobs across `concurrency` tabs. Results keep the order of `jobs`.
 * `page`, if given, is used as the first tab and left open, so a run with one
 * tab never opens another.
 */
export async function runPool(context, jobs, worker, { concurrency = 1, page: firstPage, onProgress } = {}) {
  const results = new Array(jobs.length);
  let next = 0, done = 0;
  const tabs = Math.max(1, Math.min(concurrency, jobs.length));
  await Promise.all(Array.from({ length: tabs }, async (_, t) => {
    const own = !(t === 0 && firstPage);
    const page = own ? await context.newPage() : firstPage;
    try {
      while (next < jobs.length) {
        const i = next++;
        results[i] = await worker(page, jobs[i]);
        if (onProgress) onProgress(++done, jobs.length);
      }
    } finally {
      if (own) await page.close().catch(() => {});
    }
  }));
  return results;
}

/**
 * Play-test every entry ({ id, hasTitle }). Entries whose reading says nothing
 * about the video (bot check, nothing started) are tested once more at the
 * end, one at a time.
 */
export async function testAll(context, entries, { concurrency = 1, page, onProgress } = {}) {
  const test = (page, e) => playTest(page, e.id, e.hasTitle);
  const readings = await runPool(context, entries, test, { concurrency, page, onProgress });
  const again = readings.map((r, i) => (r.conclusive ? -1 : i)).filter(i => i >= 0);
  if (again.length) {
    await new Promise(resolve => setTimeout(resolve, RETRY_PAUSE_MS));
    const second = await runPool(context, again.map(i => entries[i]), test, { concurrency: 1, page });
    again.forEach((i, k) => { readings[i] = { ...second[k], retried: true }; });
  }
  return readings;
}
