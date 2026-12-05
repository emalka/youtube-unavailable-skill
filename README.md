# YouTube Unavailable Finder

An agent skill that checks one or more YouTube playlists for videos that no
longer play and works out which song each one was.

It is written in the open skill format: a folder with a `SKILL.md` file of
instructions and the scripts those instructions call. Any AI agent that can
read such a folder and run shell commands can use it. Nothing in the
instructions or the scripts is tied to one agent.

Given a playlist, or several at once, the agent:

1. Reads the whole playlist, including the entries YouTube hides.
2. Plays every video for a few seconds to find the ones that fail, and sorts
   them: private, deleted, blocked for a copyright claim, blocked in your
   country, age-restricted, members-only, or unavailable with no reason given.
3. Identifies the performer and song name of each failed entry, mainly from
   archived copies of the video's page in the Wayback Machine.

Suggesting a replacement link for each song is planned but not included yet.

## Requirements

- An AI agent that supports skills and can run shell commands. For the
  fallback identification step it also needs a web search tool.
- Node 20 or newer.
- Google Chrome. The check starts it itself, in a visible window, and tests
  one video after another in a single tab. No browser automation plugin is
  needed.
- Python 3, for the bundled Wayback Machine lookup script. It uses only the
  standard library.
- Playlists that are **Public** or **Unlisted**. A private playlist cannot be
  read; YouTube reports it as "The playlist does not exist".

## Installation

Agents keep their skills in a `skills` folder under their own home folder.
This README writes that location as `<agent_home>/skills/`, so the installed
skill is at:

```
<agent_home>/skills/youtube-unavailable-finder/
```

`<agent_home>` depends on the agent you use. With Claude Code, taken here as
the example, it is `.claude`, which gives
`.claude/skills/youtube-unavailable-finder/` inside a project or
`~/.claude/skills/youtube-unavailable-finder/` for every project. In this repository
the skill is stored at `skills/youtube-unavailable-finder/`.

The skill has one dependency (`playwright-core`, which drives the Chrome you
already have; it downloads no browser). The install script below installs it.
After the other two ways of installing, the agent installs it itself the first
time it uses the skill, by running `npm install` in the skill folder.

There are three ways to install. Use the one that fits your agent.

**1. The `skills` installer, for many agents.** It asks which of your agents
should get the skill and copies it to the right folder:

```bash
npx skills add emalka/youtube-unavailable-finder
```

**2. The install script, for any agent.** Clone the repository and run the
script with your agent's skills folder. It copies the skill there and installs
the dependency:

```bash
git clone https://github.com/emalka/youtube-unavailable-finder.git
cd youtube-unavailable-finder
./install.sh <agent_home>/skills
```

For example, for Claude Code: `./install.sh ~/.claude/skills`. That folder is
also what the script uses when you give no argument.

**3. As a plugin, for Claude Code.** The repository is also a Claude Code
plugin marketplace. Inside Claude Code:

```
/plugin marketplace add emalka/youtube-unavailable-finder
/plugin install youtube-unavailable-finder@youtube-unavailable-finder
```

To install by hand, copy the `skills/youtube-unavailable-finder` folder to
`<agent_home>/skills/` and run `npm install` inside it.

## Usage

Give the agent a playlist link and ask what is broken in it. For example:

```
Check this playlist for unavailable videos and tell me which songs they were:
https://www.youtube.com/playlist?list=<PLAYLIST_ID>
```

To check several playlists in one go, give all the links in the same request:

```
Check these playlists for unavailable videos:
https://www.youtube.com/playlist?list=<PLAYLIST_ID_1>
https://www.youtube.com/playlist?list=<PLAYLIST_ID_2>
```

If your agent lets you call a skill by name, call `youtube-unavailable-finder` with
the links. Three link forms work: a `playlist?list=...` link, a
`watch?v=...&list=...` link copied while playing the playlist, or the bare
playlist ID.

Expect about three seconds per video plus half a minute to load, so about ten
minutes for a playlist of 200 entries. Several playlists are checked in one
run, and a video that is in more than one of them is tested once. A Chrome
window opens while it works and closes by itself.

The check uses one browser tab and plays one video at a time, so the visit
looks like ordinary viewing. Opening many videos at once can make YouTube
throttle or block the computer. If you accept that risk and want a faster run,
ask the agent for a parallel run and say how many tabs (2 to 6); it then adds
`--concurrency <n>` to the command.

If you edit the playlist after a run, for example to replace a dead video, run
the skill again: earlier results do not carry over.

## What you get

A summary line with how many entries play and how many do not, followed by the
failures in two groups and the song behind each one. When you give several
playlists, the report starts with an overview table, one row per playlist,
and then gives these tables for each playlist that has problems.

Entries that are dead for everyone:

| Position | Video ID | Category | Result | Title still visible? |
|---|---|---|---|---|
| 5 | `pd3G5f4gg2k` | Blocked (copyright claim) | "Video unavailable — blocked due to the claimed content by Aviator Management GmbH" | Yes: "Up where we belong - Joe Cocker & Jennifer Warnes (1982)" |
| 65 | `4GgACQpBYDo` | Deleted | "Removed for violating YouTube's Terms of Service" | No |

Entries that may still play for you. The check runs signed out, so
age-restricted and country-blocked videos are listed apart:

| Position | Video ID | Category | Result | Title still visible? |
|---|---|---|---|---|
| 78 | `du8rTP_LWRU` | Age-restricted | "Sign in to confirm your age" | Yes: "Sheena Easton - For Your Eyes Only (HD official music video)" |

The song behind each failed entry:

| Position | Video ID | Performer | Song | Archived title | Uploader |
|---|---|---|---|---|---|
| 5 | `pd3G5f4gg2k` | Joe Cocker & Jennifer Warnes | Up Where We Belong | "Up where we belong - Joe Cocker & Jennifer Warnes (1982)" | PS César |
| 65 | `4GgACQpBYDo` | Paul McCartney | No More Lonely Nights | "Paul McCartney - No More Lonely Nights (Subtitulada Inglés/Español)" | David Pacheco Miranda |
| 87 | `j3fSknbR7Y4` | Band Aid | Do They Know It's Christmas? | "Band Aid - Do they know it's christmas 1984 \| HD - Widescreen 16:9" | Christmas Music Videos |

It also says where each identification came from and how solid it is, and
points out failed entries whose song is already in the playlist as a working
video.

## Using the scripts on their own

To check playlists without an agent, run the check command with one or more
links. It writes one JSON document that holds, for each playlist, every
failed entry, its category and the entries that play. Replace `<agent_home>`
with your agent's folder, for example `.claude`:

```bash
node <agent_home>/skills/youtube-unavailable-finder/scripts/check_playlist.mjs \
  "https://www.youtube.com/playlist?list=<PLAYLIST_ID_1>" \
  "https://www.youtube.com/playlist?list=<PLAYLIST_ID_2>" --out result.json
```

To find out what a single dead YouTube video used to be, run the lookup script
with one or more video IDs:

```bash
python3 <agent_home>/skills/youtube-unavailable-finder/scripts/wayback_titles.py <VIDEO_ID>
```

It prints one JSON line per video with the archived title, the uploader and a
link to the archived page.

## How it was tested

Testing was done in December 2026 on macOS with Node 25 and Google Chrome,
signed out of YouTube.

**Unit tests.** 63 tests cover the parts that need no browser: sorting an
error into a category, reading playlist links and command options, and
building the per-playlist results. Run them with
`node --test tests/*.test.mjs`.

**Live playlists.** The check command was run on four public playlists of
41, 82, 127 and 190 entries. Each loaded completely, with the number of rows
matching the count YouTube shows. Those runs used four tabs, which was the
default then; the 190-entry playlist took 173 seconds. With the present
default of one tab, a 49-entry playlist took 150 seconds and gave the same
result as a four-tab run of the same playlist.

**Live playlists with dead entries.** Two more public playlists, of 49 and
129 entries, each still had one entry that did not play. The check clicked
"Show unavailable videos" on both, tested every entry, and reported exactly
those two: one blocked by country and one deleted. Nothing was left untested.

**Known dead videos.** Earlier checks of the same playlists had found nine
entries that did not play. Six of those videos were then used as fixed test
cases, covering five categories: deleted, blocked for a copyright claim,
blocked by country, age-restricted, and unavailable with no reason given.
Fed through the play-test and result code together with videos that do play,
each got the expected category on every run.

**Identification.** All nine dead entries were identified, performer and
song. Eight still showed a title on YouTube, each confirmed by the Wayback
Machine; the ninth, a deleted video with no title left, was identified from
the Wayback Machine alone.

**Several playlists in one run.** Runs with two real playlists, one of them
given twice in different link forms, plus a playlist ID that does not exist:
the repeated playlist was checked once, the nonexistent one was reported as
not checked while the others completed, and a mistyped argument stopped the
run before Chrome opened. A dead video placed in two test lists got the same
category in both.

**Following the instructions cold.** Twice, a fresh agent was given only the
installed skill folder and a request, working from an unrelated folder. Both
times it produced a complete, correct report without further guidance. The
agent in these runs was Claude Code; it is the only agent the skill has been
run with so far, not the only one it is meant for.

**Independent review.** The code was reviewed twice by a separate agent that
had not written it. Its findings were fixed, each with a test.

What has not been tested:

- Any agent other than the one used for testing (Claude Code), and operating
  systems other than macOS.
- A playlist with several dead entries, checked from start to finish with
  the current version. The live playlists that still had dead entries had one
  each, and their songs were not identified as part of that test.
- Private videos, members-only videos and player errors. Their rules follow
  YouTube's usual wording.
- The web-search fallback for videos the Wayback Machine never archived.

## Automated access to YouTube

The skill opens YouTube in a real Chrome window and plays each video for a
few seconds, without anyone clicking. It is signed out, uses one tab and
tests one video at a time, and it reads only public pages. This is still
automated access, and YouTube may slow down or temporarily block a computer
that does a lot of it. Whether that fits YouTube's terms of service and your
own situation is for you to judge. Use it on your own playlists, at a modest
pace.

## Limits

- Videos that were never archived while they were alive cannot be identified
  from the Wayback Machine. The skill then falls back to a web search on the
  video ID, and reports the entry as unidentified if that fails too.
- Results depend on who is watching. Country blocks and age restrictions differ
  by location and sign-in state, so a signed-out run can differ from what the
  playlist owner sees.
- YouTube sometimes asks the browser to prove it is not a bot. Entries hit by
  that are retried and, if still unanswered, reported as "could not be
  tested", never as dead. Run the check again for those. If more than one
  entry in five of a playlist gets no answer, that playlist is reported as
  not checked instead of getting a partial result.
- Titles in Hebrew, Arabic or Persian appear with their letters reversed in
  terminals that do not lay out right-to-left text, such as Warp or the
  VS Code terminal. The skill tells the agent to write such titles already
  reversed for those terminals, so they read correctly on screen. Text copied
  from such a report pastes backwards; ask the agent for the title in its
  normal order when you need to copy it.
- The skill reads YouTube's pages as they were built in December 2026. If
  YouTube changes its page layout, the scripts in `scripts/lib/` may need
  updating.

## Files

Paths are relative to the skill folder, `<agent_home>/skills/youtube-unavailable-finder/`
(in this repository, `skills/youtube-unavailable-finder/`).

- `SKILL.md` — the full process the agent follows.
- `scripts/check_playlist.mjs` — loads each playlist in full, play-tests every
  entry in Chrome and classifies the failures. Its parts are in `scripts/lib/`.
- `scripts/wayback_titles.py` — the Wayback Machine title lookup.

At the top of the repository:

- `install.sh` — copies the skill to a skills folder and installs its
  dependency.
- `tests/` — the unit tests.
- `.claude-plugin/` — the files that let Claude Code install the repository
  as a plugin.
- `LICENSE` — the MIT licence.
