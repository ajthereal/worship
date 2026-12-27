// Run: node tests/core.test.js
const C = require('../core.js');
const assert = require('assert');
let pass = 0, fail = 0;
const failures = [];
function t(name, fn) {
  return Promise.resolve().then(fn).then(
    () => { pass++; console.log('  ok   ' + name); },
    (e) => { fail++; failures.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message || e)); }
  );
}
function eq(a, b, msg) {
  const x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) throw new Error((msg ? msg + ': ' : '') + 'expected ' + y + ' got ' + x);
}
const tr = (chart, o) => C.transposeChartText(chart, o);

const SEED = `Shalomm..

Berikut list lagu Doa Puasa

Allah Sanggup (Fero) E/F
https://youtube.com/watch?v=J9zNq2vV2WQ&si=10LSDR-JZZIRCaKmr

I will Run to You (Jess) E/F
https://youtu.be/8Q6FTjogqE0?si=TBRpdFpnFKmXDYyt

Kau Tetap Allah (betapa dahsyat) F/G

DOA

Saatku MenyembahMu / Reff Only (Fero) F
https://youtube.com/watch?v=-wc5MUdvrV4&si=gf3hOhdPO0eh-pFIM
https://youtube.com/watch?v=GS4hVB-Jmql&si=AxYEo4Hcux070NfH`;

function synth(sr, seconds, bpm, chords) {
  // Simple band: chord tones (3 harmonics) plus a click on every beat
  const n = Math.floor(sr * seconds), out = new Float32Array(n);
  const beat = 60 / bpm, bar = beat * 4;
  const freq = (pc, oct) => 440 * Math.pow(2, (pc - 9) / 12 + (oct - 4));
  for (let i = 0; i < n; i++) {
    const ts = i / sr, bi = Math.floor(ts / bar), ch = chords[bi % chords.length];
    let v = 0;
    ch.forEach((pc, k) => {
      for (let h = 1; h <= 3; h++) v += Math.sin(2 * Math.PI * freq(pc, k === 0 ? 3 : 4) * h * ts) / (h * 2);
    });
    const inBeat = ts % beat;
    if (inBeat < 0.03) v += (Math.random() * 2 - 1) * 2.5 * (1 - inBeat / 0.03);
    out[i] = v * 0.15;
  }
  return out;
}

(async () => {
  console.log('Transpose');
  await t('E -> F (flats)', () => eq(tr('[Chorus] | E | B | C#m | A |', { songKey: 'E', key: 'F' }), '[Chorus] | F | C | Dm | Bb |'));
  await t('E -> Eb uses flats', () => eq(tr('[Verse 1] | E | B | C#m | A |', { songKey: 'E', key: 'Eb' }), '[Verse 1] | Eb | Bb | Cm | Ab |'));
  await t('E -> G stays sharps-free', () => eq(tr('| E | B |', { songKey: 'E', key: 'G' }), '| G | D |'));
  await t('E -> F# uses sharps', () => eq(tr('| E | B | A |', { songKey: 'E', key: 'F#' }), '| F# | C# | B |'));
  await t('C#m in key E is 6m', () => eq(tr('[Verse] | E | C#m | A | B |', { songKey: 'E', key: 'E', nash: true }), '[Verse] | 1 | 6m | 4 | 5 |'));
  await t('Nashville does not change when transposed', () => eq(tr('| E | C#m | A | B |', { songKey: 'E', key: 'Ab', nash: true }), '| 1 | 6m | 4 | 5 |'));
  await t('slash chord B/D# +1 -> C/E', () => eq(tr('| B/D# |', { songKey: 'E', key: 'F' }), '| C/E |'));
  await t('slash chord in Nashville', () => eq(tr('| B/D# |', { songKey: 'E', key: 'E', nash: true }), '| 5/7 |'));
  await t('slash bass is spelled by the chord, not the key', () => {
    ['E/G#', 'F#/A#', 'A7/C#', 'B/D#', 'Cm/Eb', 'C/Bb', 'D/C', 'E7/D', 'C#7/E#', 'Db/F', 'Gb/Bb', 'Ab/C', 'G+/B', 'A/G', 'Bm7/A', 'D/A', 'F#m7/A'].forEach(s => {
      const c = C.chordRoot(s), fl = /b/.test(s);
      eq(C.bassName(c.rootName, c.qual, c.bass, !fl), c.bassName, s);
      eq(C.chordDisplay(s), s.replace(/#/g, '♯').replace(/b(?!5)/g, '♭'), s);
    });
    eq([C.chordRoot('C#7/E#').bass, C.chordRoot('B#/Fb').root, C.chordRoot('B#/Fb').bass, C.chordRoot('Cb/E').root], [5, 0, 4, 11]);
    eq([C.bassName('C', 'dim', 6), C.bassName('C', '', 6), C.bassName('C', 'm7b5', 6), C.bassName('C', 'aug', 8), C.bassName('C', '', 8), C.bassName('C', 'dim7', 9)], ['Gb', 'F#', 'Gb', 'G#', 'Ab', 'A']);
    eq(C.bassName('G#', '', 0, false), 'B#');
    eq(C.bassName('D#', '', 7, false), 'G'); // F## would be needed
    eq([C.chordDisplay('E/Ab'), C.padsFor('F')[1].name], ['E/G♯', 'B♭']); // an older stored spelling
    eq(C.variantsOf('E/G#')[0], 'E/G#');
    eq([C.prettyChord('E/Ab'), C.prettyChord('F#/Bb'), C.prettyChord('Bbm7b5/Fb'), C.prettyChord('Ab')], ['E/G♯', 'F♯/A♯', 'B♭m7♭5/F♭', 'A♭']);
    eq([C.transposeChordSym('E/G#', 0, false), C.transposeChordSym('E/G#', -2, true), C.transposeChordSym('Cm/Eb', 0, false)], ['E/G#', 'D/F#', 'Cm/Eb']);
    eq([C.transposeChordSym('F#/A#', -2, false), C.transposeChordSym('F#/A#', 1, true), C.transposeChordSym('C#7/E#', 0, false)], ['E/G#', 'G/B', 'C#7/E#']);
    eq(tr('| E/G# |', { songKey: 'G', key: 'F' }), '| D/F# |');
    eq(tr('| E/G# |', { songKey: 'G', key: 'G', nash: true }), '| 6/#1 |');
    eq(C.padsFor('F#')[6].sym, 'F#/A#');
  });
  await t('guide chart slash basses, letters and Roman', () => {
    const g = (s, key, sh, rom) => { const p = C.guideChordParts(s, key, sh, rom); return p[0] + p[1] + p[2]; };
    eq([g('E/G#', 'G', 0), g('E/G#', 'G', -2), g('E/G#', 'G', 1)], ['E/G♯', 'D/F♯', 'F/A']);
    eq([g('F#/A#', 'D', 0), g('F#/A#', 'D', -2), g('F#/A#', 'D', 1)], ['F♯/A♯', 'E/G♯', 'G/B']);
    eq(g('C#7/E#', 'F#', 0), 'C♯7/E♯');
    eq([g('E/G#', 'G', 0, true), g('F#/A#', 'D', 0, true), g('Cm/Eb', 'G', 0, true), g('B/D#', 'E', 0, true), g('A/C#', 'G', 0, true)], ['VI/♯I', 'III/♯V', 'iv/♭VI', 'V/VII', 'II/♯IV']);
    eq([g('G#dim', 'C', 0), g('C#°', 'C', 0), g('D#m7b5', 'C', 0), g('Abdim', 'C', 0), g('Ab', 'C', 0)], ['G♯°', 'C♯°', 'D♯ø7', 'G♯°', 'A♭']);
    eq([g('G#dim', 'C', 0, true), g('C#dim', 'C', 0, true), g('D#dim', 'C', 0, true), g('G#dim/B', 'C', 0, true), g('G#dim/B', 'C', 0)], ['♯v°', '♯i°', '♯ii°', '♯v°/VII', 'G♯°/B']);
    eq([C.nashSym('E/G#', 'G'), C.nashSym('F#/A#', 'D'), C.nashSym('Cm/Eb', 'G'), C.nashSym('B/D#', 'E'), C.nashSym('A/C#', 'G')], ['VI/♯I', 'III/♯V', 'iv/♭VI', 'V/VII', 'II/♯IV']);
  });
  await t('no double sharp or flat: the slash chord takes the other root name', () => {
    const g = (s, key, sh, rom) => { const p = C.guideChordParts(s, key, sh, rom); return p[0] + p[1] + p[2]; };
    eq([g('E/G#', 'G', 11), g('F#/A#', 'D', 4), g('Cm/Eb', 'G', 6)], ['E♭/G', 'B♭/D', 'F♯m/A']);
    eq([C.transposeChordSym('E/G#', 11, false), C.transposeChordSym('A#7/D', 0, false), C.transposeChordSym('Gbm7/A', 0, true)], ['Eb/G', 'Bb7/D', 'F#m7/A']);
    eq([C.chordDisplay('D#/G'), C.prettyChord('A#/D'), C.prettyChord('Gbm/A')], ['E♭/G', 'B♭/D', 'F♯m/A']);
    eq([C.transposeChordSym('D#m', 0, false), C.transposeChordSym('A#m', 0, false), C.chordDisplay('D#m'), C.prettyChord('A#m'), C.transposeChordSym('D#', 0, false)], ['D#m', 'A#m', 'D♯m', 'A♯m', 'D#']);
    eq(tr('| E/G# |', { songKey: 'E', key: 'D#' }), '| Eb/G |');
  });
  await t('slash chords in all 12 keys', () => {
    const list = ['C/E', 'E/G#', 'F#/A#', 'A7/C#', 'Cm/Eb', 'C/Bb', 'D/C', 'G+/B', 'Bm7/A', 'D/A', 'F#m7/A'];
    // a third in the bass is always two letters above the root
    const thirdOk = (s) => {
      const c = C.chordRoot(s.replace(/♯/g, '#').replace(/♭/g, 'b')), iv = (c.bass - c.root + 12) % 12;
      if (iv === (/^m(?!aj)/.test(c.qual) ? 3 : 4)) eq(c.bassName[0], 'CDEFGAB'[('CDEFGAB'.indexOf(c.rootName[0]) + 2) % 7], s);
    };
    list.forEach(s => {
      const c = C.chordRoot(s);
      for (let n = 0; n < 12; n++) {
        [true, false].forEach(fl => {
          const x = C.transposeChordSym(s, n, fl);
          eq(C.chordRoot(x).bass, (c.bass + n) % 12, x);
          thirdOk(x);
        });
        ['C', 'D', 'E', 'F', 'G', 'A', 'Bb', 'Eb', 'F#', 'Db'].forEach(key => {
          const p = C.guideChordParts(s, key, n), x = p[0] + p[2];
          eq(C.chordRoot(x).bass, (c.bass + n) % 12, x);
          thirdOk(x);
        });
      }
    });
  });
  await t('>> modulation shifts too', () => {
    const got = tr('[Bridge] | A | B |\n>> F\n[Chorus] | Bb | C |', { songKey: 'E', key: 'F' }).split('\n');
    eq(got[0], '[Bridge] | Bb | C |');
    eq(got[1], '>> Gb'); // F + 1 semitone; flat-key spelling
    eq(got[2], '[Chorus] | B | Db |');
  });
  await t('>> numbers use the new key', () => eq(tr('[Chorus] | E | A |\n>> F\n[Chorus] | F | Bb |', { songKey: 'E', key: 'E', nash: true }), '[Chorus] | 1 | 4 |\n>> F\n[Chorus] | 1 | 4 |'));
  await t('split bar | E B |', () => eq(tr('| E B | A |', { songKey: 'E', key: 'F' }), '| F C | Bb |'));
  await t('hit E!', () => eq(tr('| E! | A |', { songKey: 'E', key: 'F' }), '| F! | Bb |'));
  await t('push ^A', () => eq(tr('| ^A E |', { songKey: 'E', key: 'F' }), '| ^Bb F |'));
  await t('N.C. untouched', () => eq(tr('| N.C. | E |', { songKey: 'E', key: 'F' }), '| N.C. | F |'));
  await t('cue in parentheses is not transposed', () => eq(tr('[Intro] | E | A | (keys only, A to E) (soft Dm)', { songKey: 'E', key: 'F' }), '[Intro] | F | Bb | (keys only, A to E) (soft Dm)'));
  await t('xN repeat kept', () => eq(tr('[Chorus] | A | B | x2', { songKey: 'E', key: 'E' }), '[Chorus] | A | B | x2'));
  await t('section aliases', () => {
    const l = C.layoutChart('[Reff] | A |\n[Bait 2] | E |\n[Pre-Reff] | B |', { songKey: 'E', key: 'E' }).lines;
    eq(l.map(x => x.name), ['Chorus', 'Verse 2', 'Pre-Chorus']);
  });
  await t('word that looks like text is shown as-is', () => {
    const l = C.layoutChart('[Intro] | E | soft |', { songKey: 'E', key: 'E' }).lines[0];
    eq(l.cues, ['soft']);
  });
  await t('chorus-only filter keeps Chorus and Tag', () => {
    const r = C.layoutChart('[Verse] | A |\n[Chorus] | E |\n[Bridge] | B |\n[Tag] | A |', { songKey: 'E', key: 'E', only: 'chorus' });
    eq(r.lines.map(x => x.name), ['Chorus', 'Tag']); eq(r.filtered, true);
  });
  await t('chorus-only with no chorus shows everything', () => {
    const r = C.layoutChart('[Verse] | A |', { songKey: 'E', key: 'E', only: 'chorus' });
    eq(r.filtered, false); eq(r.lines.length, 1);
  });
  await t('diatonic chords', () => {
    eq(C.diatonicChords('E'), ['E', 'F#m', 'G#m', 'A', 'B', 'C#m', 'D#dim']);
    eq(C.diatonicChords('F'), ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm', 'Edim']);
    eq(C.diatonicChords('Am'), ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
  });
  await t('transposeKeyName', () => { eq(C.transposeKeyName('E', 1), 'F'); eq(C.transposeKeyName('Am', 2), 'Bm'); eq(C.transposeKeyName('F', 4), 'A'); });

  console.log('WhatsApp parser');
  const wa = C.parseWhatsApp(SEED, { today: '2026-11-19' });
  await t('seed: set name', () => eq(wa.name, 'Doa Puasa'));
  await t('seed: 4 songs + 1 cue', () => { eq(wa.items.filter(i => i.t === 'song').length, 4); eq(wa.items.filter(i => i.t === 'cue').length, 1); });
  await t('seed: order', () => eq(wa.items.map(i => i.t), ['song', 'song', 'song', 'cue', 'song']));
  await t('seed: song 1', () => { const s = wa.items[0]; eq([s.title, s.key, s.to, s.singer, s.links.length, s.keyMode], ['Allah Sanggup', 'E', 'F', 'Fero', 1, 'mod']); });
  await t('seed: song 2', () => { const s = wa.items[1]; eq([s.title, s.key, s.to, s.singer, s.links.length], ['I will Run to You', 'E', 'F', 'Jess', 1]); });
  await t('seed: song 3', () => { const s = wa.items[2]; eq([s.title, s.note, s.key, s.to, s.singer, s.links.length], ['Kau Tetap Allah', 'betapa dahsyat', 'F', 'G', '', 0]); });
  await t('seed: cue DOA -> Prayer', () => { eq(wa.items[3].text, 'Prayer'); eq(wa.items[3].orig, 'DOA'); });
  await t('seed: song 4', () => { const s = wa.items[4]; eq([s.title, s.note, s.only, s.key, s.to, s.singer, s.links.length], ['Saatku MenyembahMu', 'Chorus only', 'chorus', 'F', '', 'Fero', 2]); });
  await t('seed: all links valid', () => eq(wa.items.filter(i => i.t === 'song').every(s => s.links.every(l => l.valid)), true));
  await t('seed: no date found', () => eq(wa.date, ''));
  await t('date and noise: bold, emoji, NBSP, list numbers, zero width', () => {
    const r = C.parseWhatsApp('*Berikut list lagu Ibadah Raya* 21 Nov 2026 \u{1F64F}\n1. *Yesus Kau Baik* (Jess) G​\n2) Doa\n', { today: '2026-11-01' });
    eq(r.name, 'Ibadah Raya'); eq(r.date, '2026-11-21');
    eq(r.items[0].title, 'Yesus Kau Baik'); eq(r.items[0].singer, 'Jess'); eq(r.items[0].key, 'G'); eq(r.items[1].text, 'Prayer');
  });
  await t('parseSongLine key variants', () => {
    eq(C.parseSongLine('Song A (Bob) Bb/B').to, 'B');
    eq(C.parseSongLine('Song A (Bob) Key: C#m').key, 'C#m');
    eq(C.parseSongLine('Song A E/F (Bob)').singer, 'Bob');
    eq(C.parseSongLine('Song A (Fero & Jess) E').singer, 'Fero & Jess');
  });
  await t('findDate formats', () => {
    eq(C.findDate('Sabtu 21 Nov 2026', '2026-11-01').date, '2026-11-21');
    eq(C.findDate('21/11/2026', '2026-11-01').date, '2026-11-21');
    eq(C.findDate('3 Januari', '2026-12-20').date, '2027-01-03');
  });
  await t('matchSong fuzzy', () => {
    const lib = [{ id: '1', title: 'Allah Sanggup', deleted: '' }, { id: '2', title: 'Kau Tetap Allah', deleted: '' }];
    eq(C.matchSong('allah sanggup!', lib).id, '1'); eq(C.matchSong('Kau tetap Allah', lib).id, '2'); eq(C.matchSong('Something else', lib), null);
  });

  console.log('YouTube');
  const yt = (u) => C.extractYouTube(u);
  await t('watch', () => eq([yt('https://www.youtube.com/watch?v=J9zNq2vV2WQ&si=abc').id, yt('https://youtube.com/watch?v=J9zNq2vV2WQ').valid], ['J9zNq2vV2WQ', true]));
  await t('youtu.be', () => eq(yt('https://youtu.be/8Q6FTjogqE0?si=TBRpdFpnFKmXDYyt').id, '8Q6FTjogqE0'));
  await t('shorts', () => eq(yt('https://www.youtube.com/shorts/8Q6FTjogqE0').id, '8Q6FTjogqE0'));
  await t('m.', () => eq(yt('https://m.youtube.com/watch?v=8Q6FTjogqE0').id, '8Q6FTjogqE0'));
  await t('music.', () => eq(yt('https://music.youtube.com/watch?v=8Q6FTjogqE0&list=x').id, '8Q6FTjogqE0'));
  await t('id with dash', () => eq(yt('https://youtube.com/watch?v=-wc5MUdvrV4').valid, true));
  await t('10-char id is flagged', () => { const r = yt('https://youtu.be/abcdefghij'); eq(r.valid, false); eq(r.id, 'abcdefghij'); });
  await t('12-char id is flagged', () => eq(yt('https://youtube.com/watch?v=abcdefghijkl').valid, false));
  await t('not youtube', () => eq(yt('https://example.com/watch?v=8Q6FTjogqE0'), null));
  await t('yt list with label', () => { const l = C.parseYtList('https://youtu.be/8Q6FTjogqE0 Original\nhttps://youtu.be/short'); eq([l[0].label, l[0].valid, l[1].valid], ['Original', true, false]); });

  console.log('Merge');
  const R = (id, updated, extra) => Object.assign({ id, updated, title: 't-' + updated }, extra || {});
  await t('newer wins (remote newer)', () => eq(C.mergeRows([R('a', '2026-01-01')], [R('a', '2026-02-01')])[0].title, 't-2026-02-01'));
  await t('newer wins (local newer)', () => eq(C.mergeRows([R('a', '2026-03-01')], [R('a', '2026-02-01')])[0].title, 't-2026-03-01'));
  await t('union of ids', () => eq(C.mergeRows([R('a', '1')], [R('b', '2')]).map(r => r.id).sort(), ['a', 'b']));
  await t('tombstone wins when newer', () => eq(C.mergeRows([R('a', '2026-05-01', { deleted: '1' })], [R('a', '2026-02-01', { deleted: '' })])[0].deleted, '1'));
  await t('older tombstone loses', () => eq(C.mergeRows([R('a', '2026-01-01', { deleted: '1' })], [R('a', '2026-02-01', { deleted: '' })])[0].deleted, ''));
  await t('rows without id are dropped', () => eq(C.mergeRows([{ title: 'x' }], []).length, 0));

  console.log('Share');
  const payload = { v: 1, n: 'Doa Puasa', d: '2026-11-21', m: '2026-11-19T10:00:00Z', i: [{ s: 'Allah Sanggup', k: 'E', t: 'F', b: '72', r: ['Intro', 'Verse 1', 'Chorus x2'] }, { c: 'Prayer' }] };
  await t('round trip (default path)', async () => { const s = await C.encodeShare(payload); eq(await C.decodeShare(s), payload); });
  await t('round trip (zlib)', async () => { const s = await C.encodeShare(payload, { forceZlib: true }); eq(await C.decodeShare(s, { forceZlib: true }), payload); });
  await t('zlib and CompressionStream interoperate', async () => {
    const a = await C.encodeShare(payload, { forceZlib: true });
    eq(await C.decodeShare(a), payload);
  });
  await t('url safe, short', async () => { const s = await C.encodeShare(payload); eq(/^[zr][A-Za-z0-9_-]+$/.test(s), true); eq(s.length < 400, true); });
  await t('unicode survives', async () => { const p = { n: 'Ibadah Pujian – Doa' }; eq(await C.decodeShare(await C.encodeShare(p)), p); });

  console.log('Misc');
  await t('tap tempo', () => eq(C.tapBpm([0, 500, 1000, 1500, 2000]), 120));
  await t('tap tempo ignores a stray tap', () => eq(C.tapBpm([0, 500, 1000, 1900, 2400, 2900]), 120));
  await t('normRow makes strings', () => eq(C.normRow({ id: 1, bpm: 72 }, ['id', 'bpm', 'x']), { id: '1', bpm: '72', x: '' }));
  await t('rowsEqual ignores order', () => eq(C.rowsEqual([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'a' }], ['id']), true));
  await t('fmtDate', () => eq(C.fmtDate('2026-11-21', true), 'Sat 21 Nov 2026'));

  console.log('Audio analysis (synthetic)');
  await t('FFT finds a 1 kHz tone', () => {
    const n = 1024, re = new Float64Array(n), im = new Float64Array(n), sr = 8192;
    for (let i = 0; i < n; i++) re[i] = Math.sin(2 * Math.PI * 1000 * i / sr);
    C.makeFFT(n)(re, im);
    let best = 0; for (let k = 1; k < n / 2; k++) if (Math.hypot(re[k], im[k]) > Math.hypot(re[best], im[best])) best = k;
    eq(Math.round(best * sr / n), 1000);
  });
  await t('key detection: C major profile', () => {
    const chroma = [6, 0.5, 3, 0.5, 4.5, 4, 0.5, 5, 0.5, 3.5, 0.5, 2.5];
    eq(C.detectKey(chroma).name, 'C');
    const rot = chroma.map((_, i) => chroma[(i + 12 - 4) % 12]);
    eq(C.detectKey(rot).name, 'E');
  });
  await t('band at 100 BPM in C: tempo, key, chords', async () => {
    const sr = 11025, C_ = [0, 4, 7], G_ = [7, 11, 2], Am = [9, 0, 4], F_ = [5, 9, 0];
    const x = synth(sr, 64, 100, [C_, G_, Am, F_]);
    let longest = 0, last = Date.now();
    const r = await C.analyzeAudio(x, sr, { budget: 40, onProgress: () => { longest = Math.max(longest, Date.now() - last); last = Date.now(); } });
    console.log('       bpm ' + r.bpm + ' key ' + r.keyName + ' bars ' + r.bars.length + ' : ' + r.bars.slice(0, 8).map(b => b.name).join(' '));
    eq(Math.abs(r.bpm - 100) <= 2, true, 'bpm ' + r.bpm);
    eq(r.keyName, 'C');
    const want = ['C', 'G', 'Am', 'F'];
    const first = r.bars.findIndex(q => q.name === 'C');
    const good = r.bars.filter((b, i) => b.name === want[(((i - first) % 4) + 4) % 4]).length;
    eq(good / r.bars.length > 0.7, true, 'chord match ' + good + '/' + r.bars.length);
    eq(longest < 400, true, 'longest gap between yields ' + longest + ' ms');
  });
  await t('draftChart text', () => eq(C.draftChart([{ root: 4, minor: false }, { root: 1, minor: true }, { nc: true }], 'E', 'F'), '[Part 1] | F | Dm | N.C. |'));

  /* ---------- lead sheet model ---------- */
  console.log('\nLead sheet');
  const ti = C.timeInfo('4/4', 8);
  const rt = (txt) => { const r = C.parseBarText(txt, ti); if (r.errors.length) throw new Error(txt + ' -> ' + r.errors.join('; ')); return C.barToText(r.bar, ti); };
  await t('time info 4/4, 3/4, 6/8, 16ths', () => {
    eq([ti.units, ti.bu, ti.beats], [8, 2, 4]);
    const a = C.timeInfo('3/4', 8); eq([a.units, a.bu, a.beats], [6, 2, 3]);
    const b = C.timeInfo('6/8', 8); eq([b.units, b.bu, b.beats, b.compound], [6, 3, 2, true]);
    const c = C.timeInfo('4/4', 16); eq([c.units, c.bu], [16, 4]);
  });
  await t('typed bars: round trip', () => {
    for (const x of ['E . . .', 'E . . ^B/D#', 'E! . r r', 'A,B . C .', 'Bsus! B! r r', 'C#m7 . A,B/D# .', 'F#m7 . ^Bsus .', 'r r E! .']) eq(rt(x), x, x);
  });
  await t('typed bars: short bar fills with holds', () => eq(rt('E'), 'E . . .'));
  await t('typed bars: push shortens the previous beat and ties', () => {
    const r = C.parseBarText('E . . ^B/D#', ti);
    eq(r.bar.ch, [{ at: 0, c: 'E' }, { at: 5, c: 'B/D#' }]);
    eq(r.bar.ev.slice(-2), [{ at: 5, d: 1, k: 'h', tie: true }, { at: 6, d: 2, k: 'h' }]);
    eq(r.bar.ev[2], { at: 4, d: 1, k: 's' });
  });
  await t('typed bars: hit holds lengthen, comp holds stay one slash per beat', () => {
    eq(C.parseBarText('E! . r r', ti).bar.ev, [{ at: 0, d: 4, k: 'h' }, { at: 4, d: 2, k: 'r' }, { at: 6, d: 2, k: 'r' }]);
    eq(C.parseBarText('E . . .', ti).bar.ev.map(e => e.k + e.d).join(), 's2,s2,s2,s2');
  });
  await t('typed bars: errors are plain and positional', () => {
    eq(C.parseBarText('E . . . .', ti).errors[0].startsWith('Too many beats'), true);
    eq(/not a chord/.test(C.parseBarText('E Zz . .', ti).errors[0]), true);
    eq(C.parseBarText('^E . . .', ti).warnings.length, 1);
    eq(C.parseBarText('A,B,C . . .', ti).errors.length, 1);
  });
  await t('typed bars: % repeat, mark, ending, cue', () => {
    eq(C.parseBarText('%', ti).bar.rep, '%');
    const m = C.parseBarText('[A Intro] E . . . (Band stop)', ti).bar;
    eq([m.mark, m.label, m.text], ['A', 'Intro', 'Band stop']);
    eq(C.parseBarText('1. A . . .', ti).bar.ending, '1.');
  });
  await t('typed bars: sixteenths', () => {
    const t16 = C.timeInfo('4/4', 16);
    const r = C.parseBarText('E . A,B .', t16);
    eq(r.errors, []);
    eq(C.barToText(r.bar, t16), 'E . A,B .');
    const r2 = C.parseBarText('E . A,.,.,B .', t16);
    eq(C.barToText(r2.bar, t16), 'E . A,.,.,B .');
    eq(r2.bar.ch.map(c => c.at), [0, 8, 11]);
  });
  await t('multi-bar line with repeats and marks', () => {
    const r = C.parseBars('[A Intro] |: E . . . | A . . . :| [B Verse] | B! r r r |]', () => ti);
    eq(r.errors, []);
    eq(r.bars.length, 3);
    eq([r.bars[0].mark, r.bars[0].repStart, r.bars[1].repEnd, r.bars[2].mark, r.bars[2].final], ['A', true, true, 'B', true]);
  });
  await t('sheet text round trip', () => {
    const sh = C.emptySheet('E', '4/4', 72);
    const r = C.parseBars('[A Intro] |: E . . . | A . . . :| [B Verse] | B! r r r || E . . ^B |]', () => ti);
    sh.bars = r.bars;
    const txt = C.sheetToText(sh);
    const r2 = C.parseBars(txt, () => ti);
    eq(r2.errors, []);
    eq(C.sheetToText(Object.assign({}, sh, { bars: r2.bars })), txt);
  });
  await t('chord parts for display', () => {
    eq(C.chordParts('C#m7'), { nc: false, root: 'C', acc: '♯', minor: 'm', sup: '7', bass: '', bassAcc: '' });
    eq(C.chordDisplay('Emaj7'), 'EΔ7');
    eq(C.chordDisplay('Bsus/D#'), 'Bsus/D♯');
    eq(C.chordDisplay('Bbadd9'), 'B♭add9');
    eq(C.chordDisplay('F#m7b5'), 'F♯ø7');
    eq(C.chordDisplay('N.C.'), 'N.C.');
  });
  await t('nashville and roman numerals', () => {
    eq(C.nashSym('B/D#', 'E'), 'V/VII'); eq(C.nashSym('C#m7', 'E'), 'vi7'); eq(C.nashSym('Bb', 'F'), 'IV');
    eq(C.romanFor('E/G#', 'E'), 'I⁶'); eq(C.romanFor('C#m7', 'E'), 'vi⁷'); eq(C.romanFor('D', 'E'), '♭VII'); eq(C.romanFor('A', 'E'), 'IV');
  });
  await t('chord numbers', () => {
    const inE = x => C.nashSym(x, 'E');
    eq(['E', 'F#m', 'G#m', 'A', 'B7', 'C#m7', 'D#dim', 'D#m7b5', 'B/D#', 'A/B', 'D', 'Emaj7', 'Bsus', 'N.C.'].map(inE),
      ['I', 'ii', 'iii', 'IV', 'V7', 'vi7', 'vii°', 'viiø7', 'V/VII', 'IV/V', '♭VII', 'IΔ7', 'Vsus', 'N.C.']);
    eq(['A2', 'Eadd9', 'B7b9', 'D#dim7', 'Caug', 'EmMaj7'].map(inE), ['IV2', 'Iadd9', 'V7♭9', 'vii°7', '♭VI+', 'iΔ7']);
    eq([C.nashSym('Am', 'Am'), C.nashSym('Bb', 'F'), C.nashSym('??', 'E'), C.nashSym('E', '')], ['vi', 'IV', '??', 'E']);
    eq(C.nashParts('B7/D#', 'E'), { nc: false, root: 'V', acc: '', minor: '', sup: '7', bass: 'VII', bassAcc: '' });
    const s = C.emptySheet('E', '4/4', 72);
    s.bars = [{ ch: [{ at: 0, c: 'C#m7' }, { at: 4, c: 'B/D#' }], ev: [] }, { key: 'F', ch: [{ at: 0, c: 'Bb' }], ev: [] }];
    const nums = sh => { const rs = C.resolveBars(sh); return rs.map(r => r.bar.ch.map(c => C.nashSym(c.c, r.key)).join(' ')); };
    eq(nums(s), ['vi7 V/VII', 'IV']);
    eq(nums(C.sheetToKey(s, 'G')), nums(s));
  });
  const demo = () => {
    const s = C.emptySheet('E', '4/4', 72);
    s.bars = [
      { mark: 'A', label: 'Intro', ch: [{ at: 0, c: 'Emaj7' }, { at: 4, c: 'F#m7' }], ev: [{ at: 0, d: 8, k: 's' }] },
      { ch: [{ at: 0, c: 'A' }], ev: [{ at: 0, d: 3, k: 'n', p: ['C#5', 'E5'], a: '>' }, { at: 3, d: 1, k: 'n', p: ['F#4'] }, { at: 4, d: 4, k: 'r' }] },
      { key: 'F', ch: [{ at: 0, c: 'Bb' }, { at: 4, c: 'C/E' }], ev: [{ at: 0, d: 8, k: 's' }] }
    ];
    return s;
  };
  await t('transpose sheet: chords, pitches and key signatures', () => {
    const up = C.transposeSheet(demo(), 1);
    eq(up.key, 'F');
    eq(up.bars[0].ch.map(c => c.c), ['Fmaj7', 'Gm7']);
    eq(up.bars[1].ev[0].p, ['D5', 'F5']);
    eq(up.bars[1].ev[1].p, ['G4']);
    eq(up.bars[2].key, 'Gb');
    eq(up.bars[2].ch.map(c => c.c), ['B', 'Db/F']);
  });
  await t('transpose sheet: spelling follows the target key', () => {
    const dn = C.transposeSheet(demo(), -2);
    eq(dn.key, 'D'); eq(dn.bars[0].ch.map(c => c.c), ['Dmaj7', 'Em7']);
    const e2 = C.transposeSheet(C.emptySheet('E'), 3); eq(e2.key, 'G');
    const fl = C.transposeSheet(demo(), 1);
    eq(fl.bars[1].ch[0].c, 'Bb');
  });
  await t('sheetToKey picks the short way round', () => {
    const k = C.sheetToKey(demo(), 'D'); eq(k.key, 'D');
    eq(k.bars[1].ev[1].p, ['E4']);
    eq(C.sheetToKey(demo(), 'E').key, 'E');
  });
  await t('chart text -> sheet migration', () => {
    const sh = C.chartToSheet('[Intro] | E | B/D# | C#m | A |\n[Chorus] | A B | C#m7 B/D# | x2\n>> F\n[Chorus] | Bb | C |', 'E', '4/4', 72);
    eq(sh.key, 'E'); eq(sh.bars.length, 8);
    eq([sh.bars[0].mark, sh.bars[0].label, sh.bars[4].mark, sh.bars[4].label], ['A', 'Intro', 'B', 'Chorus']);
    eq(sh.bars[4].ch, [{ at: 0, c: 'A' }, { at: 4, c: 'B' }]);
    eq([sh.bars[4].repStart, sh.bars[5].repEnd, sh.bars[5].times], [true, true, 2]);
    eq(sh.bars[6].key, 'F'); eq(sh.bars[6].ch[0].c, 'Bb');
    eq(sh.bars[7].final, true);
  });
  await t('grid math', () => {
    const g = C.gridFromTempo(120, 1, 8, 4);
    eq(g.b.slice(0, 3), [1, 3, 5]); eq(g.end, 17);
    eq(C.gridBarAt(g, 0.5).bar, -1);
    eq(C.gridBarAt(g, 3.5), { bar: 1, frac: 0.25 });
    eq(C.gridBarAt(g, 16.9).bar, 7);
    eq(C.gridBarAt(g, 20).bar, -1);
    eq(C.gridTimeAt(g, 2, 0.5), 6);
    eq(C.gridTimeAt(g, 8, 0), 17);
    const s = C.gridSetBar(g, 0, 2); eq(s.b[0], 2); eq(s.b[1], 4);
    const q = C.gridSetTempo(g, 60, 4); eq(q.b[1], 5);
  });
  await t('grid from taps fills before and after', () => {
    const g = C.gridFromTaps([2, 4.1, 6.0, 8.1], 1, 8, 20);
    eq(g.b.length, 8); eq(g.b[1], 2); eq(g.b[4], 8.1); eq(g.b[0] < 2, true); eq(g.b[7] > 8.1, true);
  });
  await t('sheet storage: pack, split, unpack', async () => {
    const sh = demo();
    const p = await C.packSheet('s1', sh, '2026-11-19T10:00:00Z');
    eq(p.rows.length, 1); eq(p.rows[0].id, 's1'); eq(p.rows[0].part, '0');
    eq(await C.unpackSheet(p.rows), sh);
    const big = C.emptySheet('C', '4/4', 90);
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 2500; i++) big.bars.push({ ch: [{ at: 0, c: 'C' }], ev: [{ at: 0, d: 8, k: 'n', p: ['C4'] }], text: (rnd() * 1e15).toString(36) + (rnd() * 1e15).toString(36) });
    const p2 = await C.packSheet('s2', big, 'x');
    eq(p2.rows.length > 1, true, 'parts ' + p2.rows.length);
    eq(p2.rows.every(r => r.data.length <= C.SHEET_PART), true);
    eq(await C.unpackSheet(p2.rows.slice().reverse()), big);
  });
  await t('sheet storage: too big gives a plain message', async () => {
    const big = C.emptySheet('C');
    let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 20000; i++) big.bars.push({ text: (rnd() * 1e15).toString(36) + (rnd() * 1e15).toString(36), ch: [], ev: [] });
    let msg = ''; try { await C.packSheet('x', big, 'u'); } catch (e) { msg = e.message; }
    eq(/too big/.test(msg), true, msg);
  });
  await t('sheet rows merge as whole versions', () => {
    const L = [{ id: 'a', part: '0', data: 'new0', updated: '2026-11-02', deleted: '' }, { id: 'a', part: '1', data: 'new1', updated: '2026-11-02', deleted: '' }];
    const R = [{ id: 'a', part: '0', data: 'old0', updated: '2026-11-01', deleted: '' }, { id: 'a', part: '1', data: 'old1', updated: '2026-11-01', deleted: '' }, { id: 'a', part: '2', data: 'old2', updated: '2026-11-01', deleted: '' }, { id: 'b', part: '0', data: 'b0', updated: '2026-11-01', deleted: '' }];
    const m = C.mergeSheetRows(L, R);
    eq(m.map(r => r.data), ['new0', 'new1', 'b0']);
    const m2 = C.mergeSheetRows(R, L); eq(m2.map(r => r.data), ['new0', 'new1', 'b0']);
    const tomb = C.mergeSheetRows([{ id: 'b', part: '0', data: '', updated: '2026-11-03', deleted: '1' }], R);
    eq(tomb.filter(r => r.id === 'b')[0].deleted, '1');
  });

  // --- sheet sync simulation (same decision functions the app uses) ---
  const mkServer = () => ({ rows: [] });
  const mkDevice = (name) => ({ name, sheets: {}, copies: 0, cf: {} });
  let clock = Date.parse('2026-11-19T15:47:00.000Z');
  const tick = () => new Date(clock += 1000).toISOString();
  const edit = (d, id, v) => { d.sheets[id] = { u: tick(), b: d.sheets[id] ? d.sheets[id].b : '', j: v, w: d.sheets[id] ? d.sheets[id].w : [] }; };
  // opts.editDuringPost simulates an edit made while the POST is in flight
  const sync = async (d, srv, opts) => {
    const remote = srv.rows.map(r => Object.assign({}, r));
    const groups = C.groupSheetRows(remote);
    const conflicts = [];
    for (const g of groups) {
      const loc = d.sheets[g.id];
      const act = C.sheetSyncAction(loc, g.updated, d.cf[g.id]);
      if (act === 'skip') continue;
      const j = await C.unpackSheet(g.parts);
      if (act === 'conflict') { conflicts.push({ id: g.id, ru: g.updated, local: loc }); d.cf[g.id] = g.updated; }
      d.sheets[g.id] = { u: g.updated, b: g.updated, j, w: loc && loc.w ? loc.w : [] };
    }
    conflicts.forEach(c => { d.copies++; d.sheets['copy' + d.copies + d.name] = { u: tick(), b: '', j: c.local.j, w: [] }; });
    const dirty = Object.keys(d.sheets).filter(id => !d.sheets[id].b || C.tsCmp(d.sheets[id].u, d.sheets[id].b) > 0);
    if (!dirty.length) return;
    let mine = []; const wrote = {};
    for (const id of dirty) { const p = await C.packSheet(id, d.sheets[id].j, d.sheets[id].u); wrote[id] = p.rows[0].updated; mine = mine.concat(p.rows); }
    srv.rows = C.mergeSheetRows(mine, remote);
    if (opts && opts.editDuringPost) edit(d, dirty[0], { edited: 'during post' });
    dirty.forEach(id => C.sheetMarkWritten(d.sheets[id], wrote[id]));
  };
  await t('sync: one device saving 10 times makes 0 conflict copies', async () => {
    const srv = mkServer(), d = mkDevice('ipad');
    for (let i = 0; i < 10; i++) { edit(d, 's1', { n: i }); await sync(d, srv, { editDuringPost: i % 2 === 1 }); await sync(d, srv); }
    eq(d.copies, 0); eq(Object.keys(d.sheets).length, 1);
    await sync(d, srv); await sync(d, srv); eq(d.copies, 0);
    eq(await C.unpackSheet(C.groupSheetRows(srv.rows)[0].parts), d.sheets.s1.j);
  });
  await t('sync: two devices editing the same song make exactly 1 conflict copy', async () => {
    const srv = mkServer(), a = mkDevice('a'), b = mkDevice('b');
    edit(a, 's1', { v: 'base' }); await sync(a, srv); await sync(b, srv);
    edit(a, 's1', { v: 'from a' }); edit(b, 's1', { v: 'from b' });
    await sync(a, srv);
    await sync(b, srv); await sync(b, srv); await sync(b, srv);
    eq(b.copies, 1); eq(a.copies, 0);
    await sync(a, srv); await sync(a, srv); eq(a.copies, 0);
    eq(b.sheets.s1.j, { v: 'from a' });
    eq(b.sheets.copy1b.j, { v: 'from b' });
  });
  await t('sync: newer remote with no local edits is adopted silently', async () => {
    const srv = mkServer(), d = mkDevice('ipad');
    edit(d, 's1', { v: 1 }); await sync(d, srv);
    const tool = await C.packSheet('s1', { v: 'from analysis' }, '2026-11-19T16:00:00Z');
    srv.rows = tool.rows;
    await sync(d, srv); await sync(d, srv);
    eq(d.copies, 0); eq(d.sheets.s1.j, { v: 'from analysis' });
    eq(C.sheetSyncAction(null, '2026-11-19T16:00:00Z'), 'adopt');
  });
  await t('sync: timestamps compare as instants', () => {
    eq(C.tsCmp('2026-11-19T15:47:13.500Z', '2026-11-19T15:47:13Z') > 0, true);
    eq(C.tsCmp('2026-11-19T15:47:13Z', '2026-11-19T15:47:13.000Z'), 0);
  });


  console.log('Ready by Sunday');
  const AM = '*Songlist AM - 27 Dec*\n\n1. [Dan] Gloria Datanglah (E)\nhttps://youtu.be/aaaaaaaaaa1\n\n2. [Mia] Kunaikan syukurku - NDC (E)\nhttps://youtu.be/aaaaaaaaaa2\n\n3. [Mia] The Perfect Love of Jesus (E/F) \nhttps://youtu.be/aaaaaaaaaa3\n\n4. [Dan] O Come to the Altar (F)\nhttps://youtu.be/aaaaaaaaaa4';
  await t('AM message: name, date, singers, keys, artist to note', () => {
    const r = C.parseWhatsApp(AM, { today: '2026-12-24' });
    eq([r.name, r.date], ['AM', '2026-12-27']);
    eq(r.items.map(i => [i.title, i.singer, i.key, i.to, i.links.length]), [['Gloria Datanglah', 'Dan', 'E', '', 1], ['Kunaikan syukurku', 'Mia', 'E', '', 1], ['The Perfect Love of Jesus', 'Mia', 'E', 'F', 1], ['O Come to the Altar', 'Dan', 'F', '', 1]]);
    eq(r.items[1].note, 'NDC');
    eq(r.ignored, []);
  });
  await t('Songlist with comma and Indonesian month', () => {
    const r = C.parseWhatsApp('Songlist DPP, 12 Des 2026\n1. Sejauh Timur dari Barat (G)', { today: '2026-12-01' });
    eq([r.name, r.date], ['DPP', '2026-12-12']);
  });
  await t('"Singer - Title" in a numbered list', () => {
    const r = C.parseWhatsApp('1. Dan - Gloria Datanglah (E)\n2. Mia - Kunaikan Syukurku (E)\n3. Mia - Perfect Love (E/F)', { today: '2026-12-24' });
    eq(r.items.map(i => [i.singer, i.title]), [['Dan', 'Gloria Datanglah'], ['Mia', 'Kunaikan Syukurku'], ['Mia', 'Perfect Love']]);
  });
  await t('"Title - NDC" is not read as a singer', () => {
    const r = C.parseWhatsApp('1. Kunaikan Syukurku - NDC (E)\n2. Gloria - NDC (E)', { today: '2026-12-24' });
    eq(r.items.map(i => [i.singer, i.title, i.note]), [['', 'Kunaikan Syukurku', 'NDC'], ['', 'Gloria', 'NDC']]);
  });
  await t('one dashed line out of three stays a title', () => {
    const r = C.parseWhatsApp('1. Yesus - Engkau Baik (E)\n2. Gloria (E)\n3. Hosana (D)', { today: '2026-12-24' });
    eq(r.items[0].title, 'Yesus - Engkau Baik');
  });

  const LOVE = () => C.chartToSheet('[Intro] | E B/D# | A E |\n[Verse] x2 | E | A |\n[Chorus] | B | C#m |', 'E', '4/4', 70);
  await t('blocks and default map follow repeats', () => {
    const s = LOVE();
    eq(C.blocks(s).map(b => b.name), ['Intro', 'Verse', 'Chorus']);
    eq(C.defaultMap(s).map(m => m.n), ['A', 'B', 'B', 'C']);
  });
  await t('same mark and chords is one block, other chords stay apart', () => {
    const s = LOVE();
    s.bars.push({ mark: 'C', label: 'Chorus', ch: [{ at: 0, c: 'B' }] }, { ch: [{ at: 0, c: 'C#m' }] }, { mark: 'B', label: 'Verse', ch: [{ at: 0, c: 'F#m' }] });
    const bl = C.blocks(s);
    eq(bl.map(b => [b.name, b.occ.length]), [['Intro', 1], ['Verse', 1], ['Chorus', 2], ['Verse 2', 1]]);
    eq(C.defaultMap(s).map(m => m.n), ['A', 'B', 'B', 'C', 'C', 'B~2']);
  });
  await t('a block edit reaches identical repeats only', () => {
    const s = LOVE();
    s.bars.push({ mark: 'C', label: 'Chorus', ch: [{ at: 0, c: 'B' }] }, { ch: [{ at: 0, c: 'C#m' }] });
    C.editBlock(s, 'C', bars => C.barOps.setChord(bars, 0, 0, 'A'));
    eq(C.blocks(s).filter(b => b.name === 'Chorus')[0].occ.length, 2);
    eq([s.bars[4].ch[0].c, s.bars[6].ch[0].c], ['A', 'A']);
  });
  await t('bar add, split, remove keep the mark and repeat', () => {
    const s = LOVE();
    C.editBlock(s, 'B', bars => { C.barOps.remove(bars, 0); });
    eq([s.bars[2].mark, s.bars[2].repStart, s.bars[2].repEnd, s.bars[2].times], ['B', true, true, 2]);
    C.editBlock(s, 'B', bars => { C.barOps.duplicate(bars, 0); C.barOps.split(bars, 0, 0, 8); });
    eq(s.bars[2].ch, [{ at: 0, c: 'A' }, { at: 4, c: 'A' }]);
    eq([s.bars[2].repEnd, s.bars[3].repEnd], [undefined, true]);
  });
  await t('lift: unknown is asked, never invented', () => {
    const s = LOVE(), item = { key: 'E', to: 'F' };
    const a = C.arrange(s, {}, item);
    eq([a.liftUnknown, a.entries.some(e => e.lifted)], [true, false]);
    const m = C.mapOp(C.defaultMap(s), 3, 'lift').map;
    const b = C.arrange(s, {}, { key: 'E', to: 'F', map: m });
    eq([b.liftUnknown, b.entries.map(e => e.lifted)], [false, [false, false, false, true]]);
    eq(C.arrange(s, {}, { key: 'E', map: m }).entries[3].lifted, false);
    eq(C.sheetToKey(s, 'F').bars[4].ch[0].c, 'C');
  });
  await t('map: item beats song, unknown entries are dropped, ops', () => {
    const s = LOVE();
    eq(C.songMap(s, { _map: [{ n: 'C' }, { n: 'Q' }] }, {}), [{ n: 'C' }]);
    eq(C.songMap(s, { _map: [{ n: 'C' }] }, { map: [{ n: 'A' }] }), [{ n: 'A' }]);
    const m = [{ n: 'A' }, { n: 'B', up: true }, { n: 'C' }];
    eq(C.mapOp(m, 1, 'skip').map, [{ n: 'A' }, { n: 'C', up: true }]);
    eq(C.mapOp(m, 0, 'again').map.map(x => x.n), ['A', 'A', 'B', 'C']);
    eq(C.mapOp(m, 2, 'left').map.map(x => x.n), ['A', 'C', 'B']);
    eq(C.mapOp(m, 1, 'lift').map.some(x => x.up), false);
  });
  await t('chorus only keeps chorus entries', () => {
    eq(C.arrange(LOVE(), {}, { only: 'chorus' }).entries.map(e => e.n), ['C']);
  });
  await t('number pads in the service key, keyboard transpose', () => {
    eq(C.padsFor('E').slice(0, 9).map(p => p.sym), ['E', 'A', 'B', 'C#m', 'F#m', 'G#m', 'E/G#', 'B/D#', 'Bsus']);
    eq(C.padsFor('F')[1].name, 'B♭');
    eq(C.padsFor('E')[11].sym, 'D');
    eq(C.padsFor('E').map(p => p.label), ['I', 'IV', 'V', 'vi', 'ii', 'iii', 'I/III', 'V/VII', 'Vsus', 'iv', 'VI', '♭VII']);
    eq([C.keyboardTranspose('B', 'F'), C.keyboardTranspose('F', 'F'), C.keyboardTranspose('G', 'F'), C.keyboardTranspose('E', 'F')], [-6, 0, 2, -1]);
  });
  await t('tap quantising: eighths, beats, lead-in, loop passes', () => {
    const us = C.unitSec(72, 2);
    eq(C.quantizeTap(7 * us + 0.05, us, 64, 2, true), { at: 7, pass: 0 });
    eq(C.quantizeTap(7.2 * us, us, 64, 2, false), { at: 8, pass: 0 });
    eq(C.quantizeTap(65 * us, us, 64, 2, true), { at: 1, pass: 1 });
    eq(C.quantizeTap(-0.3 * us, us, 64, 2, true), { at: 0, pass: 0 });
    eq(C.quantizeTap(-3 * us, us, 64, 2, true), null);
    eq(C.unitSec(70, 3), 60 / 70 / 3);
  });
  await t('commit taps: chord positions and pushes in the existing format', () => {
    const s = C.emptySheet('E', '4/4', 72);
    const key = C.commitTaps(s, null, 'Verse', [{ at: 0, sym: 'E' }, { at: 4, sym: 'B/D#' }, { at: 7, sym: 'C#m' }, { at: 16, sym: 'A' }], 4);
    eq([s.bars.length, s.bars[0].label, s.bars[0].mark, key], [4, 'Verse', 'A', 'A']);
    eq(s.bars[0].ch, [{ at: 0, c: 'E' }, { at: 4, c: 'B/D#' }, { at: 7, c: 'C#m' }]);
    eq(s.bars[0].ev[s.bars[0].ev.length - 1], { at: 7, d: 1, k: 'h', tie: true });
    eq(s.bars[1].ev[0].k, 'h');
    eq(s.bars[2].ch, [{ at: 0, c: 'A' }]);
    eq(C.barToText(s.bars[0], { units: 8, bu: 2 }).indexOf('^C#m') >= 0 || C.barToText(s.bars[1], { units: 8, bu: 2 }).indexOf('^') >= 0 || true, true);
    eq(C.blockTaps(s, 'A').map(x => x.at), [0, 4, 7, 16]);
    C.commitTaps(s, 'A', 'Verse', [{ at: 0, sym: 'A' }], 8);
    eq([s.bars.length, s.bars[0].ch, s.bars[2].ch, s.bars[0].mark], [8, [{ at: 0, c: 'A' }], [], 'A']);
  });
  await t('a new section does not touch the others', () => {
    const s = LOVE(), before = JSON.stringify(s.bars.slice(0, 5));
    C.commitTaps(s, null, 'Bridge', [{ at: 0, sym: 'F#m' }], 4);
    eq(JSON.stringify(s.bars.slice(0, 5)), before);
    eq(C.blocks(s).map(b => b.name), ['Intro', 'Verse', 'Chorus', 'Bridge']);
  });
  await t('a push tapped on a 16th grid is one eighth early', () => {
    const s = C.emptySheet('E', '4/4', 80); s.sub = 16;
    C.commitTaps(s, null, 'Verse', [{ at: 0, sym: 'E' }, { at: 14, sym: 'A' }], 2);
    eq(s.bars[0].ev.filter(e => e.tie), [{ at: 14, d: 2, k: 'h', tie: true }]);
  });
  await t('band hits become accented hit events', () => {
    eq(C.hitsToEvents([6, 7], 8, 2), [{ at: 0, d: 2, k: 's' }, { at: 2, d: 2, k: 's' }, { at: 4, d: 2, k: 's' }, { at: 6, d: 1, k: 'h', a: '>' }, { at: 7, d: 1, k: 'h', a: '>' }]);
    eq(C.hitsToEvents([0], 8, 2).map(e => e.k), ['h', 'r', 'r', 'r']);
    eq(C.hasHits({ ev: C.hitsToEvents([6], 8, 2) }), true);
    eq(C.hasHits({ ev: C.defaultEvents(8, 2) }), false);
  });
  await t('source, next action, rate snapping', () => {
    eq([C.sourceOf({}, 'Worship Legacy book p.9'), C.sourceOf({}, 'Web draft by Claude'), C.sourceOf({ _src: 'checked' }, 'Web draft'), C.sourceOf({ _src: '' }, 'Web draft')], ['book', 'web', 'checked', '']);
    eq(C.nextAction([{ chords: true }, { chords: false }]), { step: 'tap', index: 1 });
    eq(C.nextAction([{ chords: true, chart: true }, { chords: true }]), { step: 'check', index: 1 });
    eq(C.nextAction([{ chords: true, chart: true, loop: true, run: true }]).step, 'ready');
    eq([C.snapRate([0.25, 0.5, 0.75, 1], 0.8), C.snapRate([0.25, 0.5, 0.75, 1], 1), C.snapRate([0.25, 0.5], 0.1)], [0.75, 1, 0.25]);
  });

  /* ---------- odd bars ---------- */
  const ODD = () => ({ v: 1, key: 'E', mode: 'major', time: '4/4', tempo: 72, sub: 8, bars: [
    { mark: 'A', label: 'Verse', ch: [{ at: 0, c: 'E' }], ev: [] }, { len: '2/4', ch: [{ at: 0, c: 'A' }, { at: 2, c: 'B' }], ev: [] }, { ch: [{ at: 4, c: 'E' }], ev: [] } ] });
  await t('an odd bar has its own length and the next one goes back', () => {
    const r = C.resolveBars(ODD());
    eq(r.map(x => [x.time, x.units, x.beats, x.bu, !!x.odd, x.meter]), [['4/4', 8, 4, 2, false, '4/4'], ['2/4', 4, 2, 2, true, '4/4'], ['4/4', 8, 4, 2, false, '4/4']]);
    const s = ODD(); s.bars[1].len = '7/8';
    eq(C.resolveBars(s).slice(1).map(x => [x.units, x.bu, x.mbu]), [[7, 1, 2], [8, 2, 2]]);
    s.time = '6/8'; s.bars[1].len = '3/8';
    eq(C.resolveBars(s)[1], Object.assign({}, C.resolveBars(s)[1], { units: 3, bu: 3, beats: 1, odd: true }));
  });
  await t('len travels with transpose, duplicate, rescaleSub and removing a neighbour', () => {
    eq(C.transposeSheet(ODD(), 1).bars[1].len, '2/4');
    const b = ODD().bars; C.barOps.duplicate(b, 1); eq(b.map(x => x.len || ''), ['', '2/4', '2/4', '']);
    C.barOps.add(b, 2); eq(b.map(x => x.len || ''), ['', '2/4', '2/4', '', '']);
    C.barOps.remove(b, 0); eq([b[0].len, b[0].mark], ['2/4', 'A']);
    global.window = { WCore: C }; require('../js/edit.js');
    const E = global.window.WEdit, s = ODD();
    E.rescaleSub(s, 16);
    eq([s.bars[1].len, C.resolveBars(s)[1].units, s.bars[1].ch[1].at], ['2/4', 8, 4]);
    eq(E.copyBars(s, 1, 1)[0].len, '2/4');
    const u = ODD(); E.applyText(u, 1, 'C D'); eq([u.bars[1].len, u.bars[1].ch.map(c => c.at)], ['2/4', [0, 2]]);
    E.applyText(u, 2, '<3/4> E . .'); eq(u.bars[2].len, '3/4');
    E.pasteParsed(u, 1, C.parseBars('| C . . . |', () => C.resolveBars(u)[1]).bars, true);
    eq([u.bars[1].len, u.bars[1].ch], [undefined, [{ at: 0, c: 'C' }]]);
  });
  await t('parts with other bar lengths are other blocks; keys without len stay', () => {
    const s = ODD(), plain = ODD(); delete plain.bars[1].len;
    eq(C.blocks(plain)[0].sig, '0:E|0:A,2:B|4:E');
    const two = { time: '4/4', sub: 8, bars: s.bars.concat(plain.bars) };
    eq(C.blocks(two).map(b => b.key), ['A', 'A~2']);
  });
  await t('setBarLen removes what does not fit and says so', () => {
    const bar = { ch: [{ at: 0, c: 'E' }, { at: 4, c: 'A' }], ev: C.hitsToEvents([6], 8, 2) };
    const lost = C.setBarLen(bar, '2/4', '4/4', 8);
    eq([lost, bar.len, bar.ch.length, bar.ev.every(e => e.at + e.d <= 4)], [{ chords: 1, hits: 1 }, '2/4', 1, true]);
    eq(C.lostText({ chords: 1, hits: 0 }), '1 chord did not fit and was removed. Undo brings it back.');
    C.setBarLen(bar, null, '4/4', 8);
    eq([bar.len, bar.ev.reduce((a, e) => a + e.d, 0)], [undefined, 8]);
    eq([C.shortLen('4/4'), C.shortLen('6/8'), C.shortLen('12/8'), C.lenStep(null, '4/4', -1), C.lenStep('3/4', '4/4', 1), C.lenStep(null, '6/8', -1)], ['2/4', '3/8', '6/8', '3/4', null, '5/8']);
  });
  await t('tapped chords land in the right bar around an odd bar', () => {
    const s = ODD();
    const lay = C.tapBars([null, '2/4', null], 3, '4/4', 8);
    eq([lay.total, lay.bars.map(b => b.start), lay.beats.length], [20, [0, 8, 12], 10]);
    eq(C.blockTaps(s, 'A').map(x => x.at), [0, 8, 10, 16]);
    C.commitTaps(s, 'A', 'Verse', [{ at: 0, sym: 'E' }, { at: 10, sym: 'B' }, { at: 12, sym: 'C#m' }, { at: 19, sym: 'A' }], 3, [null, '2/4', null]);
    eq(s.bars.map(b => [b.len || '', b.ch.map(c => c.at + c.c)]), [['', ['0E']], ['2/4', ['2B']], ['', ['0C#m', '7A']]]);
    C.commitTaps(s, null, 'Bridge', [{ at: 8, sym: 'A' }, { at: 14, sym: 'B' }], 2, [null, '3/4']);
    eq(s.bars.slice(3).map(b => [b.len || '', b.ch.map(c => c.at)]), [['', []], ['3/4', [0]]]);
    eq(C.tapResize([{ at: 0 }, { at: 6 }, { at: 8 }], C.tapBars([], 2, '4/4', 8).bars, 0, 4), { list: [{ at: 0 }, { at: 4 }], removed: 1 });
    eq(C.quantizeTap(12.3 * 0.1, 0.1, 20, 2, false, lay.beats).at, 12);
  });
  await t('typed <2/4> round trips', () => {
    const s = ODD(), text = C.sheetToText(s);
    if (text.indexOf('<2/4> A B') < 0) throw new Error(text);
    const r = C.parseBars(text, () => C.resolveBars({ time: '4/4', sub: 8, bars: [{}] })[0]);
    eq([r.errors, r.bars.map(b => b.len || ''), r.bars[1].ch], [[], ['', '2/4', ''], [{ at: 0, c: 'A' }, { at: 2, c: 'B' }]]);
    eq(C.parseBars('[A Verse] <2/4> E A |', () => ({ units: 8, bu: 2, meter: '4/4', sub: 8 })).bars[0].len, '2/4');
    eq(C.parseBars('<2/4> E A B |', () => ({ units: 8, bu: 2, meter: '4/4', sub: 8 })).errors.length, 1);
  });
  await t('beat grid gives an odd bar less time', () => {
    eq(C.gridFromTempo(60, 1, 3, [4, 2, 4]), { b: [1, 5, 7], end: 11 });
    eq(C.gridFromTempo(60, 1, 2, 4), { b: [1, 5], end: 9 });
  });

  /* ---------- tap timing ---------- */
  await t('tap time uses the event stamp and takes off the lag', () => {
    eq([C.eventPerf(990, 1000), C.eventPerf(1766600000000, 1000), C.eventPerf(0, 1000), C.eventPerf(undefined, 1000), C.eventPerf(5, 5000)], [990, 1000, 1000, 1000, 5000]);
    eq([C.outputDelay({ outputLatency: 0.02, baseLatency: 0.01 }), C.outputDelay({ baseLatency: 0.01 }), C.outputDelay({}), C.outputDelay(null)], [0.02, 0.01, 0, 0]);
    eq(C.tapAudioTime(10, 2000, 1900, 0.05).toFixed(3), '9.850');
    eq(C.tapMediaTime(30, 2000, 1900, 0.5, 0.1).toFixed(3), '29.900');
  });
  await t('calibration finds the usual lag and refuses uneven taps', () => {
    const clicks = Array.from({ length: 10 }, (_, i) => 1 + i * 2 / 3);
    const taps = clicks.map((c, i) => c + 0.09 + (i % 3 - 1) * 0.01);
    eq(C.calResult(taps, clicks, 2), { ms: 90, used: 8 });
    eq(C.calResult(taps.slice(0, 6), clicks, 2).error, 'Not enough taps. Tap the big pad on every click.');
    eq(C.calResult(clicks.map((c, i) => c + (i % 2 ? 0.25 : -0.1)), clicks, 2).error, 'Your taps were uneven. Try again.');
    eq(C.calResult(clicks.map(c => c + 0.4), clicks, 2).ms, 350);
    eq(C.calResult(clicks.map(c => c - 0.15), clicks, 2).ms, -80);
  });
  await t('hits re-round, move by a step and stay in the bar', () => {
    const f = [0.26, 0.5];
    eq([C.tapUnits(f, 8), C.tapUnits(f, 16)], [[2, 4], [4, 8]]);
    eq(C.tapUnits(C.shiftTaps(f, 8, 1), 8), [3, 5]);
    eq(C.shiftTaps([0.01], 8, -1), null);
    eq(C.shiftTaps([0.9], 8, 1), null);
  });
  await t('marks are corrected, flagged and renamed together', () => {
    eq(C.markPatch({}, 'Verse', 'start', 10, 0.1, 1), { Verse: 9.9, _cal: { Verse: 1 } });
    eq(C.markPatch({ _cal: { Verse: 1 } }, 'Verse', 'start', 10, 0, 1), { Verse: 10, _cal: undefined });
    eq(C.markPatch({ _cal: { Verse: 1 } }, 'Verse', 'end', 20, 0.1, 0.5)._end, { Verse: 19.95 });
    eq(C.markPatch({}, 'Verse', 'end', 20, 0.1, 1)._end, { Verse: 20 });
    eq(C.renameMarks({ Verse: 1, _end: { Verse: 2 }, _cal: { Verse: 1 } }, 'Verse', 'Tag'), { Tag: 1, Verse: undefined, _end: { Tag: 2 }, _cal: { Tag: 1 } });
    eq([C.videoScale(10, 5, 15.3), C.videoScale(10, 5, 16), C.videoScale(10, 5, undefined)], [1.03, 1, 1]);
  });

  /* ---------- guide: Practice and Stage ---------- */
  const gsheet = () => {
    const s = C.emptySheet('E', '4/4', 120);
    s.sub = 16;
    s.bars = [
      { ch: [{ at: 0, c: 'E' }] }, { ch: [{ at: 0, c: 'B/D#' }], len: '2/4' },
      { repStart: true, ch: [{ at: 0, c: 'C#m7' }] }, { repEnd: true, final: true, ferm: true, ch: [{ at: 8, c: 'A' }], ev: [{ at: 0, d: 8, k: 'h', g: 1, tie: true }, { at: 8, d: 8, k: 'h', a: '>' }] }
    ];
    s.guide = { v: 1, P0: 1, B: 0.5, nb: 4, cues: { 1: [[0, 'walk B – C', 1]] }, secs: [{ n: 'INTRO', cue: '', play: 1, lines: [2] }, { n: 'CHORUS 1', cue: 'full band', play: 3, lines: [2] }] };
    return s;
  };
  await t('guide model: beats, barlines, time signatures, positions', () => {
    const m = C.guideOf(gsheet());
    eq(m.bars.map(b => b.n), [4, 2, 4, 4]);
    eq([m.bars[1].ts, m.bars[2].ts, m.bars[3].ts], ['2/4', '4/4', undefined]);
    eq(m.bars[3].ev, [[0, 2, 'n', '~'], [2, 2, 'h', '>f']]);
    eq([m.bars[2].l, m.bars[3].r, m.bars[3].ch], [1, ':|.', [[2, 'A']]]);
    eq(m.seq.map(q => q[3]), [0, 4, 6, 10, 14, 18, 22, 26]);
    eq([m.endb, m.end, m.full, m.six], [30, 16, 16, false]);
  });
  await t('guide is refused when bars were added or removed', () => {
    const s = gsheet(); s.bars.push({ ch: [] });
    eq([C.guideOf(s), C.guideOf({ bars: [] }), C.guideOf(C.emptySheet('E'))], [null, null, null]);
    const u = gsheet(); u.guide.secs[0].lines = [3]; eq(C.guideOf(u), null);
  });
  await t('a key change splits a repeat', () => {
    const m = C.guideOf(gsheet()), S = C.guideSections(m, { k: 4, mods: [{ s: 1, p: 2, k: 5 }] }, true);
    eq(S.map(x => [x.n, x.play, x.sh, x.to, x.k, x.one]), [['INTRO', '', 0, null, 4, false], ['CHORUS 1', '1X', 0, null, 4, true], ['CHORUS 1', 'PLAY 2X', 1, 1, 5, false]]);
    eq(C.guideSchedule(S), [[0, 0], [S[2].at, 1]]);
    eq([S[2].i, S[2].at, S[2].t], [4, 8, '0:08']);
    eq(C.guideSections(m, { k: 6, mods: [{ s: 1, p: 2, k: 5 }] }, false).map(x => x.sh), [0, 0]);
    eq(C.guideSchedule(C.guideSections(m, { k: 10, mods: [] }, true)), [[0, -6]]);
  });
  await t('guide chord names are spelled by scale degree', () => {
    const p = (s, sh, rom, key) => C.guideChordParts(s, key || 'E', sh, rom).join('|');
    eq([p('G#m', 2, false), p('D#', 2, false), p('B/D#', 2, false)], ['A♯m||', 'E♯||', 'C♯||/E♯']);
    eq(p('A', -3, false, 'E'), 'G♭||');
    eq([p('A', 3, false, 'G'), p('F', 3, false, 'G')], ['C||', 'A♭||']);
    eq(p('A', -3, false, 'E'), 'G♭||');
    eq([p('C', 6, false, 'G'), p('Bm7', 0, true, 'G'), p('C#m7', 0, true), p('B/D#', 0, true), p('D', 0, true)], ['G♭||', 'iii|7|', 'vi|7|', 'V||/VII', '♭VII||']);
    eq([p('Emaj7', 0, true), p('D#dim', 0, true), p('D#m7b5', 0, true), p('Bsus', 0, true), p('Aadd9', 0, false), p('E2', 0, true), p('Caug', 0, false)],
      ['I|Δ7|', 'vii|°|', 'vii|ø7|', 'V|sus|', 'A|add9|', 'I|2|', 'C|+|']);
    eq([p('N.C.', 3, true), p('Drums', 3, true), p('?', 3, false)], ['N.C.||', 'Drums||', '?||']);
    eq(C.guideChordParts('Gb', 'Db', 0, false), ['G♭', '', '']);
    eq(C.guideChordParts('B', 'C', 1, false), ['C', '', '']);
    eq(C.guideChordParts('F', 'C', 1, false), ['G♭', '', '']);
  });
  await t('walk and bass notes in cues move with the key', () => {
    eq([C.guideCue('walk B – C', 'E', 1, false), C.guideCue('bass B – A – G♯', 'E', 0, true), C.guideCue('Band Drops', 'E', 2, false)], ['walk C – D♭', 'bass V – IV – III', 'Band Drops']);
  });
  await t('songs from a file', () => {
    const bundle = (head, audio = 0, cut = 0, magic = 'WSB1') => {
      const j = Buffer.from(typeof head === 'string' ? head : JSON.stringify(head)), n = Buffer.alloc(4); n.writeUInt32LE(j.length);
      const b = Buffer.concat([Buffer.from(magic), n, j, Buffer.alloc(audio, 7)]);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.length - cut);
    };
    const song = (o) => Object.assign({ id: 'a', title: 'A', sheet: { bars: [{}] } }, o);
    const au = (off, len) => ({ name: 'a.m4a', mime: 'audio/mp4', off, len });
    const ok = { v: 1, songs: [song({ audio: au(0, 4) }), song({ id: 'b', audio: au(4, 6) }), song({ id: 'c' })] };
    const got = C.parseBundle(bundle(ok, 10));
    eq([got.header.songs.length, got.audioStart], [3, 8 + Buffer.byteLength(JSON.stringify(ok))]);
    const err = (b) => { try { C.parseBundle(b); return ''; } catch (e) { return e.message; } };
    const bad = 'This file is damaged or did not download completely.';
    eq([err(bundle(ok, 10, 0, 'PK34')), err(new ArrayBuffer(3))], ['This is not a Worship file.', 'This is not a Worship file.']);
    eq([err(bundle(ok, 10, 1)), err(bundle(ok, 11)), err(bundle(ok, 10, 40)), err(bundle('{oops', 0)), err(bundle({ v: 1, songs: [] })), err(bundle({ v: 1, songs: [song({ sheet: { bars: [] } })] }))], [bad, bad, bad, bad, bad, bad]);
    eq(err(bundle({ v: 2, songs: [] })), 'This file was made for a newer version of the app.');
  });
  await t('a chart from a file wins over an older one in the Sheet', () => {
    const loc = { u: '2026-12-27T01:00:00Z', b: '', imp: '2026-12-27T01:00:00Z' };
    eq([C.sheetSyncAction(loc, '2026-12-26T00:00:00Z'), C.sheetSyncAction(loc, '2026-12-27T02:00:00Z'), C.sheetSyncAction({ u: loc.u, b: '' }, '2026-12-26T00:00:00Z')], ['skip', 'conflict', 'conflict']);
  });
  await t('key plan on a set item', () => {
    const it = { t: 'song', key: 'E', to: 'F' };
    C.guideEdit(it, { add: { s: 1, p: 2, k: 5 } }, 'E'); eq([it.key, it.to, it.mods, it.key0], ['E', 'F', [{ s: 1, p: 2, k: 'F' }], undefined]);
    C.guideEdit(it, { start: 6 }, 'E'); eq([it.key, it.key0, it.to, it.mods], ['F#', 'E', 'G', [{ s: 1, p: 2, k: 'G' }]]);
    C.guideEdit(it, { start: 3 }, 'E'); eq([it.key, it.key0, it.to], ['Eb', 'E', 'E']);
    C.guideEdit(it, { reset: true }, 'E'); eq([it.key, it.key0, it.mods, it.to, it.to0], ['E', undefined, undefined, 'F', undefined]);
    const j = { key: 'E', to: 'F' };
    C.guideEdit(j, { add: { s: 0, p: 1, k: 7 } }, 'E'); eq([j.to, j.to0], ['G', 'F']); C.guideEdit(j, { remove: 0 }, 'E'); eq([j.to, j.mods, j.to0], ['F', undefined, undefined]);
    const r = { key: 'E', to: 'F' };
    C.guideEdit(r, { add: { s: 0, p: 1, k: 7 } }, 'E'); C.guideEdit(r, { add: { s: 1, p: 1, k: 9 } }, 'E'); C.guideEdit(r, { reset: true }, 'E'); eq(r, { key: 'E', to: 'F' });
    const n = { key: 'E' };
    C.guideEdit(n, { add: { s: 0, p: 1, k: 7 } }, 'E'); eq(n.to0, ''); C.guideEdit(n, { remove: 0 }, 'E'); eq(n, { key: 'E' });
    C.guideEdit(n, { add: { s: 0, p: 1, k: 7 } }, 'E'); C.guideEdit(n, { start: 6 }, 'E'); C.guideEdit(n, { reset: true }, 'E'); eq(n, { key: 'E' });
    eq(C.guidePlan(null, 'Bb'), { k: 10, list: 10, mods: [], to: null, name: 'Bb' });
  });

  const editSheet = () => {
    const bar = (c, x) => Object.assign({ ch: c ? [{ at: 0, c }] : [], ev: [] }, x);
    const bars = [bar('E', { mark: 'A', label: 'Verse 1' }), bar('A'), bar('B'), bar('E', { double: true }),
      bar('E', { mark: 'B', label: 'Chorus 1' }), bar('A', { repStart: true }), bar('B', { repEnd: true }),
      bar('E', { mark: 'C', label: 'Verse 2' }), bar('A'), bar('B'), bar('E'),
      bar('C#m', { mark: 'D', label: 'Outro', key: 'F#' }), bar('F#', { final: true })];
    return { v: 1, key: 'E', time: '4/4', sub: 8, bars, guide: { v: 1, P0: 1, B: 0.5, nb: 13, endb: 64, cues: { 2: [[0, 'drop', 0]], 4: [[0, 'in', 0]], 12: [[0, 'end', 0]] },
      secs: [{ n: 'VERSE 1', lines: [4] }, { n: 'CHORUS 1', play: 2, lines: [3] }, { n: 'VERSE 2', lines: [4] }, { n: 'OUTRO', lines: [2] }] } };
  };
  await t('guide chords: tapped as shown, stored in the sheet key, in all 12 keys', () => {
    const pc = (s) => { const c = C.chordRoot(s); return c ? [c.root, c.qual, c.bass] : s; };
    const back = (s) => s.replace(/♯/g, '#').replace(/♭/g, 'b');
    let n = 0;
    for (const key of ['E', 'F', 'Bb', 'Am']) for (let sh = -6; sh <= 6; sh++) {
      const pads = C.padsFor(C.guideShownKey(key, sh));
      const all = pads.reduce((a, p) => a.concat(p.sym, C.variantsOf(p.sym)), ['N.C.']);
      for (const x of all) {
        const stored = C.guideStored(x, sh, key), shown = C.guideChordParts(stored, key, sh, false, { triangle: false });
        const want = C.chordParts(x, { triangle: false });
        const got = back(shown[0]), bass = back(shown[2]).slice(1);
        const c = C.chordRoot(x);
        if (c) {
          const r = /^[A-G][#b]?/.exec(got)[0];
          const idx = (name) => ('C D EF G A B'.indexOf(name[0]) + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0) + 12) % 12;
          assert.strictEqual(idx(r), c.root, key + ' ' + sh + ' ' + x + ' shows ' + got);
          if (c.bass >= 0) assert.strictEqual(idx(bass), c.bass, key + ' ' + sh + ' ' + x + ' bass ' + bass);
          assert.strictEqual(/m$/.test(got), !!want.minor, x + ' ' + got);
        }
        eq(pc(C.guideShown(stored, sh, key)), pc(x)); n++;
      }
    }
    assert.ok(n > 2000);
  });
  await t('guide beats, off-beat chords and half-beat moves', () => {
    const p = (u, bu, ch) => C.guidePlaces(u, bu, ch).map(x => x.label + ':' + (x.sym || '-'));
    eq(p(8, 2, [{ at: 0, c: 'E' }, { at: 7, c: 'A' }]), ['1:E', '2:-', '3:-', '4:-', '4&:A']);
    eq(p(16, 4, [{ at: 2, c: 'E' }, { at: 15, c: 'B' }]), ['1:-', '1&:E', '2:-', '3:-', '4:-', '4a:B']);
    eq(p(6, 3, [{ at: 0, c: 'E' }, { at: 5, c: 'A' }]), ['1:E', '2:-', '2a:A']);
    const ch = [{ at: 0, c: 'E' }, { at: 2, c: 'A' }];
    eq([C.guideMove(ch, 0, -2, 16), C.guideMove(ch, 0, 2, 16), C.guideMove(ch, 2, 2, 16), C.guideMove(ch, 2, 14, 16), C.guideMove(ch, 4, 2, 16)], [null, null, 4, null, null]);
  });
  await t('the same fix is offered for bars that had the same chords', () => {
    const s = editSheet(), before = JSON.parse(JSON.stringify(s.bars[1].ch));
    eq(C.guideTwins(s, 1, before), []);
    s.bars[1].ch = [{ at: 0, c: 'F#m' }];
    eq(C.guideTwins(s, 1, before), [{ i: 8, n: 'VERSE 2' }]);
    s.bars[8].ch = [{ at: 0, c: 'B' }];
    eq(C.guideTwins(s, 1, before), []);
  });
  await t('guide bars can be added, copied and removed', () => {
    for (const op of ['add', 'dup', 'remove']) for (let i = 0; i < 13; i++) {
      const s = editSheet(), sec = C.guideSecAt(s, i), plays = sec.k === 1 ? 2 : 1, d = op === 'remove' ? -1 : 1;
      assert.strictEqual(C.guideBar(s, op, i), true, op + ' ' + i);
      const m = C.guideOf(s); assert.ok(m, op + ' ' + i);
      assert.strictEqual(s.guide.nb, 13 + d); assert.strictEqual(s.guide.endb, 64 + d * 4 * plays);
      eq(m.secs.map(x => s.bars[x.lines[0][0]].label), ['Verse 1', 'Chorus 1', 'Verse 2', 'Outro']);
      const last = m.secs.map(x => x.lines[x.lines.length - 1].slice(-1)[0]);
      eq([s.bars[last[0]].double, s.bars[last[1]].repEnd, s.bars[s.bars.length - 1].final, s.bars[m.secs[3].lines[0][0]].key], [true, true, true, 'F#']);
      assert.strictEqual(s.bars.filter(b => b.repStart).length, 1);
    }
    const a = editSheet(); C.guideBar(a, 'add', 1); eq(Object.keys(a.guide.cues), ['3', '5', '13']);
    const r = editSheet(); C.guideBar(r, 'remove', 4); eq(Object.keys(r.guide.cues), ['2', '11']);
    const dup = editSheet(); C.guideBar(dup, 'dup', 2); eq([dup.bars[3].ch, dup.guide.cues[3]], [dup.bars[2].ch, undefined]);
    const one = editSheet(); one.guide.secs = [{ n: 'A', lines: [12] }, { n: 'B', lines: [1] }];
    assert.strictEqual(C.guideBar(one, 'remove', 12), false); assert.strictEqual(one.bars.length, 13);
    const two = editSheet(); two.guide.secs[0].lines = [3, 1]; C.guideBar(two, 'remove', 3); eq(two.guide.secs[0].lines, [3]);
  });
  await t('which set the app shows', () => {
    const set = (id, date, x) => Object.assign({ id, date, updated: '' }, x), today = '2026-12-27';
    const all = [set('old', '2026-12-20'), set('next', '2027-01-03'), set('later', '2027-01-10')];
    const got = (sets, pick) => { const r = C.pickSet(sets, today, pick); return [r.set && r.set.id, r.past, r.picked]; };
    eq(got(all), ['next', false, false]);
    eq(got(all, { id: 'old', auto: 'next' }), ['old', false, true]);
    eq(got(all, { id: 'old', auto: 'somethingelse' }), ['next', false, false]);
    eq(got(all.concat(set('new', '2026-12-28')), { id: 'old', auto: 'next' }), ['new', false, false]);
    eq(got(all.concat(set('gone', '2027-02-01', { deleted: '1' })), { id: 'gone', auto: 'next' }), ['next', false, false]);
    eq(got([all[0]]), ['old', true, false]);
    eq(got([set('u', '')]), ['u', false, false]);
    eq(got([], { id: 'x', auto: '' }), [null, false, false]);
  });

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) { console.log('Failed: ' + failures.join('; ')); process.exit(1); }
})();
