/*
 * Load a YouTube playlist page in full, including the entries YouTube hides.
 *
 * Returns { list, title, hiddenNote, shownUnavailable, rows } or { error }.
 * rows: { pos, id, title, channel } in playlist order.
 */

// Runs in the page: open the playlist's own menu and click "Show unavailable
// videos". Every row has its own "More actions" button; only the ones outside
// a row belong to the playlist. The item is absent when nothing is hidden.
const showUnavailable = async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const btns = [...document.querySelectorAll('button[aria-label="More actions"]')]
    .filter(b => b.offsetParent && !b.closest('yt-lockup-view-model'));
  for (const b of btns) {
    b.click(); await sleep(800);
    const item = [...document.querySelectorAll('yt-list-item-view-model, tp-yt-paper-item')]
      .find(e => e.offsetParent && /Show unavailable videos/.test(e.textContent));
    if (item) { (item.querySelector('a,button,[role=menuitem]') || item).click(); await sleep(3000); return true; }
    document.body.click(); await sleep(300);
  }
  return false;
};

const hiddenNote = () => {
  const m = document.body.innerText.match(/[^\n]*unavailable videos? (?:is|are) hidden[^\n]*/i);
  return m ? m[0].trim() : '';
};

// Runs in the page: scroll until the rows stop growing, then read them.
const collect = async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let last = -1, stable = 0;
  while (stable < 4) {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await sleep(1500);
    const n = document.querySelectorAll('yt-lockup-view-model').length;
    if (n === last) stable++; else { stable = 0; last = n; }
  }
  const rows = [...document.querySelectorAll('yt-lockup-view-model')].map(e => {
    const a = e.querySelector('a[href*="index="]');   // recommended playlists have no index=
    if (!a) return null;
    const u = new URL(a.href);
    const lines = e.innerText.split('\n').map(s => s.trim()).filter(Boolean);
    return { pos: +u.searchParams.get('index'), id: u.searchParams.get('v'),
             title: lines[1] || '', channel: lines[2] || '' };
  }).filter(Boolean);
  const text = document.body.innerText;
  const count = text.match(/([\d,]+)\s+videos?\b/);
  const hidden = text.match(/[^\n]*unavailable videos? (?:is|are) hidden[^\n]*/i);
  return { rows, headerCount: count ? +count[1].replace(/,/g, '') : null,
           hiddenNote: hidden ? hidden[0].trim() : '',
           title: document.title.replace(/ - YouTube$/, '') };
};

export async function loadPlaylist(page, listId) {
  await page.goto(`https://www.youtube.com/playlist?list=${listId}&hl=en`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  if (await page.evaluate(() => /The playlist does not exist/.test(document.body.innerText))) {
    return { error: 'The playlist does not exist. It is private or deleted; ask the user to set it to Public or Unlisted.' };
  }

  // YouTube's "N unavailable videos are hidden" line goes away once they are
  // shown, so read it first.
  const noteBefore = await page.evaluate(hiddenNote).catch(() => '');

  // The click can reload the page, which kills the running page script; that
  // is expected. false means the menu item was not offered, not a failure.
  let shownUnavailable;
  try {
    shownUnavailable = await page.evaluate(showUnavailable);
  } catch (e) {
    shownUnavailable = true;
  }
  await page.waitForTimeout(4000);
  // Without that option YouTube leaves hidden entries out of the list, so a
  // page that still reports hidden videos must not be read as complete.
  if (!shownUnavailable) {
    const note = await page.evaluate(hiddenNote);
    if (note) {
      return { error: 'YouTube reports hidden videos but "Show unavailable videos" was not found in the playlist menu. Inspect the page; do not continue.', note };
    }
  }

  const complete = d => d.headerCount === d.rows.length && d.rows.every((r, i) => r.pos === i + 1);
  let data = await page.evaluate(collect);
  if (!complete(data)) data = await page.evaluate(collect);   // one more scroll pass before giving up
  if (!complete(data)) {
    return { error: 'Playlist did not load completely; do not continue on a partial list.',
             headerCount: data.headerCount, rowsLoaded: data.rows.length,
             positions: data.rows.map(r => r.pos).join(',') };
  }
  return { list: listId, title: data.title, hiddenNote: noteBefore || data.hiddenNote, shownUnavailable, rows: data.rows };
}
