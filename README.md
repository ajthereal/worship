# Worship

Chord charts and set lists for the worship team. Runs in Safari on iPhone and iPad, and as a home-screen app.

Open: https://ajthereal.github.io/worship/

## Every week

1. Copy the song list message from the WhatsApp group.
2. Open the app, Paste list (or More, Paste a new list), paste, Read the list, then Save set.
3. Home shows one "Do this next" card. Follow it until every song is ready.
4. Each song has three steps. Chart: listen, fix chords with the Roman numeral pads, press Chords are right. Loop: mark where a part starts and ends, slow it down, press I've got this part. Run: play it through once, press Ready.
5. No chart yet: Tap in. Play the video, press Bar 1 when the section starts, tap the pads as the chords change, Save to chart.
6. If the card says to ask a singer where the key goes up, copy the question and send it.
7. On Sunday tap Stage.

## Stage

- One screen per song. Next and Back (or the pedal, arrows or Space) walk the song map, then go to the next song.
- Change the map repeats, skips or moves a part, and marks where the key goes up. It is saved for this service only.
- The screen stays awake. If it still turns off, set Auto-Lock to Never in Settings.
- Full sheet opens the older scrolling view with staves.

## Play-along chart

Songs that have a play-along chart open in a new screen. Practice runs a marker over the recording, Stage shows large sections moved by tap or pedal. Change key sets the start key and where it goes up; the practice sound in those keys is made on the device and works offline. More has Full sheet, the Learn screen, Listen, Song details and Audio file.

## Full sheet, Practice, Listen, Keys

These are under the three dots in a song.

- Full sheet: type bars (one word per beat, Help shows the syntax), tap a cell in the bar grid, add notes with the piano. With an audio file linked, the waveform has the bar grid on it. Make beat grid finds the bars, Set bar here and Tap bars fix them. Suggest chords is a guess from the sound.
- Practice: loop a section, slow it down (optionally +5% each loop), play in another key (the chart moves at once, the audio is shifted by a copy made on the phone), count-in and click.
- Listen: audio only, plays the whole set, keeps playing with the screen locked.
- Keys: shows the chord the chart wants and what you play, from the mic or a MIDI keyboard. MIDI needs a browser with Web MIDI, such as the Web MIDI Browser app. In Safari use the mic.
- The Demo song is only on this device. It is never saved to the Sheet.

## Audio files

Put one mp3 or m4a per song in the Drive folder "Worship Audio". In a song, More, Audio file, choose it, then download it to the phone. Safari and the home-screen app keep separate downloads, so download again in the one you use on stage.

If Drive is not an option, open the song and tap Choose the recording on this iPad (also under Audio file). It stays on that device only, so choose it again on any other one.

## Add songs from a file

Home, More, Add songs from a file (or From a file on the Songs screen). Pick the .worship file once on each device. It adds the charts and recordings and works without the Sheet or internet.

## Share with the team

Home, More, Share with the team. The link opens a read-only page with the order, keys, BPM and the roadmap. No chords, no login. Share a new link after you change the set.

## Your Google Sheet

The pill at the top shows the state. Not connected means everything is kept on this device only.

To connect, use Open Worship in HQ (it passes the connection over), or tap the pill and paste the Apps Script address and code. Sets, songs and lead sheets are saved to the tabs `wsets`, `wsongs` and `wsheets` in HQ Data. Before every save the app reads the tab and merges, so the iPhone and the iPad do not overwrite each other.

Without internet the app still works from the saved copy, and saves go to the Sheet when you are back online.

## Updating the app

Edit the files in the repo and push to both branches: `git push origin main && git push origin main:gh-pages`. After a change to any app file, raise `const V` in `sw.js` and every `?v=` in `index.html` so devices pick up the new files.

Audio needs two small additions to the Apps Script (`_waudio` lists the Drive folder, `_file` returns a file in 3 MB parts). They are described in `CLAUDE.md`. Until they are added, everything else works and the Audio file sheet says the audio list is not available.

`node tests/core.test.js` checks the chord, WhatsApp and merge logic.
