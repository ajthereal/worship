# Worship: rules for Claude sessions

Chord chart and set list app for AJ (keys player and music director at his church). He uses only iPhone and iPad, touch only. GitHub Pages serves this repo at https://ajthereal.github.io/worship/ . The repo is public, so never put data, tokens or secrets in it.

## Hard rules

- No lyrics, ever. Charts are chords and roadmap only (copyright). Do not add lyrics to charts, notes or examples.
- All UI text in English, short and plain. No marketing tone, no colon-setup phrases.
- Plain HTML, CSS and JS. No framework, no build step, no external libraries except the YouTube IFrame API script (loaded only when a screen with a player opens).
- Anything that can fail must say why in plain words. Never fail silently.
- Do the work, do not hand AJ multi-step setup. He is the only user.
- Tap targets at least 44 px. Respect safe areas. It must work on iPhone portrait and iPad portrait and landscape.

## Files

Plain scripts loaded by `index.html` in this order, all with `?v=N`. No build step.

- `core.js`: pure logic, no DOM. Works as a plain script (`window.WCore`) and in Node. Chords, transposing, Nashville, lead-sheet model, typed-bar parser and serializer, beat grid maths, sheet storage chunking, old chart text parser (kept for migration), WhatsApp parser, YouTube ids, merge-by-id, share encode/decode, FFT and audio analysis.
- `js/ui.js`: DOM helpers (`h`, `add`, icons, toast, bottom sheet, theme).
- `js/demo.js`: the local Demo song and Demo set. Never synced.
- `js/store.js`: state `WS.S`, connection, Apps Script calls, sync engine for `wsongs`, `wsets`, `wsheets`. `WS.setMarks(songId, patch)` changes one part of `marks`.
- `js/synth.js`: soft piano and click from partials, no samples.
- `js/edit.js`: pure editing operations on a lead sheet (cells, chords, band, bars, undo history).
- `js/notation.js`: VexFlow staves plus our own SVG layer for chord symbols, marks, voltas, dynamics. Also the chord grid fallback.
- `js/audio.js`: Drive list and download into IndexedDB, peaks, analysis, pitch-shifted copies.
- `js/bundle.js`: Add songs from a file (Home, More and Songs). `WS.importBundle(file, onProgress)`, `WS.pickBundle()`.
- `js/pitch-worker.js`: streaming phase vocoder in a Web Worker.
- `js/app.js`: router, song menu, audio sheet, help, connect, settings, new song.
- `js/sets.js`: All sets, WhatsApp paste, set view, share link, share view, song mode dispatcher.
- `js/live.js`, `js/transcribe.js`, `js/practice.js` (Practice and Listen), `js/keys.js` (Keys, mic, MIDI), `js/piano.js`.
- `js/guide.js` + `css/guide.css`: the Practice and Stage chart of a song whose sheet has `guide` (see below). `WS.guideView(v, 'practice'|'stage')`; `views.learn` and `views.stage` hand over to it when the guide fits. All styles are scoped under `.gd`. Learn stays reachable with `{k:'learn', old:true}` (More, Learn screen).
- `js/keyshift-worker.js`: pitch shifter with a key schedule, used by `A.makeKeyCopy`.
- `vendor/fonts/`: Fira Sans and Roboto Slab (licenses beside them), used only by the guide view.
- `js/player.js`: YouTube IFrame and audio players behind one interface, with plain error messages.
- `js/chart.js`: shared chart drawing (key header, bars, blocks, rhythm) and `WS.songCtx` for Learn and Stage. Chord names or Roman numerals is one setting, `ws-chord-view` (`name` or `num`), via `WS.chordView()`, `WS.setChordView(v)` and the `WS.numBtn` `I IV V` button (Learn, Stage; Live has its own chip). Numbers come from `nashParts`/`nashSym` in `core.js`; editing always uses real chord names.
- `js/home.js`: Home, the first tab, always labelled and headed `Setlist` (next service or the picked set, "Do this next", progress, the question to ask before rehearsal), the set picker and New set, More menu, Songs. `WS.homeSet()` is the set picked by hand, else the automatic one (nearest today or later, else latest past); `WS.pickSet(id)` saves the pick in localStorage `ws-set-pick` `{id, auto}`. The pick holds only while that set exists and the automatic set is still `auto` (`pickSet` in `core.js`). Stage opens the same set.
- `js/learn.js`: Learn, one song in three steps (1 Chart, 2 Loop, 3 Run), number pads, Tap in, band hits.
- `js/stage.js`: Stage, the dark service screen that follows the song map. Buttons, arrow keys and pedals.
- `vendor/vexflow-bravura.js` (VexFlow 4.2.5, global `Vex`, MIT, license in `vendor/VEXFLOW-LICENSE`).
- `css/app.css`: base styles and the older screens. `css/flow.css`: Home, Songs, Paste, Learn, Stage. Light and dark via `data-theme`; Stage is always black.
- `sw.js`: service worker. Network-first for `index.html` (4 s timeout, then cache), versioned shell cache for every file above, fonts cached separately, Apps Script calls and audio never cached (audio lives in IndexedDB).
- `tests/core.test.js`: `node tests/core.test.js`, no dependencies. Run it after any change to `core.js`.

When any app file changes: raise `V` in `sw.js` and every `?v=` in `index.html` (they must match, and `SHELL` in `sw.js` must list every file).

## Layout

Phone: under 600 px wide. iPad portrait: 600 to 899 px, portrait (Stage and song headers wrap, the Live song list is a strip on top). Wide: 900 px and up (Home, Songs and Listen use two columns, Learn puts the player beside the chart; 1024 x 1366 counts as wide). Wide landscape also splits All sets, Paste result and Practice and compacts Full sheet. Taller loop bars, tap pads and Keys read-outs need 600 x 600. Layout rules live in media queries at the end of `css/flow.css`. Prefer CSS over `WS.isWide` so rotation just works.

## Data (Google Sheet "HQ Data", through AJ's Apps Script)

API: `GET url?token=T&name=<tab>` returns `{rows:[...]}` or `{error:'token'|'server'|...}`. `POST url` with `Content-Type: text/plain` and body `{token, name, rows}` overwrites the whole tab. An empty write over data is refused (`empty-refused`). All values are strings. Reference: the HQ app (`getTab`, `postTab`).

Tab `wsongs`, columns: `id, title, artist, key, bpm, time, chart, yt, marks, notes, patch, updated, deleted, audio, audioName, grid`
- `key` is the key the chart is written in. `time` like `4/4` (text). `yt` is one YouTube link per line, optional label after a space. `marks` is JSON, section name to seconds. `patch` is the keyboard sound. `updated` is ISO. `audio` is a Drive file id (the audio file itself never goes through the Sheet), `audioName` its name, `grid` is the beat grid JSON `{b:[bar start seconds], end}`. `chart` is the old text chart, kept only so old songs migrate into a lead sheet on first open. `deleted` is `1` for a tombstone.

`marks` also holds, beside section name to start seconds: `_src` (`book`, `web`, `checked`, `tapped`, `rec`: made from a recording and not confirmed, shown as "Not checked yet"; for `rec` only `_ok` makes the chart done, not a set item's `st.chart`), `_ok` (AJ pressed "Chords are right"; `WS.markChecked` and `WS.markUnchecked` in `js/chart.js`), `_end` (name to loop end seconds), `_rk` (key of the recording), `_map` (usual song map, list of `{n: blockKey, up?}`). `_cal` (name to 1: that section's start was saved with tap timing taken off; its end then is too). Keys starting with `_` are not sections. Keep unknown ones when writing. Renaming a section moves its start, `_end` and `_cal` together (`renameMarks`).

Tab `wsets`, columns: `id, date, name, items, raw, updated, deleted`
- `date` is `yyyy-mm-dd`. `raw` is the pasted WhatsApp text. `items` is a JSON array:
  - `{t:'song', song:<songId>, title, key:'E', to:'F', alt:'F', note, singer, only:'chorus', trans}`
  - `{t:'cue', text:'Prayer', trans}`
  - A song item can also hold `map` (the order for this service, `{n, up?}`, `up` = plays in `to`) and `st` (progress `{chart, loop, run, parts}`). Keep them when rewriting `items`.
  - `key` is the key to play in (the chart is transposed from the song key to it). `to` means the song modulates to that key. `alt` is an alternative key. `only:'chorus'` shows only Chorus and Tag. `trans` is a keyboard note into the next item.

Sync rules (do not weaken):
- Rows merge by `id`, the newer `updated` wins. Deleting a row means setting `deleted:'1'` and a new `updated`. Never remove rows.
- Before every POST the tab is read fresh (GET) and merged. If the GET fails the change stays pending and is retried (on `online`, on focus, every 30 s after an error). Never POST a tab that was not just read.
- The app works fully on local data (localStorage keys `ws-songs`, `ws-sets`, `ws-meta`) when not connected, with a "Not connected" pill that opens the Connect sheet.
- Connection: `ws-conn` (saved from the Connect form or `#connect=`), else `hq-sync` (HQ's `{url, token}`, same origin). `#connect=<encodeURIComponent(base64 JSON {url,token})>` is stored and removed from the URL.

Tab `wsheets` (lead sheets), columns: `id, part, data, updated, deleted`
- `id` is the song id. `data` is `z` plus base64url of deflate-raw lead-sheet JSON (or `r` plus plain JSON when compression is not available), cut into parts of at most 40,000 characters (one row per part, `part` = 0, 1, 2). Max 300,000 characters per sheet. The rows of one `id` and `updated` form one version; the group with the newer `updated` wins whole. If two devices changed the same song, the older version is kept as a dated "conflict copy" song so nothing is lost.
- Deleting a song sets `deleted:'1'` on its rows with a new `updated`. Never remove rows.

Audio endpoints on the same Apps Script (read only):
- `GET ?token=T&name=_waudio` returns `{rows:[{id,name,size,mime,ts}], folder}` for the Drive folder "Worship Audio".
- `GET ?token=T&name=_file&id=<fileId>&part=<n>` returns `{n, part, size, mime, data}`. `n` is the number of parts, `size` the total bytes, `data` base64. Parts are 3 MB. The app downloads part by part into IndexedDB, retries each part 3 times, resumes, and checks the final size.

## Writing to the Sheet as Claude

When you write `wsongs` or `wsets` through the Google Sheets connector:
- Use RAW input (`valueInputOption: RAW`), not USER_ENTERED. Otherwise `4/4` becomes a date and `2026-11-21` becomes a serial number. The Apps Script writes text format.
- Keep the header row exactly as above. Fill every column (use empty strings). Give every row a unique `id` and an ISO `updated`.
- Append or update by `id`, never overwrite the whole tab with fewer rows. Never delete rows, set `deleted` to `1`.
- Match songs to the library by fuzzy title before creating a new `wsongs` row.

## Claude workflows

1. Screenshot of a WhatsApp song list: parse it like the app does (`Title (singer) KEY` or `KEY1/KEY2`, `/ Reff Only` means `only:'chorus'`, lines like `DOA` become cues such as `Prayer`, up to 2 YouTube links per song). Write a `wsets` row and new `wsongs` stubs (title, key, links, empty chart) with RAW input.
2. "Transcribe <song>": you cannot listen to YouTube. Write the chart only from a progression AJ confirms, from an official chart he sends, or from an audio file he uploads to the chat. A draft from a web chart gets `marks._src` `web`, the church book gets `book`. A song without a sheet can carry its draft in `chart`. Chords and roadmap only, no lyrics. Claude cannot write a `wsheets` row by hand easily (it is compressed), so give AJ the typed bars to paste into Full sheet, or a `chart` text for a song that has no sheet yet.

## Guide (Practice and Stage)

A lead sheet may carry `guide`: `{v:1, P0: seconds of beat 0, B: seconds per beat, b0?: beat of the first bar (default 0), end, endb, nb: bar count, cues:{barIndex:[[beat,text,up 1|0]]}, secs:[{n:'CHORUS 1', cue:'full band', play:2, lines:[4,4]}]}`. Chords, rhythm and barlines come from `sheet.bars`; `lines` are bar counts that run through `bars` in order. A guide counts only if `nb` equals the number of bars, else the old screens are used and a toast says why. In `ev`, a hit with `g:1` is written rhythm and drawn black. The maths is `guideOf`, `guideSections`, `guideSchedule`, `guideChordParts`, `guidePlan`, `guideEdit` in `core.js`.

Keys of a service live on the set item: `key` (start key), `mods` `[{s: section index in guide.secs, p: which time through (1-based), k:'F'}]`, `key0` (the set list's key, stored the first time the start key is changed in this view). With mods, `to` is the key of the last one, and `to0` keeps the set list's own `to` ('' if none) so it is put back when the last mod is removed or on reset. Without a set the same `{key, mods}` is in `marks._keys`.

Stage (guide view): the playing section sits 28% down the chart with the previous part above it (higher when the section is tall, at the top on a phone held sideways); only a section taller than the screen takes an extra Next tap. Back and Next are big pads that act on `pointerdown` (left column from 900 px wide, under the song map; bottom row below that). Cue screens (Prayer) in `js/stage.js` use the same pads (`WS.stagePad`) in the same places; change both together. "Change key" is hidden in the wide Stage column; the key in the header opens it.

## Recordings from the device

`song.audio` is `dev:<songId>` for a file picked on the device (`A.addLocal`, stored like a finished download). It is never requested from Drive; another device is told to choose the file too. A copy in service keys is in the IndexedDB `shift` store under `<audio id>:k<schedule code>`, one shifted copy per song.

## Songs from a file (.worship)

For when the Sheet or Drive cannot take new data. Bytes: `WSB1`, uint32 little-endian header length, UTF-8 JSON header, then the recordings back to back. Header `{v:1, name, songs:[{id, title, artist, key, bpm, time, ready, sheet, audio?:{name, mime, off, len}}]}`, `off` counted from the first byte after the header. `parseBundle` in `core.js`. A song is matched by id, else by title. A chart that is added or replaced gets `_src` `rec` and loses `_ok`; the same chart imported again leaves the status alone. `ready` sets `_src` `checked` and `_ok`, and marks it done in every set dated today or later. The recording is stored as a device recording (`dev:<songId>`). Everything is local first and syncs later like any edit. A sheet added this way carries `imp` (local only) and wins over any older version in the Sheet. Never commit such a file.

### Editing in Practice

`Edit` in the Practice header (or More, `Edit chords`, also from Stage) turns on chord fixing in `js/guide.js`: tap a bar, then beat buttons, number pads (hold for other forms, `WS.padButton` and `WS.variantSheet` in `js/chart.js`, shared with Learn), half-beat moves, bar add, duplicate and remove, section name and cue, Undo. Pads are in the key shown; `guideStored` converts back to the bar's stored key. After a chord change, `guideTwins` offers the same fix for bars at the same place in sections of the same name. Bar changes go through `guideBar`, which keeps `guide.nb`, `lines`, `cues` and `endb` fitting. A section keeps at least one bar. Every change saves at once. Editing does not change the checked status. Stage never edits.

## Lead sheet

Stored in `wsheets` as JSON, edited in Learn and in Full sheet (`js/transcribe.js`), drawn by `js/notation.js`.

```
{v:1, key:'E', mode:'major', time:'4/4', tempo:72, sub:8,
 bars:[{mark, label, key, time, tempo, repStart, repEnd, times, ending, segno, coda, ds, fine,
        double, final, dyn, hairpin, ferm, text, who, vamp, pickup, units, rep:'%',
        ch:[{at, c}],
        ev:[{at, d, k:'s'|'h'|'n'|'r', a, tie, p}]}]}
```

- `sub` is units per whole note (8 = eighths, 16 = sixteenths). `at` and `d` are in units from the bar start. `ch` are chord symbols. `len` (for example `'2/4'`) is the length of this one bar only; the next bar is back in the meter in force (`time` changes the meter from that bar on, `len` does not). `resolveBars` gives `odd: true`, plus `meter` and `mbu` (the meter in force; BPM counts in `mbu`). `blocks` treats different lengths as different parts. In a section, Learn has "Bar length" and "Add 2-beat bar"; Tap in has − and + for the chosen bar (drafts keep `lens`); Full sheet bar options has "This bar only". Odd bars show a small badge (`WS.barEl`, chord grid, Tap in) and their time signature in the staff view. The audio analyzer still assumes equal bars. `ev` is the band rhythm: `s` slash comp, `h` hit, `n` pitched note or voicing (`p` is a list like `['C4','E4']`), `r` rest. `a` is the accent: `>`, `^` (marcato) or `.`. `tie` ties into the next event. A push is a one-unit hit tied into the next beat, with the chord one unit early.
- `mark` is the rehearsal letter, `label` the section name. `ending` is `'1.'` or `'2.'`. `ds` is the jump text (D.S. al Coda and so on). `key`, `time`, `tempo` on a bar are changes from that bar on. Chords are stored in the key in force at that bar.
- Transposing shifts every chord, pitch and key change by the same number of semitones. Spelling follows the key in force (F, Bb, Eb, Ab, Db, Gb and their relative minors use flats, others sharps). Roman numerals (`nashParts`, `nashSym`) are relative to the key in force and do not change when transposing.
- A slash bass is spelled as a note of its own chord, counted in letters from the root as shown (E/G#, F#/A#, Cm/Eb), never by the key; if that needs a double sharp or flat, the whole slash chord takes the root's other name (D#/G is Eb/G, Gbm/A is F#m/A), else the plain bass name. Use `slashNames` (or `bassName` for the bass alone) in `core.js` wherever a bass is written. In the guide view a diminished or half-diminished chord on 1, 3 or 8 above the major tonic is spelled raised (G#° in C).
- Section names: Reff and Ref = Chorus, Bait = Verse, Pre-Reff = Pre-Chorus, Ending = Outro. Chorus-only items show the Chorus and Tag sections.

### Typed bar syntax

One token per beat, separated by spaces. Enter goes to the next bar. Many bars can be pasted at once.

- `E` chord with comp slashes. `E!` chord as a hit. `!` a hit with no new chord. `^B/D#` push (chord one unit early, tied). `.` hold (comp: a new slash on the beat, hit: lengthened). `r` rest. `A,B` splits a beat in two (four in 16ths). `%` repeat the previous bar. `N.C.` no chord.
- `<2/4>` at the start of a bar: only this bar has that length (`bar.len`). Written back by the serializer. Typing in an odd bar without the token keeps its length; a pasted run of bars without it gives normal bars.
- Bar lines `|`, `||`, `|:`, `:|`, `|]`. `[A Intro]` before a bar is a rehearsal mark with a name. `1.` and `2.` start endings. `(text)` is a cue under the bar and is never transposed.
- Pitched lines and voicings are not typed. They are added in the bar grid with the piano or a MIDI keyboard.

### Old text charts

Songs written before the lead sheet have `chart` text (`[Section] | E | B | C#m |` lines, `xN` repeats, `>> F` modulations). `chartToSheet` converts them in memory when the song is opened. No `wsheets` row is written until the chart is edited. The text is left in the Sheet untouched.

## Tap timing

Taps (Tap in pads, band hits) are timed from the pointer event's `timeStamp` (`eventPerf`), mapped to the audio or media clock, minus the output delay (`ctx.outputLatency`, else `baseLatency`) and the personal correction. Clicks are scheduled ahead on the AudioContext clock. "Set tap timing" (hit panel, Tap in ⋯ row) measures the personal correction in ms and keeps it per device in localStorage `ws-tap-cal` (-80 to 350). In video mode hits, chords and section marks are corrected only as described for `_cal` above; uncorrected marks and uncorrected taps are late by the same amount and cancel. If a section's start and end marks are within 4% of the BPM length, that real length is used. The video clock in `player.js` stands still after a seek or while buffering.

## Share link

`index.html#share=<data>`. Data is `z` plus base64url of deflate-raw JSON (CompressionStream), or `r` plus base64url of plain JSON if compression is not available. JSON keys: `v, n` (name), `d` (date), `m` (made at), `i` (items). Song item: `s` title, `k` key, `t` to-key, `b` bpm, `g` singer, `o` note, `y` chorus only, `r` roadmap list. Cue item: `c`. No chords. If the link is over about 2000 characters the cues are left out. Read-only view: no tab bar, no connect prompt.

## Audio analysis and pitch shift

In `core.js`: FFT written by hand, chroma (12 bins), key by Krumhansl-Schmuckler, tempo by onset-strength autocorrelation (60 to 180 BPM), beat tracking, one chord per bar by major/minor template matching with Viterbi smoothing, and `chordsForRanges` for per-cell guesses. It yields to the UI so the page never freezes. It is a guess and is labelled as one. The beat grid is linear (repeats are not unfolded). Pitch shift runs in `js/pitch-worker.js` (phase vocoder plus resample), writes a 16-bit WAV into IndexedDB, and keeps one copy per song.

## Deploy

GitHub Pages serves the `gh-pages` branch (Pages settings are not reachable from Claude's sessions). After every change, push to both: `git push origin main && git push origin main:gh-pages`. Bump `V` in `sw.js` and every `?v=` in `index.html` on each release. The Demo song and Demo set exist only on the device and are never written to the Sheet.
