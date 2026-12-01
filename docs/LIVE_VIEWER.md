# Watching the atlas

Open a numbered slot in **Drawing slots** to see its point field, tier, estimated minutes and route brief. **Claim this spot** opens that plate on the board. A link such as `#s020` opens the disclosure directly. A finished plate opens its drawing, point inspector and route notes.

The visible live page reads its published `./tours/index.json` and public project activity independently every 15 seconds. Each failing source retries after 30, 60 and then 120 seconds. Hidden pages cancel both reads. An unavailable activity feed clears transient builder marks while the local index continues updating. **Happening now** shows active slots and recent arrivals. Only changed status lines go to the polite announcement region.

An acceptance can precede the Pages build. The slot remains marked until that build supplies the drawing. A withdrawal hides the old drawing immediately. During that deployment gap the viewer can draw the empty point field from published coordinates. The small fallback in `src/slot-facts.js` supplies the title, tier and effort for a previously filled plate. Its values are checked against all thirty public briefs. Reserved references have no claim card.

## Replay

Open **Replay** or append `?replay=1`. The player reads the public timeline once per page and shows placements and withdrawals in time order. An outline stands in for an edition whose artwork is unavailable. Undated published plates appear first, except for undated replacements, which follow the former edition. The final frame restores the published collection used when replay began. **Return to live** immediately refreshes it and preserves the selected plate fragment.

The position slider supports arrow keys, Home and End. Seeking pauses playback. Playback offers 1×, 4× and 16× speeds. Reduced motion starts replay paused and removes tracing, pulses and arrival animations. If dates are unavailable, the player labels the fallback as published order.

## Visitors

**Show visitors** loads the optional public presence module. Each plate has a fixed cell in a three-column logical grid. Pointer movement identifies a point within the plate, and keyboard focus identifies its center. The coordinates stay stable when the page changes width or the visitor filters the index. Hiding visitors, hiding the page or entering replay leaves the channel. Visitors can explicitly enable it under reduced motion.

## Verify and record

The viewer modules are under `src/`. The existing Pages assembly copies that directory, the generated index, thumbnails and `shots/`. The viewer reads its assets relative to the project URL. It requires no runtime package or database.

From this project directory, with the published index already present:

```sh
node --test test/atlas.test.mjs
python3 test/live-viewer.py --browser /absolute/path/to/chrome-headless-shell
```

The interaction tests use an existing Python Playwright installation, read real project assets beneath a nested URL, intercept all remote requests and substitute an in-memory presence module.

To generate the board media, use an existing Node Playwright installation, a Chromium headless shell and `ffmpeg`:

```sh
node tools/make-replay.mjs \
  --playwright /absolute/path/to/playwright/index.mjs \
  --browser /absolute/path/to/chrome-headless-shell \
  --timeline test/fixtures/atlas-timeline.json \
  --output scratch/atlas-recording
```

The renderer uses the viewer's position slider and captures every visible step in this atlas. It includes a brief hold on the first and last frames. The default output directory is `shots/`. Existing files are protected, so choose a fresh output directory for another take. Omitting `--timeline` reads public history once. Omitting the executable and module paths uses the installed Playwright defaults. The recording tool runs independently of tests and the project check.
