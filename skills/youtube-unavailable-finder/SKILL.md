---
name: youtube-unavailable-finder
description: Find the unavailable, private and unplayable videos in one or more YouTube playlists and identify which song each one was (performer and song name). Use when the user gives one or several YouTube playlist URLs or IDs and wants to know which entries are dead, removed, private, blocked or otherwise will not play, or what a dead YouTube video used to be.
---

# YouTube Unavailable Finder

Given one or more YouTube playlists, find every entry that cannot be played and why
(Steps 1 to 3), then identify the performer and song name of each one
(Step 4), and report both as tables, one set per playlist.

Suggesting a replacement link for each song is not part of this skill yet.

## Input

One or more playlists from the user, each as a URL or an ID. All three forms
work and can be passed to the script as they are:

- `https://www.youtube.com/playlist?list=<ID>`
- `https://www.youtube.com/watch?v=<video>&list=<ID>`
- the bare playlist ID

If the user gives no playlist, or names playlists without giving their links,
ask for the links. Do not pick one yourself.

## Requirements

- Node 20 or newer.
- Google Chrome installed on the machine. The script starts it itself, in a
  visible window. No browser automation tool is needed.
- Python 3, for the Wayback Machine lookup.

**First use:** if this skill's folder has no `node_modules`, run `npm install`
in it once.

The check runs signed out. Run only one check at a time: runs share a Chrome
profile, and a second one stops with "Could not start Google Chrome".

Do not rely on downloading the playlist page with `curl` or similar. That
returns only the first 100 entries and silently omits unavailable ones.

## Steps 1 to 3: Load the playlists, play-test every entry, classify

One command does all three, for all the playlists at once:

```bash
node scripts/check_playlist.mjs "<playlist>" ["<playlist>" ...] --out <result file>
```

Give the absolute path of the script in this skill's folder. Write the result
to a temporary file outside the user's project, for example
`<temporary folder>/playlist_result.json`.

**Pass every playlist to one command.** Never start one command per playlist:
runs share a Chrome profile and cannot overlap, and one run tests a video that
is in several playlists only once. A playlist given twice is checked once.

Expect about three seconds per distinct video plus half a minute per playlist
that loads, so roughly ten minutes for one playlist of 200 entries. The
size is not known before the run, so allow for a long wait: run it in the
background, or with a timeout of at least thirty minutes. A Chrome window
opens, works through the videos one after another in a single tab, and closes
by itself. Progress (`tested 40/192`) goes to standard error; the result file
holds one JSON document.

**One tab unless the user asks for more.** Opening many videos at the same
moment does not look like a person watching, and YouTube may throttle or block
the computer for it. Only when the user explicitly asks for a faster or
parallel run, add `--concurrency <n>` (2 to 6) to test `n` videos at a time in
`n` tabs, and tell them it raises that risk. Never add it on your own to save
time.

The document has the same shape for one playlist and for many:

- `seconds`, `uniqueVideos` (how many distinct videos were tested)
- `playlists`: one item per playlist, in the order given. An item is either a
  playlist result (below) or `{ input, list, error }` for a playlist that
  could not be checked, sometimes with extra detail fields.

Exit code 0 means every playlist has a result. 2 means one or more playlists
have an `error`; any others were checked, so read the file and report both. 1
means the run itself failed and the document is `{ "error": ... }`.

A playlist result holds:

- `input` (the link or ID as given), `playlist` (its title) and `list` (its
  ID)
- `total`, `playable`, `failedCount`, `notTestedCount`. The three counts
  always add up to `total`.
- `youtubeHiddenNote`: YouTube's own "N unavailable videos are hidden" line.
  When the page showed none, the field holds the script's own sentence
  "YouTube showed no count of hidden videos"; do not quote that as YouTube's.
- `shownUnavailable`: whether YouTube offered "Show unavailable videos".
  `false` is normal: it means the playlist has no hidden entries.
- `failed`: one item per entry that does not play, with `pos`, `id`,
  `category`, `viewerDependent`, `errText`, `status`, `reason`, `rowTitle`,
  `rowChannel`, `watchTitle`, the entries just before and after it
  (`previous`, `next`), `retried` and `navError`
- `notTested`: entries the script could not get an answer for (see below)
- `playableEntries`: every entry that plays, as "position. title [channel]
  video ID", for the duplicate check

### Categories

Each failed entry has a `category`:

| `category` | Meaning | Title still shown? | Depends on the viewer? |
|---|---|---|---|
| `private` | "Private video" | No | No |
| `deleted` | Removed: by the uploader, for a Terms of Service violation, with a terminated account, or "Video unavailable" with no title left | No | No |
| `blocked_claim` | Blocked for a copyright claim ("blocked due to the claimed content by ...") | Yes | No |
| `unavailable_no_reason` | "This video is not available", title still shown, no reason given. Often an auto-generated "Topic" upload limited by region. | Yes | Unknown |
| `blocked_country` | "The uploader has not made this video available in your country" | Yes | **Yes** |
| `age_restricted` | "Sign in to confirm your age" | Yes | **Yes** |
| `members_only` | "Join this channel to get access to members-only content" | Yes | **Yes** |
| `other` | Fits none of the above. Report it as "Unplayable (other)" with the raw text; do not guess. | | |

`viewerDependent: true` means the video may well play for the playlist owner:
the check ran signed out, from this machine's location. A content-warning
screen that asks the viewer to click through also lands in `other`; say so if
the raw text shows it.

When `errText` is empty, quote `reason` as the result. A `watchTitle` of `""`
means YouTube shows no title for that video.

### Entries that were not tested

`notTested` lists entries the script got no answer for, after a second
attempt. Their `category` is `bot_check` (YouTube showed "Sign in to confirm
you're not a bot"), `playback_error` ("An error occurred. Please try again
later" or "Something went wrong": the player failed, which says nothing about
the video) or `no_start` (nothing played and no error appeared; `navError`
holds the cause when the page itself did not load). They are **not** failures. Report them
separately as "could not be tested" and suggest running the check again; do
not identify songs for them.

### Errors

**Run errors.** The document is `{ "error": ... }` and nothing was checked.
Stop and deal with it. If it also holds `playlistErrors`, those playlists
could not be loaded either; tell the user about them at the same time.

- "No playlist ID found in: ...": the named arguments have no `list=`
  parameter. Nothing was run. Ask the user for the playlist links.
- "--out needs a file path", "--concurrency needs a number" or "Unknown
  option": the command was mistyped. Nothing was run. Correct it and retry.
- "Could not start Google Chrome": Chrome is not installed, or a window from
  an earlier run is still open. Close that window and retry.
- "None of the N videos played": play-testing is not working on this machine
  right now, or YouTube is showing its bot check. Wait a few minutes and run
  it again; a brand-new Chrome profile sometimes needs a second run.

**Playlist errors.** One item of `playlists` holds an `error`. Report that
playlist as not checked, with the reason, and report the other playlists
normally. Never report on a partial list.

- "The playlist does not exist": the playlist is private or deleted, or the
  link is mistyped. Ask the user to check the link and to set the playlist to
  Public or Unlisted; then run the command again for that playlist only.
- "Playlist did not load completely": the rows found do not match the "N
  videos" figure in the header, or positions do not run 1..N. The item also
  holds `headerCount`, `rowsLoaded` and `positions`. Run the command again for
  that playlist; if it still fails, the page layout has probably changed.
- "YouTube reports hidden videos but ... was not found": the page layout has
  probably changed.
- "Too many videos could not be tested": more than one entry in five of that
  playlist got no answer. Wait a few minutes and run it again for that
  playlist. Never report these entries as dead.

### What the script does

Read this when the script fails or YouTube's page has changed. The code is in
`scripts/lib/`: `playlist.mjs` (loading), `browser.mjs` (Chrome and
play-testing), `classify.mjs` (categories), `result.mjs` (the result).

**Loading.** It opens `https://www.youtube.com/playlist?list=<ID>&hl=en`
(`hl=en` keeps labels and error text in English), opens the playlist's own
"More actions" menu and clicks **Show unavailable videos**, scrolls to the
bottom until the number of rows stops growing (only about 100 load at first),
and collects the rows.

- Every row has its own "More actions" button. Only the one outside the rows
  (not inside a `yt-lockup-view-model`) belongs to the playlist.
- The menu item is missing when the playlist has no hidden entries. That is
  normal; the script continues.
- Clicking the item can reload the page, which ends the running page script
  with "Execution context was destroyed". The script expects this.
- Playlist entries are `yt-lockup-view-model` elements whose thumbnail link
  contains an `index=` parameter. The page also lists recommended playlists
  with the same element; those links have no `index=` and are skipped.
- A row with no title, channel or thumbnail is a strong sign of a deleted or
  private video. Blocked videos look like normal rows.

**Play-testing.** For each video it opens
`https://www.youtube.com/watch?v=<id>&hl=en` in the same tab (or in one of
`n` tabs with `--concurrency <n>`), mutes and starts the video, and polls for up to 8 seconds:

- **Playable** when the `<video>` element's `currentTime` passes 0.5 seconds,
  or a pre-roll ad is showing (`.ad-showing` exists). An ad means the video is
  available.
- **Not playable** when an error panel is visible
  (`yt-playability-error-supported-renderers` or `.ytp-error`). YouTube fills
  in the detail line late, so the script keeps reading for another second and
  keeps the longest text. The panel is sometimes empty; `status` and `reason`,
  read from `ytInitialPlayerResponse.playabilityStatus`, still carry the cause.
- **No answer** when nothing starts and no error appears, or YouTube shows its
  bot check. These entries are tested a second time at the end, one at a time.

Before testing, the script warms up by playing the first few entries until
one plays. Every entry is play-tested; rows that look healthy are not
skipped.

Chrome must be visible. Headless Chrome is served the bot check and gives
wrong results.

### The playlist can change between runs

The owner may edit the playlist at any time, for example by replacing a dead
entry after an earlier report. Results from an earlier run do not carry over:
always work from the result the script has just written, and if the video ID
at a position differs from an earlier run, say so instead of treating it as an
error.

## Step 4: Identify the song behind each failed entry

For every entry that did not play, find the original video title and uploader,
then derive the performer and song name. Try the sources in this order and stop
at the first one that gives a title.

### 4a. YouTube itself

Blocked and unplayable videos usually still have a title and channel: the row
title from the playlist (`rowTitle`, `rowChannel`) or the watch page title
(`watchTitle`). When both are present and agree, that is a solid
identification on its own. Still run 4b for these entries, since it is cheap
and adds a second source, but an empty Wayback result does not weaken the
identification.

### 4b. Wayback Machine

Run the bundled script once, with the failed video IDs of all playlists
together and each ID only once. A video that failed in several playlists is
looked up once and the answer is used in each of them.

```bash
python3 scripts/wayback_titles.py <id> [<id> ...]
```

As with the check, give the script's absolute path in this skill's folder.

It prints one JSON line per video with the snapshots where a title was found
(`hits`: snapshot date, title, uploader, archive link), the number of usable
snapshots (`snapshots`) and whether that list was cut off (`truncated`). What
it does, and what to do by hand if it fails:

1. List the snapshots of the exact watch address that were captured with
   status 200:
   `https://web.archive.org/cdx/search/cdx?url=youtube.com/watch?v=<ID>&output=json&filter=statuscode:200&limit=3000&fl=timestamp,statuscode,length`.
   Use the exact address. A wildcard pattern (`<ID>*`) made the archive answer
   "Temporarily Offline". Keep the status filter: a popular video has hundreds
   of captures, and without the filter redirects use up the limit.
2. Open them largest first. The largest ones are the live pages; small ones
   are redirects, consent pages or pages captured after the video died.
3. Fetch each as
   `https://web.archive.org/web/<timestamp>id_/https://www.youtube.com/watch?v=<ID>`
   and read the title from `<meta name="title">`, `og:title` or `<title>`, and
   the uploader from `<link itemprop="name">` or `"author"`.
4. **Decompress the page if it is gzip.** With `id_` the archive returns the
   page as it was captured, and many captures are gzip-compressed (the body
   starts with the bytes `1f 8b`). Read as plain text, such a page appears to
   have no title at all. `curl --compressed` or Python's `gzip.decompress`
   handles it.
5. Try up to five snapshots before giving up. Two snapshots agreeing on the
   title is enough.

### 4c. Web search on the video ID

Only for entries the Wayback Machine could not identify. Search the ID in
quotes (for example `"dQw4w9WgXcQ"`) and look for pages that name the video.
Mark a result from this source as lower confidence: it is someone else's page,
not YouTube's.

### 4d. Unidentified

If no source gives a title, report the entry as unidentified and show the
titles of the entries just before and after it in the playlist as a memory aid
for the user. Do not guess a song.

### Derive performer and song name

Video titles are messy. From the archived title:

- Drop noise such as "(Official Video)", "[HD]", "(Lyrics)", "Stereo",
  "Widescreen 16:9", subtitle notes and years.
- Split on the separator, usually " - ". The performer is normally first
  ("Paul McCartney - No More Lonely Nights"), but fan uploads sometimes reverse
  it ("Up where we belong - Joe Cocker & Jennifer Warnes"). Decide which side
  is the performer from knowledge of the song, with the uploader's channel name
  as a hint.
- Write the performer and song name in their normal spelling and
  capitalisation.

If the split is uncertain, say so in the result rather than picking silently.

### Check for duplicates

Compare each identified song with the entries that play in the same playlist
(that playlist's `playableEntries`). Do not compare across playlists. If the same
song is already in that playlist and plays, note it: the dead entry may not need
a replacement.

## Output

For one playlist, report in the order below. For several playlists, follow
"Several playlists" at the end of this section: an overview first, then this
report only for the playlists that have failed or untested entries.

1. A summary line naming the playlist: total entries, how many play, how many
   do not, and how many could not be tested if that is not zero. For example:
   "Playlist "Road trip": 41 entries, 39 play, 2 do not. YouTube showed no
   count of hidden videos, so there was nothing to compare the 2 against." Compare the failure count with any
   number the user or YouTube quoted (for example "3 unavailable videos are
   hidden", in `youtubeHiddenNote`) and say whether they match. YouTube often
   shows no such number; then say there was nothing to compare against.

   If nothing failed and nothing was left untested, the report ends here: say
   that every entry plays. Step 4 is skipped and there are no tables.

2. The failures, in two tables. Leave out a table that would be empty.

   **Dead for everyone** (`private`, `deleted`, `blocked_claim`,
   `unavailable_no_reason`, `other`):

   | Position | Video ID | Category | Result | Title still visible? |
   |---|---|---|---|---|
   | 5 | `pd3G5f4gg2k` | Blocked (copyright claim) | "Video unavailable — blocked due to the claimed content by Aviator Management GmbH" | Yes: "Up where we belong - Joe Cocker & Jennifer Warnes (1982)" |
   | 65 | `4GgACQpBYDo` | Deleted | "Removed for violating YouTube's Terms of Service" | No |

   For `unavailable_no_reason`, add that YouTube gave no reason and that it
   may be a regional limit.

   **May play for you** (`age_restricted`, `blocked_country`,
   `members_only`), same columns.
   Say above the table that the check ran signed out, so these may play for
   the playlist owner.

   | Position | Video ID | Category | Result | Title still visible? |
   |---|---|---|---|---|
   | 78 | `du8rTP_LWRU` | Age-restricted | "Sign in to confirm your age" | Yes: "Sheena Easton - For Your Eyes Only (HD official music video)" |

3. The identification table, one row per failed entry from both tables:

   | Position | Video ID | Performer | Song | Archived title | Uploader |
   |---|---|---|---|---|---|
   | 5 | `pd3G5f4gg2k` | Joe Cocker & Jennifer Warnes | Up Where We Belong | "Up where we belong - Joe Cocker & Jennifer Warnes (1982)" | PS César |
   | 65 | `4GgACQpBYDo` | Paul McCartney | No More Lonely Nights | "Paul McCartney - No More Lonely Nights (Subtitulada Inglés/Español)" | David Pacheco Miranda |
   | 87 | `j3fSknbR7Y4` | Band Aid | Do They Know It's Christmas? | "Band Aid - Do they know it's christmas 1984 \| HD - Widescreen 16:9" | Christmas Music Videos |

   For an unidentified entry, write "Unidentified" in the Performer and Song
   columns.

4. Below the table, state where each identification came from (YouTube,
   Wayback Machine, web search) and how solid it is, for example whether
   several snapshots agree. Then list any duplicates found.

5. If `notTested` is not empty, list those entries last (position, video ID,
   row title) as "could not be tested", and suggest running the check again.

### Several playlists

1. An overview table first, one row per playlist in the order given:

   | Playlist | Entries | Play | Do not play | Not tested | Note |
   |---|---|---|---|---|---|
   | Road trip | 192 | 185 | 7 | 0 | |
   | Workout | 41 | 41 | 0 | 0 | All play |
   | `PLxxxxxxxx` | | | | | Not checked: the playlist does not exist (private or deleted) |

   Name a playlist by its title; for one that could not be checked, show the
   link or ID as the user gave it (`input`).

2. Then one section per playlist that has failed or untested entries, in the
   same order, under a heading with the playlist's title. Inside the section
   use the single-playlist report unchanged: its summary line, its failure
   tables, its identification table with sources and duplicates, and its
   untested list.

3. A playlist where everything plays, and one that could not be checked,
   appear only in the overview. Below the overview, say in a sentence what
   the user can do about each playlist that was not checked.

If no checked playlist has failed or untested entries, the overview and that
sentence are the whole report.

### Titles in right-to-left languages

Hebrew, Arabic and Persian titles are stored in reading order (first letter
first) and rely on the program that shows them to lay them out from right to
left. Many terminals do not do that, and there the letters of every such
title appear reversed. Marking the text with direction marks (U+200F) or
keeping it apart from Latin text does not help: the terminal ignores both.

When the report contains such a title and is shown in a terminal:

1. Find out which terminal it is, for example from the `TERM_PROGRAM`
   environment variable.
   - No right-to-left layout: Warp, the VS Code integrated terminal, Ghostty,
     WezTerm, Alacritty, Windows Terminal. Only Warp was seen in testing; the
     others are listed from other people's reports.
   - Does its own layout: GNOME Terminal and other VTE terminals, Konsole.
     Apple Terminal and iTerm2 are reported both ways, depending on version
     and settings.
   - If the terminal is unknown or reported both ways, show one title and ask
     the user whether it reads correctly before writing the tables.
2. For a terminal without right-to-left layout, write each right-to-left run
   in visual order: reverse it character by character and swap `(` with `)`
   and `[` with `]`. A run is the right-to-left words together with the
   spaces and punctuation between them, so "performer - song" is reversed as
   one piece and reads correctly from the right. Latin words and numbers
   inside a mixed line keep their own order and their place.
3. Do the reversal with a script, not by hand. For a title that is entirely
   right-to-left:

   ```bash
   python3 -c "import sys; print(sys.argv[1][::-1].translate(str.maketrans('()[]', ')(][')))" "<title>"
   ```

4. For a terminal that does its own layout, write the text unchanged.
   Reversing it there flips it a second time.

Visual order is for the screen only. Text copied from such a report pastes
backwards, so tell the user, and give the title in its normal order whenever
it will be copied, searched for or written to a file. Compare titles for the
duplicate check in their normal order, before any reversal.

A report shown outside a terminal, such as a web page or a document, needs no
reversal.

## Known limits

- The Private category has not been observed in testing yet; its rule is based
  on how YouTube normally labels such videos.
- The Wayback Machine only has videos that were archived while alive. Popular
  music videos usually are; obscure uploads may not be. The web search fallback
  (4c) has not been needed in testing yet, so it is untested.
- Results depend on the viewer. Country blocks and age restrictions differ by
  location and sign-in state, so a signed-out run can differ from what the
  playlist owner sees. Such entries are marked `viewerDependent`.
- Since the check became a single command, it has been run on four complete
  playlists in which every entry played and on two that each had one dead
  entry, and its failure handling was tested on known dead videos one by one.
  It has not yet met a live playlist with many dead entries. The script stops
  with an error if YouTube reports hidden videos that it could not reveal.
- YouTube's bot check appears now and then. Affected entries are retried and,
  if still unanswered, reported as not tested. A run over many playlists makes
  more requests and meets it more often.
- The `playback_error` and `members_only` rules are based on YouTube's usual
  wording and have not been seen in testing.
- Right-to-left titles were seen in one terminal only (Warp, Hebrew). The
  visual-order rule has not been tried on a line that mixes Hebrew with Latin
  words, or on Arabic, whose letters also change shape when joined and may
  look wrong once reversed.
- The selectors and labels reflect YouTube's page structure in December 2026.
  If the command reports a load error, inspect the page before concluding
  anything about the playlist.
