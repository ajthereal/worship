/* Worship core: pure logic, no DOM. Works as a plain <script> and with require() in Node. */
(function (root) {
'use strict';

/* ---------- notes, keys ---------- */
var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
var FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
var NAT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
var FLAT_MAJOR_ROOTS = [5, 10, 3, 8, 1, 6]; // F Bb Eb Ab Db Gb

function mod12(n) { return ((n % 12) + 12) % 12; }

function noteIndex(name) {
  var m = /^([A-G])([#b]?)$/.exec(name);
  if (!m) return -1;
  return mod12(NAT[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0));
}

function noteName(pc, flats) { return (flats ? FLAT : SHARP)[mod12(pc)]; }

// "E", "F#m", "Bb", "C#min" -> {root, minor, acc}
function parseKey(s) {
  if (s == null) return null;
  var t = String(s).replace(/♯/g, '#').replace(/♭/g, 'b');
  var m = /^\s*([A-G])([#b]?)\s*(m|min|minor|maj|major|M)?\s*$/.exec(t);
  if (!m) return null;
  var root = noteIndex(m[1] + m[2]);
  return { root: root, minor: m[3] === 'm' || m[3] === 'min' || m[3] === 'minor', acc: m[2] };
}

function relMajorRoot(root, minor) { return minor ? mod12(root + 3) : root; }

function flatsForRoot(root, minor) {
  return FLAT_MAJOR_ROOTS.indexOf(relMajorRoot(root, minor)) >= 0;
}

// Spelling for a written key string: explicit accidental wins, else by the key's family.
function usesFlats(keyStr) {
  var k = parseKey(keyStr);
  if (!k) return false;
  if (k.acc === 'b') return true;
  if (k.acc === '#') return false;
  return flatsForRoot(k.root, k.minor);
}

function keyLabel(root, minor) { return noteName(root, flatsForRoot(root, minor)) + (minor ? 'm' : ''); }

function transposeKeyName(keyStr, semis) {
  var k = parseKey(keyStr);
  if (!k) return keyStr;
  var r = mod12(k.root + semis);
  return keyLabel(r, k.minor);
}

function semitoneShift(fromKey, toKey) {
  var a = parseKey(fromKey), b = parseKey(toKey);
  if (!a || !b) return 0;
  return mod12(b.root - a.root);
}

/* ---------- chords ---------- */
var QUAL = '(?:maj|min|dim|aug|sus|add|m|M|\\+|°|ø|-|\\d+|[#b]\\d+)*';
var CHORD_RE = new RegExp('^(\\^)?([A-G][#b]?)(' + QUAL + ')(?:\\/([A-G][#b]?))?(!)?$');

function parseChord(tok) {
  if (/^\^?N\.?C\.?!?$/i.test(tok)) return { nc: true, raw: tok };
  var m = CHORD_RE.exec(tok);
  if (!m) return null;
  return { push: !!m[1], root: noteIndex(m[2]), qual: m[3] || '', bass: m[4] ? noteIndex(m[4]) : -1, hit: !!m[5], raw: tok };
}

// A slash bass is a note of its own chord: E/G#, F#/A#, Cm/Eb, whatever the key.
var LETTERS = 'CDEFGAB', LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
var BASS_STEP = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6]; // letters above the root, by semitones above it
function bassSteps(iv, qual) {
  if (iv === 6 && /dim|°|ø|b5/.test(qual)) return 4;
  if (iv === 8 && /aug|\+|#5/.test(qual)) return 4;
  return BASS_STEP[iv];
}
// pc on a given letter (0 = C): '', '#' or 'b' after it, null when that needs a double sharp or flat
function onLetter(l, pc) {
  var a = mod12(pc - LETTER_PC[l] + 6) - 6;
  return Math.abs(a) > 1 ? null : LETTERS.charAt(l) + (a < 0 ? 'b' : a > 0 ? '#' : '');
}
// ASCII names in and out. `flats` only picks the plain spelling used instead of a double sharp or flat.
function cleanBass(rootName, qual, bassPc) {
  return onLetter((LETTERS.indexOf(rootName.charAt(0)) + bassSteps(mod12(bassPc - noteIndex(rootName)), qual || '')) % 7, bassPc);
}
function bassName(rootName, qual, bassPc, flats) { return cleanBass(rootName, qual, bassPc) || noteName(bassPc, flats); }
// [root, bass] of a slash chord. If the bass would need a double sharp or flat, the root takes its other name: D#/G is Eb/G.
function slashNames(rootName, qual, bassPc, flats) {
  var bass = cleanBass(rootName, qual, bassPc);
  if (bass) return [rootName, bass];
  var other = noteName(noteIndex(rootName), rootName.charAt(1) !== 'b'), alt = cleanBass(other, qual, bassPc);
  return alt ? [other, alt] : [rootName, noteName(bassPc, flats)];
}
// The bass as a scale degree (1 to 7 plus '#' or 'b'), counted from the root's degree the same way; null on a double.
function bassDegree(rootDeg, iv, qual, bassFromTonic) {
  var d = (rootDeg + bassSteps(iv, qual)) % 7, a = mod12(bassFromTonic - LETTER_PC[d] + 6) - 6;
  return Math.abs(a) > 1 ? null : { n: d + 1, acc: a < 0 ? 'b' : a > 0 ? '#' : '' };
}

var DEG_MAJOR = { 0: '1', 2: '2', 4: '3', 5: '4', 7: '5', 9: '6', 11: '7' };
var DEG_CHROM = { 1: 'b2', 3: 'b3', 6: '#4', 8: 'b6', 10: 'b7' };
function degree(pc, refRoot) {
  var d = mod12(pc - refRoot);
  return DEG_MAJOR[d] || DEG_CHROM[d];
}

function chordText(c, o) {
  // o: {shift, flats, nash, ref}
  if (c.nc) return 'N.C.';
  var s;
  if (o.nash) {
    var r = degree(c.root, o.ref), bd = c.bass >= 0 ? bassDegree(r.slice(-1) - 1, mod12(c.bass - c.root), c.qual, c.bass - o.ref) : null;
    s = r + c.qual + (c.bass >= 0 ? '/' + (bd ? bd.acc + bd.n : degree(c.bass, o.ref)) : '');
  } else {
    var rn = noteName(c.root + o.shift, o.flats), sl = c.bass >= 0 ? slashNames(rn, c.qual, c.bass + o.shift, o.flats) : null;
    s = sl ? sl[0] + c.qual + '/' + sl[1] : rn + c.qual;
  }
  return s;
}

/* ---------- chart parsing ---------- */
function tokenize(s) {
  var out = [], i = 0, j;
  while (i < s.length) {
    var c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '|') { out.push({ k: 'bar' }); i++; continue; }
    if (c === '(') {
      j = s.indexOf(')', i);
      if (j < 0) j = s.length;
      out.push({ k: 'cue', text: s.slice(i + 1, j).trim() });
      i = j + 1; continue;
    }
    j = i;
    while (j < s.length && !/[\s|(]/.test(s[j])) j++;
    out.push({ k: 'w', text: s.slice(i, j) });
    i = j;
  }
  return out;
}

function canonSection(name) {
  var n = String(name).trim().replace(/\s+/g, ' ');
  var m = /^(pre[- ]?(?:reff?|chorus)|reff?|refrain|chorus|bait|verse|intro|bridge|interlude|tag|outro|ending|instrumental|inst|turnaround|vamp|coda)\b\s*(.*)$/i.exec(n);
  if (!m) return { name: n.charAt(0).toUpperCase() + n.slice(1), kind: n.toLowerCase().split(' ')[0] };
  var b = m[1].toLowerCase(), base;
  if (/^pre/.test(b)) base = 'Pre-Chorus';
  else if (/^(reff?|refrain|chorus)$/.test(b)) base = 'Chorus';
  else if (b === 'bait') base = 'Verse';
  else if (b === 'ending') base = 'Outro';
  else if (b === 'inst') base = 'Instrumental';
  else base = b.charAt(0).toUpperCase() + b.slice(1);
  var rest = m[2] ? ' ' + m[2] : '';
  return { name: base + rest, kind: base.toLowerCase() };
}

function parseKeyToken(rest, prevKey) {
  var t = rest.trim();
  if (!t) return { key: null, delta: null };
  var d = /^([+-])\s*(\d+)$/.exec(t);
  if (d) return { key: null, delta: (d[1] === '-' ? -1 : 1) * Number(d[2]) };
  return { key: parseKey(t), delta: null };
}

// Returns [{type:'sec'|'mod'|'text', ...}]
function parseChart(text) {
  var out = [];
  String(text || '').split(/\r?\n/).forEach(function (line) {
    var s = line.trim();
    if (!s) return;
    if (/^>>/.test(s)) {
      var r = s.replace(/^>>\s*/, '');
      var kk = parseKeyToken(r);
      out.push({ type: 'mod', key: kk.key, delta: kk.delta, raw: r });
      return;
    }
    var name = '', body = s, m = /^\[([^\]]*)\]\s*(.*)$/.exec(s);
    if (m) { name = m[1]; body = m[2]; }
    var toks = tokenize(body);
    var hasMusic = toks.some(function (t) { return t.k === 'bar' || (t.k === 'w' && (parseChord(t.text) || /^(?:[x×]\d+|\d+x)$/i.test(t.text))); });
    if (!m && !hasMusic) { out.push({ type: 'text', text: s }); return; }
    var sec = canonSection(name || '');
    var node = { type: 'sec', name: name ? sec.name : '', kind: name ? sec.kind : '', bars: [], rep: 0, cues: [] };
    var cur = null;
    function close() { if (cur && cur.chords.length) node.bars.push(cur); cur = null; }
    toks.forEach(function (t) {
      if (t.k === 'bar') { close(); return; }
      if (t.k === 'cue') { if (t.text) node.cues.push(t.text); return; }
      var rm = /^(?:[x×](\d+)|(\d+)x)$/i.exec(t.text);
      if (rm) { node.rep = Number(rm[1] || rm[2]); return; }
      var c = parseChord(t.text);
      if (c) { if (!cur) cur = { chords: [] }; cur.chords.push(c); return; }
      node.cues.push(t.text); // not a chord: shown as-is
    });
    close();
    out.push(node);
  });
  return out;
}

function firstChordKey(model) {
  for (var i = 0; i < model.length; i++) {
    if (model[i].type !== 'sec') continue;
    for (var b = 0; b < model[i].bars.length; b++) {
      var c = model[i].bars[b].chords[0];
      if (c && !c.nc) return { root: c.root, minor: /^m(?!aj)/.test(c.qual) || /^min/.test(c.qual), acc: '' };
    }
  }
  return null;
}

// Transpose / convert a chart into display strings.
// o: {songKey, key, shift?, nash?, only?}
function layoutChart(text, o) {
  o = o || {};
  var model = parseChart(text);
  var sk = parseKey(o.songKey), tk = parseKey(o.key);
  var shift = o.shift != null ? o.shift : (sk && tk ? mod12(tk.root - sk.root) : 0);
  var cur = sk || firstChordKey(model);
  var flats = tk ? usesFlats(o.key) : (cur ? flatsForRoot(mod12(cur.root + shift), cur.minor) : false);
  var lines = [];
  model.forEach(function (n) {
    if (n.type === 'text') { lines.push({ type: 'text', text: n.text }); return; }
    if (n.type === 'mod') {
      var nk = n.key;
      if (!nk && n.delta != null && cur) nk = { root: mod12(cur.root + n.delta), minor: cur.minor, acc: '' };
      if (nk) {
        cur = nk;
        flats = flatsForRoot(mod12(nk.root + shift), nk.minor);
        lines.push({ type: 'mod', label: keyLabel(mod12(nk.root + shift), nk.minor), root: mod12(nk.root + shift), minor: nk.minor });
      } else {
        lines.push({ type: 'mod', label: n.raw || '', root: -1, minor: false });
      }
      return;
    }
    var ref = cur ? relMajorRoot(cur.root, cur.minor) : 0;
    var co = { shift: shift, flats: flats, nash: !!o.nash, ref: ref };
    lines.push({
      type: 'sec', name: n.name, kind: n.kind, rep: n.rep, cues: n.cues.slice(),
      bars: n.bars.map(function (b) {
        return { chords: b.chords.map(function (c) { return { t: chordText(c, co), push: !!c.push, hit: !!c.hit, nc: !!c.nc }; }) };
      })
    });
  });
  var filtered = false;
  if (o.only === 'chorus') {
    var keep = lines.filter(function (l) { return l.type === 'sec' && /^(chorus|tag)$/.test(l.kind); });
    if (keep.length) {
      filtered = true;
      lines = lines.filter(function (l, i) {
        if (l.type === 'sec') return /^(chorus|tag)$/.test(l.kind);
        if (l.type === 'mod') {
          for (var j = i + 1; j < lines.length; j++) {
            if (lines[j].type === 'mod') return false;
            if (lines[j].type === 'sec') return /^(chorus|tag)$/.test(lines[j].kind);
          }
          return false;
        }
        return false;
      });
    }
  }
  return { lines: lines, filtered: filtered, shift: shift, hasMod: model.some(function (n) { return n.type === 'mod'; }) };
}

function chordStr(c) { return (c.push ? '^' : '') + c.t + (c.hit ? '!' : ''); }

function formatLayout(lines) {
  return lines.map(function (l) {
    if (l.type === 'text') return l.text;
    if (l.type === 'mod') return '>> ' + l.label;
    var s = (l.name ? '[' + l.name + '] ' : '');
    s += l.bars.map(function (b) { return '| ' + b.chords.map(chordStr).join(' ') + ' '; }).join('') + (l.bars.length ? '|' : '');
    if (l.rep) s += ' x' + l.rep;
    if (l.cues.length) s += ' ' + l.cues.map(function (c) { return '(' + c + ')'; }).join(' ');
    return s.trim();
  }).join('\n');
}

function transposeChartText(text, o) { return formatLayout(layoutChart(text, o).lines); }

// Section names with repeats, for the share link and the Practice jump list
function roadmap(text, o) {
  var lay = layoutChart(text, o);
  var out = [];
  lay.lines.forEach(function (l) {
    if (l.type === 'mod') out.push('Key ' + l.label);
    else if (l.type === 'sec' && l.name) {
      out.push(l.name + (l.rep > 1 ? ' x' + l.rep : '') + (l.cues.length ? ' (' + l.cues.join(', ') + ')' : ''));
    }
  });
  return out;
}

function sectionNames(text) {
  var seen = {}, out = [];
  parseChart(text).forEach(function (n) {
    if (n.type === 'sec' && n.name && !seen[n.name]) { seen[n.name] = 1; out.push(n.name); }
  });
  return out;
}

function diatonicChords(keyStr) {
  var k = parseKey(keyStr);
  if (!k) return [];
  var flats = usesFlats(keyStr);
  var maj = [0, 2, 4, 5, 7, 9, 11], majQ = ['', 'm', 'm', '', '', 'm', 'dim'];
  var min = [0, 2, 3, 5, 7, 8, 10], minQ = ['m', 'dim', '', 'm', 'm', '', ''];
  var st = k.minor ? min : maj, q = k.minor ? minQ : majQ;
  return st.map(function (s, i) { return noteName(k.root + s, flats) + q[i]; });
}

/* ---------- YouTube ---------- */
function extractYouTube(url) {
  if (!url) return null;
  var s = String(url).trim();
  var m = /^(?:https?:\/\/)?(?:(?:www|m|music)\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)(\/[^\s]*)?$/i.exec(s);
  if (!m) return null;
  var host = m[1].toLowerCase(), rest = m[2] || '/', id = '';
  var path = rest.split(/[?#]/)[0], query = (rest.split('?')[1] || '').split('#')[0];
  if (host === 'youtu.be') id = path.split('/')[1] || '';
  else {
    var seg = /^\/(?:shorts|embed|live|v)\/([^\/?#]*)/.exec(path);
    if (seg) id = seg[1];
    else {
      var q = /(?:^|&)v=([^&]*)/.exec(query);
      if (q) id = q[1];
    }
  }
  try { id = decodeURIComponent(id); } catch (e) { /* keep as is */ }
  return { id: id, valid: /^[A-Za-z0-9_-]{11}$/.test(id), url: id ? 'https://www.youtube.com/watch?v=' + id : s };
}

// "yt" column: one link per line, optional label after a space
function parseYtList(text) {
  var out = [];
  String(text || '').split(/\r?\n/).forEach(function (line) {
    var s = line.trim();
    if (!s) return;
    var i = s.search(/\s/), url = i < 0 ? s : s.slice(0, i), label = i < 0 ? '' : s.slice(i + 1).trim();
    var y = extractYouTube(url);
    out.push({ url: url, label: label, id: y ? y.id : '', valid: !!(y && y.valid) });
  });
  return out;
}

/* ---------- WhatsApp parser ---------- */
var MONTHS = { jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, mar: 3, maret: 3, march: 3, apr: 4, april: 4, mei: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7, agu: 8, agt: 8, agus: 8, agustus: 8, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oct: 10, oktober: 10, october: 10, nov: 11, nop: 11, nopember: 11, november: 11, des: 12, dec: 12, desember: 12, december: 12 };

function pad2(n) { return (n < 10 ? '0' : '') + n; }
function todayISO(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

function validDate(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  var t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}

// -> {date:'yyyy-mm-dd', index, length} or null
function findDate(text, today) {
  today = today || todayISO();
  var ty = Number(today.slice(0, 4));
  function fix(y, m, d) {
    if (y < 100) y += 2000;
    return y;
  }
  function yearGuess(m, d) {
    var y = ty;
    var cand = new Date(y, m - 1, d), tdy = new Date(today + 'T00:00:00');
    if ((tdy - cand) / 864e5 > 45) y++;
    return y;
  }
  var re1 = /\b(\d{1,2})\s*[-\/.]?\s*([A-Za-z]{3,10})\.?(?:[\s,]+(\d{4}|\d{2})\b)?/g, m;
  while ((m = re1.exec(text))) {
    var mon = MONTHS[m[2].toLowerCase()];
    if (!mon) continue;
    var d = Number(m[1]), y = m[3] ? fix(Number(m[3])) : yearGuess(mon, d);
    if (validDate(y, mon, d)) return { date: y + '-' + pad2(mon) + '-' + pad2(d), index: m.index, length: m[0].length };
  }
  var re2 = /\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{4}|\d{2}))?\b/g;
  while ((m = re2.exec(text))) {
    var dd = Number(m[1]), mm = Number(m[2]), yy = m[3] ? fix(Number(m[3])) : yearGuess(mm, dd);
    if (validDate(yy, mm, dd)) return { date: yy + '-' + pad2(mm) + '-' + pad2(dd), index: m.index, length: m[0].length };
  }
  return null;
}

var URL_RE = /(?:https?:\/\/|(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/)[^\s<>"']+/gi;

function cleanLine(line) {
  var s = line
    .replace(/[​-‏⁠﻿‪-‮]/g, '')
    .replace(/[   ]/g, ' ')
    .replace(/[️\u{1F3FB}-\u{1F3FF}]/gu, '')
    .replace(/\p{Extended_Pictographic}/gu, '');
  // WhatsApp export prefix: "[21/11/26 10:00] Name: " or "21/11/2026, 10.00 - Name: "
  s = s.replace(/^\s*\[?\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4},?\s+\d{1,2}[.:]\d{2}(?::\d{2})?\s*(?:[AaPp][Mm])?\]?\s*(?:-\s*)?[^:\n]{1,40}:\s+/, '');
  // strip *bold* _italic_ ~strike~ markers outside of links
  s = s.split(/(\s+)/).map(function (tk) {
    if (/^(?:https?:|www\.|m\.|music\.|youtu|youtube)/i.test(tk.replace(/^[*_~]+/, ''))) return tk.replace(/^[*_~]+|[*_~]+$/g, '');
    return tk.replace(/[*_~]/g, '');
  }).join('');
  s = s.replace(/^\s*(?:\d{1,2}[.)]\s+|[-•·▪▫●○◦*]\s+)/, '');
  return s.replace(/\s+/g, ' ').trim();
}

var CUE_MAP = {
  'doa': 'Prayer', 'prayer': 'Prayer', 'berdoa': 'Prayer', 'doa syafaat': 'Intercession', 'doa penutup': 'Closing prayer',
  'doa pembuka': 'Opening prayer', 'persembahan': 'Offering', 'offering': 'Offering', 'khotbah': 'Sermon', 'firman': 'Sermon',
  'sermon': 'Sermon', 'perjamuan kudus': 'Communion', 'perjamuan': 'Communion', 'komuni': 'Communion', 'pembacaan alkitab': 'Scripture',
  'bacaan alkitab': 'Scripture', 'ayat': 'Scripture', 'warta': 'Announcements', 'warta jemaat': 'Announcements', 'berkat': 'Benediction',
  'doa berkat': 'Benediction', 'amin': 'Amen'
};
var GREETING_RE = /^(?:shalo+m+|syalo+m+|salam|halo+|hai+|hi|hello|selamat|pagi|siang|sore|malam|gbu|tuhan\s+(?:yesus\s+)?(?:memberkati|berkati)|terima\s*kasih|makasih|thanks?|tks|ok(?:e|ay)?|noted|sip|baik|amin)\b/i;
var HEADER_RE = /\b(?:berikut|list\s+lagu|daftar\s+lagu|setlist|set\s+list|lagu\s+untuk|lagu\s+(?:ibadah|minggu|hari))\b/i;
var KEY_TOK = '[A-G][#b]?m?';
var KEY_END_RE = new RegExp('(?:^|\\s)(?:(?:key|nada(?:\\s+dasar)?|kunci)\\s*[:=]?\\s*)?(' + KEY_TOK + ')(?:\\s*(?:\\/|->|→|>|-|–|to|ke)\\s*(' + KEY_TOK + '))?\\s*$', 'i');

function normKeyTok(k) {
  if (!k) return '';
  var m = /^([A-Ga-g])([#b]?)(m?)$/.exec(k);
  if (!m) return '';
  return m[1].toUpperCase() + m[2] + m[3].toLowerCase();
}

function titleCase(s) { return s.toLowerCase().replace(/(^|\s)(\S)/g, function (a, b, c) { return b + c.toUpperCase(); }); }

function extractLinks(str) {
  var links = [], rest = str.replace(URL_RE, function (u) {
    u = u.replace(/[),.;]+$/, '');
    var y = extractYouTube(u);
    links.push({ url: y ? y.url : u, id: y ? y.id : '', valid: !!(y && y.valid), label: '', orig: u });
    return ' ';
  });
  return { links: links, rest: rest.replace(/\s+/g, ' ').trim() };
}

var KNOWN_ARTIST = /^(?:hillsong(?:\s+(?:united|worship|young\s*&?\s*free))?|bethel(?:\s+music)?|elevation(?:\s+worship)?|true\s+worshippers?|sidney\s+mohede|symphony\s+worship|disciples\s+music)$/i;
function isArtist(x) {
  x = String(x).trim();
  return KNOWN_ARTIST.test(x) || /^[A-Z]{3,6}(?:\s+(?:Worship|Music|Youth))?$/.test(x);
}

// Parse one "Title (singer) E/F" line. Returns item or null when no title.
function parseSongLine(s) {
  var singer = '', noteParts = [], only = '', key = '', to = '';
  var work = s;
  // leading "[Singer] Title"
  var lead = /^\s*\[([^\]\d]{1,30})\]\s*(?=\S)/.exec(work);
  if (lead) { singer = lead[1].trim(); work = work.slice(lead[0].length); }
  // "/ Reff Only"
  var ro = /\s*[\/\-–|,]*\s*\b(?:reff?|refr?ain|chorus|korus)\s+(?:only|saja|aja)\b\.?/i;
  if (ro.test(work)) { only = 'chorus'; work = work.replace(ro, ' '); }
  // parentheses
  var parens = [];
  work = work.replace(/\(([^)]*)\)/g, function (a, inner) { parens.push(inner.trim()); return ' '; });
  work = work.replace(/\s+/g, ' ').trim();
  // key at the end
  var km = KEY_END_RE.exec(work);
  if (km) {
    key = normKeyTok(km[1]); to = normKeyTok(km[2]);
    work = work.slice(0, km.index).trim();
  }
  parens.forEach(function (p) {
    if (!p) return;
    if (!key && new RegExp('^' + KEY_TOK + '(?:\\s*[\\/→>-]\\s*' + KEY_TOK + ')?$').test(p) && /^[A-G]/.test(p)) {
      var pm = /^([A-G][#b]?m?)(?:\s*[\/→>-]\s*([A-G][#b]?m?))?$/.exec(p);
      if (pm) { key = normKeyTok(pm[1]); to = normKeyTok(pm[2]); return; }
    }
    var isOneWord = /^[^\s()]{1,14}$/.test(p) && /[A-Za-zÀ-ÿ]/.test(p);
    var isNames = /^[A-Za-zÀ-ÿ.'-]+(?:\s*[&+,\/]\s*[A-Za-zÀ-ÿ.'-]+)+$/.test(p);
    if (!singer && (isOneWord || isNames)) singer = p;
    else noteParts.push(p);
  });
  var title = work.replace(/[\s\/\-–|:,.]+$/, '').replace(/^[\s\/\-–|:,.]+/, '').trim();
  // "Title - NDC": the artist goes to the note, not the title
  var art = /^(.*\S)\s+[-–]\s+([^-–]+)$/.exec(title);
  if (art && isArtist(art[2])) { title = art[1].trim(); noteParts.push(art[2].trim()); }
  if (!title) return null;
  if (only) noteParts.push('Chorus only');
  // keep "Chorus only" last, alt title first
  var note = noteParts.filter(function (x) { return x !== 'Chorus only'; }).concat(only ? ['Chorus only'] : []).join('; ');
  return { t: 'song', title: title, singer: singer, key: key, to: to, keyMode: 'mod', note: note, only: only, links: [], raw: s };
}

// Main entry: returns {name, date, items, ignored}
function parseWhatsApp(raw, opts) {
  opts = opts || {};
  var today = opts.today || todayISO();
  var lines = String(raw || '').split(/\r?\n/).map(cleanLine);
  var res = { name: '', date: '', items: [], ignored: [] };
  var cur = null, started = false;

  // "Singer - Title": only for a numbered list where most numbered lines have that shape
  var DASH = /^([^\-–()\[\]]{2,15}?)\s+[-–]\s+(.+)$/;
  var numbered = [], shaped = 0;
  String(raw || '').split(/\r?\n/).forEach(function (l, i) {
    if (!/^\s*[*_~]*\d{1,2}[.)]\s+/.test(l) || /https?:|youtu/i.test(l)) return;
    numbered.push(i);
    var m = DASH.exec(lines[i]);
    if (!m || m[1].trim().split(/\s+/).length > 2) return;
    var rest = m[2].replace(/\([^)]*\)/g, ' ').replace(KEY_END_RE, '').trim();
    if (rest && !isArtist(rest) && !/^(?:reff?|chorus)\b/i.test(rest)) shaped++;
  });
  if (numbered.length >= 2 && shaped >= 2 && shaped > numbered.length / 2) {
    numbered.forEach(function (i) {
      var m = DASH.exec(lines[i]);
      if (m && m[1].trim().split(/\s+/).length <= 2) lines[i] = '[' + m[1].trim() + '] ' + m[2];
    });
  }

  function nextNonBlank(i) {
    for (var j = i + 1; j < lines.length; j++) if (lines[j]) return lines[j];
    return '';
  }
  function hasUrl(s) { URL_RE.lastIndex = 0; var r = URL_RE.test(s); URL_RE.lastIndex = 0; return r; }

  for (var i = 0; i < lines.length; i++) {
    var L = lines[i];
    if (!L) continue;
    if (hasUrl(L)) {
      var ex = extractLinks(L);
      var rest = ex.rest;
      if (!rest || /^[-–•:|]*$/.test(rest)) {
        if (cur) { cur.links = cur.links.concat(ex.links); } else res.ignored.push(L);
        continue;
      }
      var lb = /^([^\s:]{1,15}(?:\s\S{1,15})?)\s*[:\-–]\s*$/.exec(rest);
      if (lb && cur) { ex.links.forEach(function (l) { l.label = lb[1]; }); cur.links = cur.links.concat(ex.links); continue; }
      var sg = parseSongLine(rest);
      if (sg) { sg.links = ex.links; sg.raw = L; res.items.push(sg); cur = sg; started = true; continue; }
      res.ignored.push(L); continue;
    }
    var low = L.toLowerCase().replace(/[.!:,]+$/, '').trim();
    if (CUE_MAP[low]) { res.items.push({ t: 'cue', text: CUE_MAP[low], orig: L }); cur = null; started = true; continue; }
    var hasKey = KEY_END_RE.test(L.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()) || /\(\s*[A-G][#b]?m?(?:\s*[\/→>-]\s*[A-G][#b]?m?)?\s*\)\s*$/.test(L);
    // "Songlist AM - 27 Dec" / "Songlist DPP, 12 Des 2026"
    var sl = !started && !res.name && /^song\s*list\b\s*[:\-–]?\s*(.*)$/i.exec(L);
    if (sl) {
      var rest0 = sl[1], d0 = findDate(rest0, today);
      if (d0) { res.date = d0.date; rest0 = rest0.slice(0, d0.index) + ' ' + rest0.slice(d0.index + d0.length); }
      res.name = rest0.replace(/[\s\-–:,.|]+$/, '').replace(/^[\s\-–:,.|]+/, '').replace(/\s+/g, ' ').trim();
      continue;
    }
    if (!started && !res.name && HEADER_RE.test(L) && !hasKey) {
      var nm = L.replace(/^.*?\b(?:berikut\s+)?(?:list|daftar)?\s*(?:lagu|setlist|set\s+list)\b\s*(?:untuk|:)?\s*/i, '');
      if (nm === L) nm = L.replace(/^.*?\bberikut\b\s*/i, '');
      var dt = findDate(nm, today);
      if (dt) { res.date = res.date || dt.date; nm = (nm.slice(0, dt.index) + ' ' + nm.slice(dt.index + dt.length)); }
      nm = nm.replace(/[\s\-–:,.|]+$/, '').replace(/^[\s\-–:,.|]+/, '').replace(/\s+/g, ' ').trim();
      res.name = nm;
      continue;
    }
    if (!started && GREETING_RE.test(L) && !hasKey) { res.ignored.push(L); continue; }
    if (started && GREETING_RE.test(L) && !hasKey && L.length < 40) { res.ignored.push(L); continue; }
    if (!started && !hasKey) {
      var d2 = findDate(L, today);
      if (d2 && !res.date) { res.date = d2.date; continue; }
    }
    if (hasKey) {
      var sg2 = parseSongLine(L);
      if (sg2) { res.items.push(sg2); cur = sg2; started = true; continue; }
    }
    if (/^[A-Z0-9 .'&-]{2,24}$/.test(L) && /[A-Z]/.test(L) && !/\d/.test(L)) {
      res.items.push({ t: 'cue', text: titleCase(L), orig: L }); cur = null; started = true; continue;
    }
    if (hasUrl(nextNonBlank(i)) || (started && L.length <= 60)) {
      var sg3 = parseSongLine(L);
      if (sg3) { sg3.warn = 'No key found'; res.items.push(sg3); cur = sg3; started = true; continue; }
    }
    res.ignored.push(L);
  }
  return res;
}

/* ---------- fuzzy title match ---------- */
function normTitle(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function lev(a, b) {
  var m = a.length, n = b.length, i, j;
  if (!m) return n; if (!n) return m;
  var prev = [], curr = [];
  for (j = 0; j <= n; j++) prev[j] = j;
  for (i = 1; i <= m; i++) {
    curr[0] = i;
    for (j = 1; j <= n; j++) curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    var t = prev; prev = curr; curr = t;
  }
  return prev[n];
}
function titleScore(a, b) {
  a = normTitle(a); b = normTitle(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  var r = 1 - lev(a, b) / Math.max(a.length, b.length);
  var aw = a.split(' '), bw = b.split(' '), inter = aw.filter(function (w) { return bw.indexOf(w) >= 0; }).length;
  var jac = inter / (aw.length + bw.length - inter);
  return Math.max(r, jac);
}
function matchSong(title, songs) {
  var best = null, bs = 0;
  (songs || []).forEach(function (s) {
    if (s.deleted === '1') return;
    var sc = titleScore(title, s.title);
    if (sc > bs) { bs = sc; best = s; }
  });
  return bs >= 0.8 ? best : null;
}

/* ---------- ids, time, rows ---------- */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function nowISO() { return new Date().toISOString(); }

var SONG_COLS = ['id', 'title', 'artist', 'key', 'bpm', 'time', 'chart', 'yt', 'marks', 'notes', 'patch', 'audio', 'audioName', 'grid', 'updated', 'deleted'];
var SET_COLS = ['id', 'date', 'name', 'items', 'raw', 'updated', 'deleted'];

function normRow(r, cols) {
  var o = {};
  cols.forEach(function (c) { o[c] = r[c] == null ? '' : String(r[c]); });
  return o;
}

// Merge by id, newer `updated` wins. Tombstones are ordinary rows with deleted='1', so a newer tombstone wins.
function mergeRows(local, remote) {
  var map = {}, order = [];
  function put(r, isRemote) {
    if (!r || r.id == null || r.id === '') return;
    var id = String(r.id);
    if (!map.hasOwnProperty(id)) { map[id] = r; order.push(id); return; }
    var a = String(map[id].updated || ''), b = String(r.updated || '');
    if (b > a || (b === a && isRemote)) map[id] = r;
  }
  (remote || []).forEach(function (r) { put(r, true); });
  (local || []).forEach(function (r) { put(r, false); });
  return order.map(function (id) { return map[id]; });
}

function rowsEqual(a, b, cols) {
  function key(rows) {
    return JSON.stringify(rows.map(function (r) { return normRow(r, cols); }).sort(function (x, y) { return x.id < y.id ? -1 : x.id > y.id ? 1 : 0; }));
  }
  return key(a) === key(b);
}

/* ---------- tap tempo ---------- */
function tapBpm(times) {
  if (times.length < 2) return 0;
  var iv = [];
  for (var i = 1; i < times.length; i++) iv.push(times[i] - times[i - 1]);
  iv = iv.slice(-8);
  var sorted = iv.slice().sort(function (a, b) { return a - b; });
  var med = sorted[Math.floor(sorted.length / 2)];
  var ok = iv.filter(function (x) { return Math.abs(x - med) <= med * 0.3; });
  var avg = ok.reduce(function (a, b) { return a + b; }, 0) / ok.length;
  return Math.round(60000 / avg);
}

/* ---------- share ---------- */
function bytesToB64u(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i += 0x2000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x2000));
  var b = typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
  return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64uToBytes(str) {
  var b = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4) b += '=';
  var s = typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary');
  var out = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function streamBytes(kind, bytes) {
  var cs = new (kind === 'c' ? CompressionStream : DecompressionStream)('deflate-raw');
  var w = cs.writable.getWriter();
  w.write(bytes); w.close();
  var buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}
// Format: 'z' + base64url(deflate-raw(json)) or 'r' + base64url(json) when no compression is available.
async function encodeShare(obj, opts) {
  opts = opts || {};
  var bytes = new TextEncoder().encode(JSON.stringify(obj));
  var hasCS = typeof CompressionStream !== 'undefined' && !opts.forceZlib;
  if (hasCS) return 'z' + bytesToB64u(await streamBytes('c', bytes));
  if (typeof require === 'function') {
    try { var z = require('zlib'); return 'z' + bytesToB64u(new Uint8Array(z.deflateRawSync(Buffer.from(bytes)))); } catch (e) { /* fall through */ }
  }
  return 'r' + bytesToB64u(bytes);
}
async function decodeShare(str, opts) {
  opts = opts || {};
  var kind = str.charAt(0), bytes = b64uToBytes(str.slice(1));
  if (kind === 'z') {
    if (typeof DecompressionStream !== 'undefined' && !opts.forceZlib) bytes = await streamBytes('d', bytes);
    else bytes = new Uint8Array(require('zlib').inflateRawSync(Buffer.from(bytes)));
  } else if (kind !== 'r') throw new Error('Unknown share format');
  return JSON.parse(new TextDecoder().decode(bytes));
}

/* ---------- audio analysis (guess) ---------- */
var fftCache = {};
function makeFFT(n) {
  if (fftCache[n]) return fftCache[n];
  var levels = Math.round(Math.log(n) / Math.LN2), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), i;
  for (i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  for (i = 0; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (levels - 1));
  var f = function (re, im) {
    var i, j, t, size, half, step, k, l, tre, tim;
    for (i = 0; i < n; i++) { j = rev[i]; if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (size = 2; size <= n; size <<= 1) {
      half = size >> 1; step = n / size;
      for (i = 0; i < n; i += size) {
        for (j = i, k = 0; j < i + half; j++, k += step) {
          l = j + half;
          tre = re[l] * cos[k] + im[l] * sin[k];
          tim = -re[l] * sin[k] + im[l] * cos[k];
          re[l] = re[j] - tre; im[l] = im[j] - tim;
          re[j] += tre; im[j] += tim;
        }
      }
    }
  };
  fftCache[n] = f;
  return f;
}
function hann(n) { var w = new Float64Array(n); for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); return w; }

var KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
var KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function pearson(a, b) {
  var n = a.length, ma = 0, mb = 0, i;
  for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  var num = 0, da = 0, db = 0;
  for (i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) * (a[i] - ma); db += (b[i] - mb) * (b[i] - mb); }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

// Krumhansl-Schmuckler
function detectKey(chroma) {
  var best = null, second = -2;
  var scores = [];
  for (var r = 0; r < 12; r++) {
    var rot = new Array(12);
    for (var i = 0; i < 12; i++) rot[i] = chroma[(i + r) % 12];
    scores.push({ root: r, minor: false, r: pearson(rot, KS_MAJOR) });
    scores.push({ root: r, minor: true, r: pearson(rot, KS_MINOR) });
  }
  scores.sort(function (a, b) { return b.r - a.r; });
  best = scores[0]; second = scores[1].r;
  return { root: best.root, minor: best.minor, r: best.r, margin: best.r - second, name: keyLabel(best.root, best.minor) };
}

var TEMPLATES = (function () {
  var t = [];
  for (var r = 0; r < 12; r++) {
    var maj = new Float64Array(12), min = new Float64Array(12);
    maj[r] = 1; maj[(r + 4) % 12] = 0.85; maj[(r + 7) % 12] = 0.9;
    min[r] = 1; min[(r + 3) % 12] = 0.85; min[(r + 7) % 12] = 0.9;
    [maj, min].forEach(function (v, qi) {
      var n = 0; for (var i = 0; i < 12; i++) n += v[i] * v[i];
      n = Math.sqrt(n); for (i = 0; i < 12; i++) v[i] /= n;
      t.push({ root: r, minor: qi === 1, v: v });
    });
  }
  return t;
})();

function cosSim(a, T) {
  var d = 0, na = 0;
  for (var i = 0; i < 12; i++) { d += a[i] * T[i]; na += a[i] * a[i]; }
  return na ? d / Math.sqrt(na) : 0;
}

// Choose one chord per bar with a light Viterbi so it does not flip on every bar.
function chordsPerBar(barChroma, energy) {
  var nb = barChroma.length, S = TEMPLATES.length + 1, NC = TEMPLATES.length, LAMBDA = 0.07;
  if (!nb) return [];
  var em = [], b, s, p;
  for (b = 0; b < nb; b++) {
    var e = new Float64Array(S);
    for (s = 0; s < TEMPLATES.length; s++) e[s] = cosSim(barChroma[b], TEMPLATES[s].v);
    e[NC] = energy[b] < 1e-6 ? 0.99 : 0.30;
    em.push(e);
  }
  var score = new Float64Array(S), back = [];
  for (s = 0; s < S; s++) score[s] = em[0][s];
  for (b = 1; b < nb; b++) {
    var ns = new Float64Array(S), bp = new Int16Array(S);
    for (s = 0; s < S; s++) {
      var bestV = -1e9, bestP = 0;
      for (p = 0; p < S; p++) {
        var v = score[p] - (p === s ? 0 : LAMBDA);
        if (v > bestV) { bestV = v; bestP = p; }
      }
      ns[s] = bestV + em[b][s]; bp[s] = bestP;
    }
    score = ns; back.push(bp);
  }
  var st = 0; for (s = 1; s < S; s++) if (score[s] > score[st]) st = s;
  var path = new Array(nb);
  for (b = nb - 1; b >= 0; b--) { path[b] = st; if (b > 0) st = back[b - 1][st]; }
  return path.map(function (s, i) {
    if (s === NC) return { nc: true, conf: 0.2 };
    var e = em[i][s];
    return { root: TEMPLATES[s].root, minor: TEMPLATES[s].minor, conf: Math.max(0, Math.min(1, (e - 0.55) / 0.35)) };
  });
}

function yieldUI() { return new Promise(function (r) { setTimeout(r, 0); }); }
function nowMs() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()); }

// samples: Float32Array mono. opts: {beatsPerBar, onProgress(0..1,label), maxSeconds, budget}
async function analyzeAudio(samples, sr, opts) {
  opts = opts || {};
  var bpb = opts.beatsPerBar || 4, budget = opts.budget || 40;
  var onP = opts.onProgress || function () {};
  var maxN = Math.min(samples.length, Math.floor((opts.maxSeconds || 480) * sr));
  var tick = nowMs();
  async function maybeYield(p, label) {
    if (nowMs() - tick > budget) { onP(p, label); await yieldUI(); tick = nowMs(); }
  }
  var i, t, k;

  /* 1. onset strength (spectral flux), N=1024 hop=256 */
  var N1 = 1024, H1 = 256, fft1 = makeFFT(N1), w1 = hann(N1);
  var nf1 = Math.max(0, Math.floor((maxN - N1) / H1));
  var onset = new Float32Array(nf1), prev = new Float32Array(N1 / 2), re = new Float64Array(N1), im = new Float64Array(N1);
  var kHi = Math.min(N1 / 2, Math.floor(3000 * N1 / sr));
  for (t = 0; t < nf1; t++) {
    var o0 = t * H1;
    for (i = 0; i < N1; i++) { re[i] = samples[o0 + i] * w1[i]; im[i] = 0; }
    fft1(re, im);
    var flux = 0;
    for (k = 1; k < kHi; k++) {
      var mag = Math.log(1 + 20 * Math.sqrt(re[k] * re[k] + im[k] * im[k]) / N1 * 8);
      var df = mag - prev[k]; if (df > 0) flux += df;
      prev[k] = mag;
    }
    onset[t] = flux;
    if ((t & 31) === 0) await maybeYield(0.4 * t / nf1, 'Listening for the beat');
  }
  // remove slow trend
  var env = new Float32Array(nf1), fr = sr / H1, win = Math.max(3, Math.round(fr));
  var acc = 0;
  for (t = 0; t < nf1; t++) {
    acc += onset[t]; if (t >= win) acc -= onset[t - win];
    var mean = acc / Math.min(t + 1, win);
    env[t] = Math.max(0, onset[t] - mean);
  }

  /* 2. tempo: autocorrelation over 60-180 BPM with octave folding */
  function acAt(lag) {
    var n = nf1 - Math.ceil(lag) - 1, s = 0, li = Math.floor(lag), fr0 = lag - li;
    if (n <= 0) return 0;
    for (var j = 0; j < n; j++) s += env[j] * (env[j + li] * (1 - fr0) + env[j + li + 1] * fr0);
    return s / n;
  }
  var cands = [], bpmv, best = { bpm: 100, sc: -1 };
  for (bpmv = 60; bpmv <= 180; bpmv += 0.5) {
    var lag = 60 * fr / bpmv;
    var r1 = acAt(lag), r2 = acAt(lag / 2), r3 = acAt(lag * 2);
    var prior = Math.exp(-0.5 * Math.pow(Math.log(bpmv / 105) / Math.LN2 / 0.9, 2));
    var sc = (r1 + 0.5 * r2 + 0.35 * r3) * (0.6 + 0.4 * prior);
    cands.push([bpmv, sc]);
    if (sc > best.sc) best = { bpm: bpmv, sc: sc };
    if (((bpmv * 2) & 7) === 0) await maybeYield(0.4 + 0.1 * (bpmv - 60) / 120, 'Working out the tempo');
  }
  // fine refine around the best (0.05 BPM)
  var fine = { bpm: best.bpm }, fineBest = -1;
  for (bpmv = best.bpm - 0.6; bpmv <= best.bpm + 0.6; bpmv += 0.05) {
    var lg = 60 * fr / bpmv, s2 = acAt(lg) + 0.5 * acAt(lg / 2) + 0.35 * acAt(lg * 2);
    if (s2 > fineBest) { fineBest = s2; fine = { bpm: bpmv }; }
  }
  var bpm = fine.bpm, period = 60 * fr / bpm;
  var meanSc = cands.reduce(function (a, c) { return a + c[1]; }, 0) / cands.length;
  var bpmConf = Math.max(0, Math.min(1, (best.sc / (meanSc || 1) - 1) / 2));

  /* 3. beat tracking: phase by comb sum, then follow onsets */
  var bestPh = 0, bestPhS = -1, ph;
  for (ph = 0; ph < period; ph += 0.5) {
    var ps = 0;
    for (t = ph; t < nf1 - 1; t += period) ps += env[Math.round(t)];
    if (ps > bestPhS) { bestPhS = ps; bestPh = ph; }
  }
  var beats = [], pos = bestPh;
  while (pos < nf1 - 1) {
    beats.push(pos);
    var next = pos + period, lo = Math.max(0, Math.round(next - 0.18 * period)), hi = Math.min(nf1 - 1, Math.round(next + 0.18 * period));
    var pk = -1, pv = 0;
    for (t = lo; t <= hi; t++) { var vv = env[t] * (1 - 0.5 * Math.abs(t - next) / (0.18 * period + 1)); if (vv > pv) { pv = vv; pk = t; } }
    pos = pk >= 0 ? next + 0.35 * (pk - next) : next;
  }
  var beatSec = beats.map(function (b) { return (b * H1 + N1 / 2) / sr; });

  /* 4. chroma, N=4096 hop=2048 */
  var N2 = 4096, H2 = 2048, fft2 = makeFFT(N2), w2 = hann(N2);
  var nf2 = Math.max(0, Math.floor((maxN - N2) / H2));
  var re2 = new Float64Array(N2), im2 = new Float64Array(N2);
  var kLo = Math.ceil(100 * N2 / sr), kHi2 = Math.min(N2 / 2 - 1, Math.floor(1600 * N2 / sr));
  var binPc0 = new Int8Array(kHi2 + 1), binPc1 = new Int8Array(kHi2 + 1), binW = new Float32Array(kHi2 + 1);
  for (k = kLo; k <= kHi2; k++) {
    var midi = 69 + 12 * Math.log(k * sr / N2 / 440) / Math.LN2, fl = Math.floor(midi), fp = midi - fl;
    binPc0[k] = mod12(fl); binPc1[k] = mod12(fl + 1); binW[k] = fp;
  }
  var chroma = [], energy = new Float32Array(nf2), total = new Float64Array(12);
  for (t = 0; t < nf2; t++) {
    var o2 = t * H2, e = 0;
    for (i = 0; i < N2; i++) { var sv = samples[o2 + i]; re2[i] = sv * w2[i]; im2[i] = 0; e += sv * sv; }
    energy[t] = e / N2;
    var c = new Float32Array(12);
    if (energy[t] > 1e-8) {
      fft2(re2, im2);
      for (k = kLo; k <= kHi2; k++) {
        var m2 = Math.pow(Math.sqrt(re2[k] * re2[k] + im2[k] * im2[k]), 0.8);
        c[binPc0[k]] += m2 * (1 - binW[k]); c[binPc1[k]] += m2 * binW[k];
      }
      var mx = 0; for (i = 0; i < 12; i++) if (c[i] > mx) mx = c[i];
      if (mx > 0) for (i = 0; i < 12; i++) c[i] /= mx;
      for (i = 0; i < 12; i++) total[i] += c[i];
    }
    chroma.push(c);
    if ((t & 7) === 0) await maybeYield(0.5 + 0.45 * t / nf2, 'Listening for the harmony');
  }
  var key = detectKey(total);
  var frameSec = function (f) { return (f * H2 + N2 / 2) / sr; };

  /* 5. bars: group beats, pick the downbeat offset where harmony changes most */
  var novelty = new Float32Array(nf2);
  for (t = 1; t < nf2; t++) { var d = 0; for (i = 0; i < 12; i++) d += Math.abs(chroma[t][i] - chroma[t - 1][i]); novelty[t] = d; }
  function noveltyAt(sec) {
    var f = Math.round((sec * sr - N2 / 2) / H2), s = 0;
    for (var q = f - 1; q <= f + 1; q++) if (q > 0 && q < nf2) s += novelty[q];
    return s;
  }
  var bestOff = 0, bestOffS = -1, off;
  for (off = 0; off < bpb; off++) {
    var os = 0, cnt = 0;
    for (var bi = off; bi < beatSec.length; bi += bpb) { os += noveltyAt(beatSec[bi]); cnt++; }
    os = cnt ? os / cnt : 0;
    if (os > bestOffS) { bestOffS = os; bestOff = off; }
  }
  var bars = [];
  for (var bb = bestOff; bb + bpb < beatSec.length; bb += bpb) bars.push({ start: beatSec[bb], end: beatSec[bb + bpb] });
  var barChroma = [], barEnergy = [];
  bars.forEach(function (bar) {
    var acc = new Float32Array(12), en = 0, n = 0;
    // skip the first quarter of the bar: the chord is smeared at the change
    var from = bar.start + 0.2 * (bar.end - bar.start);
    for (var f = 0; f < nf2; f++) {
      var fs = frameSec(f);
      if (fs >= from && fs < bar.end) { for (var q = 0; q < 12; q++) acc[q] += chroma[f][q]; en += energy[f]; n++; }
    }
    barChroma.push(acc); barEnergy.push(n ? en / n : 0);
  });
  var picks = chordsPerBar(barChroma, barEnergy);
  var flats = flatsForRoot(key.root, key.minor);
  var chords = picks.map(function (p, idx) {
    return { start: bars[idx].start, end: bars[idx].end, nc: !!p.nc, root: p.root, minor: p.minor, conf: p.conf, name: p.nc ? 'N.C.' : noteName(p.root, flats) + (p.minor ? 'm' : '') };
  });
  onP(1, 'Done');
  return { bpm: Math.round(bpm * 10) / 10, bpmConf: bpmConf, key: key, keyName: key.name, beatsPerBar: bpb, bars: chords, duration: maxN / sr, frames: { chroma: chroma, energy: energy, hop: H2, N: N2, sr: sr } };
}

// Chord guesses for time ranges (cells of the beat grid) from the chroma frames that analyzeAudio returns.
// ranges: [[t0,t1],...]. Returns [{nc, root, minor, conf, name}] with names spelled for keyName.
function chordsForRanges(frames, ranges, keyName) {
  var flats = keyName ? usesFlats(keyName) : false;
  return ranges.map(function (r) {
    var acc = new Float32Array(12), n = 0, en = 0;
    var from = r[0] + 0.15 * (r[1] - r[0]);
    var f0 = Math.max(0, Math.floor((from * frames.sr - frames.N / 2) / frames.hop)), nfr = frames.chroma.length;
    for (var f = f0; f < nfr; f++) {
      var fs = (f * frames.hop + frames.N / 2) / frames.sr;
      if (fs >= r[1]) break;
      if (fs >= from) { for (var q = 0; q < 12; q++) acc[q] += frames.chroma[f][q]; en += frames.energy[f]; n++; }
    }
    if (!n || en / n < 1e-7) return { nc: true, root: -1, minor: false, conf: 0, name: 'N.C.' };
    var best = 0, bs = -1, second = -1;
    for (var s = 0; s < TEMPLATES.length; s++) {
      var e = cosSim(acc, TEMPLATES[s].v);
      if (e > bs) { second = bs; bs = e; best = s; } else if (e > second) second = e;
    }
    var conf = Math.max(0, Math.min(1, (bs - 0.55) / 0.35)) * (0.6 + 0.4 * Math.min(1, (bs - second) * 8));
    var T = TEMPLATES[best];
    return { nc: false, root: T.root, minor: T.minor, conf: conf, name: noteName(T.root, flats) + (T.minor ? 'm' : '') };
  });
}

// Turn analysis bars into chart text, shifted into targetKey (song key) if given.
function draftChart(bars, fromKeyName, toKeyName) {
  var shift = toKeyName ? semitoneShift(fromKeyName, toKeyName) : 0;
  var flats = usesFlats(toKeyName || fromKeyName);
  var names = bars.map(function (b) {
    if (b.nc) return 'N.C.';
    return noteName(b.root + shift, flats) + (b.minor ? 'm' : '');
  });
  var out = [];
  for (var i = 0; i < names.length; i += 8) {
    out.push('[Part ' + (i / 8 + 1) + '] ' + names.slice(i, i + 8).map(function (n) { return '| ' + n + ' '; }).join('') + '|');
  }
  return out.join('\n');
}

/* ---------- dates for display ---------- */
var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(iso, withYear) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return iso || '';
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()] + (withYear ? ' ' + d.getFullYear() : '');
}

/* ====================================================================
   Lead sheet model (v3): typed bar syntax, transposing, grid math,
   chart -> sheet conversion, storage rows for the wsheets tab.
   ==================================================================== */

/* ---------- time signatures ---------- */
function parseTime(t) {
  var m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(String(t || '4/4'));
  if (!m) return { n: 4, d: 4 };
  var n = Number(m[1]), d = Number(m[2]);
  if (!n || (d !== 2 && d !== 4 && d !== 8)) return { n: 4, d: 4 };
  return { n: n, d: d };
}
// sub = units per whole note (8 means eighths, 16 means sixteenths).
function timeInfo(time, sub) {
  sub = sub || 8;
  var t = parseTime(time);
  var unitsPerQuarter = sub / 4, unitsPerEighth = sub / 8;
  var units = t.d === 4 ? t.n * unitsPerQuarter : t.d === 8 ? t.n * unitsPerEighth : t.n * unitsPerQuarter * 2;
  var compound = t.d === 8 && t.n % 3 === 0 && t.n > 3;
  var bu = compound ? 3 * unitsPerEighth : t.d === 4 ? unitsPerQuarter : t.d === 8 ? unitsPerEighth : unitsPerQuarter * 2;
  return { n: t.n, d: t.d, sub: sub, units: units, bu: bu, beats: Math.round(units / bu), compound: compound, time: t.n + '/' + t.d };
}

// One bar's own length (`len`) inside the meter in force. odd is true only when it really differs.
function barTi(len, meter, sub) {
  var m = timeInfo(meter, sub);
  if (!len) return m;
  var ti = timeInfo(len, sub);
  // a 3/8 bar in a 6/8 song is one dotted beat, not three short ones
  if (m.compound && ti.d === 8 && ti.n % 3 === 0 && !ti.compound) { ti.bu = 3 * (ti.sub / 8); ti.beats = ti.n / 3; ti.compound = true; }
  ti.odd = ti.time !== m.time;
  return ti;
}
var LEN_OTHER = ['7/8', '5/8'];
// the lengths one bar can have in this meter: {main: [...], other: [...]}
function lenChoices(meter) {
  return parseTime(meter).d === 8 ? { main: ['3/8', '6/8', '9/8', '12/8'], other: LEN_OTHER } : { main: ['1/4', '2/4', '3/4', '4/4', '5/4', '6/4', '7/4'], other: [] };
}
function lenLabel(len, meter) {
  var t = parseTime(len || meter);
  return t.d === 4 ? t.n + (t.n === 1 ? ' beat' : ' beats') : t.n + '/' + t.d;
}
// one step shorter (-1) or longer (+1). Returns the new len, null for "same as the song".
function lenStep(len, meter, dir) {
  var m = timeInfo(meter, 8), list = parseTime(meter).d === 8 ? ['3/8', '5/8', '6/8', '7/8', '9/8', '12/8'] : lenChoices(meter).main;
  var cur = barTi(len, meter, 8).units, next = null;
  list.forEach(function (x) {
    var u = timeInfo(x, 8).units;
    if (dir > 0 && u > cur && next == null) next = x;
    if (dir < 0 && u < cur) next = x;
  });
  if (next == null) return len || null;
  return next === m.time ? null : next;
}
// the short bar added in one tap: two beats, or half a bar in x/8
function shortLen(meter) {
  var m = timeInfo(meter, 8);
  if (m.d === 8) return m.n >= 12 ? '6/8' : '3/8';
  return m.n === 2 && m.d === 4 ? '1/4' : '2/4';
}
// Give a bar its own length (null = the meter). Chords and hits past the end are removed. Returns {chords, hits}.
function setBarLen(bar, len, meter, sub) {
  var before = barTi(bar.len, meter, sub).units;
  if (bar.pickup && bar.units) before = bar.units;
  var ti = barTi(len, meter, sub), units = ti.units, lost = { chords: 0, hits: 0 };
  if (len && ti.odd) bar.len = ti.time; else delete bar.len;
  delete bar.pickup; delete bar.units;
  var ch = bar.ch || [];
  bar.ch = ch.filter(function (c) { return c.at < units; });
  lost.chords = ch.length - bar.ch.length;
  var ev = bar.ev || [];
  if (!ev.length) return lost;
  if (units < before) {
    var cut = ev.filter(function (e) { return e.at >= units; });
    lost.hits = cut.filter(function (e) { return (e.k === 'h' && !e.tie) || e.k === 'n'; }).length;
    bar.ev = ev.filter(function (e) { return e.at < units; });
    bar.ev.forEach(function (e) { if (e.at + e.d > units) { e.d = units - e.at; delete e.tie; } });
  } else if (units > before) {
    for (var u = before; u < units;) { var d = Math.min(ti.bu - (u % ti.bu), units - u); bar.ev.push({ at: u, d: d, k: 's' }); u += d; }
  }
  return lost;
}
function lostText(lost) {
  var bits = [], n = lost.chords + lost.hits;
  if (lost.chords) bits.push(lost.chords + (lost.chords === 1 ? ' chord' : ' chords'));
  if (lost.hits) bits.push(lost.hits + (lost.hits === 1 ? ' hit' : ' hits'));
  if (!n) return '';
  return bits.join(' and ') + ' did not fit and ' + (n === 1 ? 'was' : 'were') + ' removed. Undo brings ' + (n === 1 ? 'it' : 'them') + ' back.';
}

function emptySheet(key, time, tempo) {
  var k = parseKey(key) || parseKey('C');
  return { v: 1, key: key || 'C', mode: k.minor ? 'minor' : 'major', time: time || '4/4', tempo: tempo || 90, sub: 8, bars: [] };
}

// Resolve key, time and tempo in force for every bar.
function resolveBars(sheet) {
  var key = sheet.key || 'C', time = sheet.time || '4/4', tempo = sheet.tempo || 0, sub = sheet.sub || 8;
  return (sheet.bars || []).map(function (b, i) {
    if (b.key) key = b.key;
    if (b.time) time = b.time;
    if (b.tempo) tempo = b.tempo;
    var m = timeInfo(time, sub), ti = b.len ? barTi(b.len, time, sub) : m;
    if (!b.len && b.pickup && b.units) ti = Object.assign({}, ti, { units: b.units, beats: Math.max(1, Math.round(b.units / ti.bu)) });
    // meter and mbu are what is in force for the song. Tempo counts in mbu, also inside an odd bar.
    var rb = { i: i, bar: b, key: key, time: b.len ? ti.time : time, meter: time, mbu: m.bu, tempo: tempo, units: ti.units, bu: ti.bu, beats: ti.beats, compound: ti.compound, sub: sub, n: ti.n, d: ti.d };
    if (ti.odd) rb.odd = true;
    return rb;
  });
}

/* ---------- chord symbols ---------- */
function normChordSym(s) {
  return String(s || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/[Δ△]/g, 'maj').replace(/∅/g, 'm7b5').replace(/^N\.?C\.?$/i, 'N.C.');
}
function isChordSym(s) {
  s = normChordSym(s);
  if (s === 'N.C.') return true;
  var m = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(s);
  if (!m) return false;
  return new RegExp('^(?:maj|min|dim|aug|sus|add|alt|m|M|\\+|°|ø|-|\\d+|[#b]\\d+|\\(|\\))*$').test(m[2]);
}
function chordRoot(s) {
  s = normChordSym(s);
  var m = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(s);
  if (!m) return null;
  return { root: noteIndex(m[1]), qual: m[2], bass: m[3] ? noteIndex(m[3]) : -1, rootName: m[1], bassName: m[3] || '' };
}
function transposeChordSym(s, semis, flats) {
  s = normChordSym(s);
  var c = chordRoot(s);
  if (!c) return s;
  var r = noteName(c.root + semis, flats), sl = c.bass >= 0 ? slashNames(r, c.qual, c.bass + semis, flats) : null;
  return sl ? sl[0] + c.qual + '/' + sl[1] : r + c.qual;
}
// Pieces for drawing: root letter, accidental glyph, inline minor, superscript text, bass.
function chordParts(s, o) {
  o = o || {};
  s = normChordSym(s);
  if (s === 'N.C.') return { nc: true, root: 'N.C.', acc: '', minor: '', sup: '', bass: '', bassAcc: '' };
  var c = chordRoot(s);
  if (!c) return { nc: false, root: s, acc: '', minor: '', sup: '', bass: '', bassAcc: '' };
  var q = c.qual, minor = '';
  var mm = /^(m|min|-)(?!aj)/.exec(q);
  if (/^m7b5/.test(q)) { q = 'ø7' + q.slice(4); mm = null; }
  if (mm) { minor = 'm'; q = q.slice(mm[1].length); }
  var tri = o.triangle !== false;
  q = q.replace(/^maj/, tri ? 'Δ' : 'maj').replace(/^M(?=\d)/, tri ? 'Δ' : 'maj');
  q = q.replace(/dim/g, '°').replace(/b(\d)/g, '♭$1').replace(/#(\d)/g, '♯$1').replace(/^\+/, '+');
  var sl = c.bassName ? slashNames(c.rootName, c.qual, c.bass, /b/.test(c.bassName)) : null; // also respells an older stored E/Ab
  var rn = sl ? sl[0] : c.rootName, bn = sl ? sl[1] : '';
  var bass = bn.charAt(0), bassAcc = bn.slice(1).replace('#', '♯').replace('b', '♭');
  return { nc: false, root: rn.charAt(0), acc: rn.slice(1).replace('#', '♯').replace('b', '♭'), minor: minor, sup: q, bass: bass, bassAcc: bassAcc };
}
function chordDisplay(s, o) {
  var p = chordParts(s, o);
  return p.nc ? 'N.C.' : p.root + p.acc + p.minor + p.sup + (p.bass ? '/' + p.bass + p.bassAcc : '');
}
// Chord as Roman numerals, relative to the major key (the relative major in a minor key). Same pieces as chordParts
// so it is drawn the same way: root is the numeral, sup the extension, bass a numeral. I, ii, V sup 7, V/VII, ♭VII.
var NUMERAL = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII' };
function numeral(pc, ref) { var d = degree(pc, ref); return d.slice(0, -1).replace('b', '♭').replace('#', '♯') + NUMERAL[d.slice(-1)]; }
function nashParts(s, keyStr, o) {
  var p = chordParts(s, o), c = chordRoot(s), k = parseKey(keyStr);
  if (p.nc || !c || !k) return p;
  var ref = relMajorRoot(k.root, k.minor);
  var bd = c.bass >= 0 ? bassDegree(degree(c.root, ref).slice(-1) - 1, mod12(c.bass - c.root), c.qual, c.bass - ref) : null;
  p.root = numeral(c.root, ref); p.acc = ''; p.bassAcc = '';
  if (p.minor || /^[°ø]/.test(p.sup)) p.root = p.root.replace(/[IV]+$/, function (x) { return x.toLowerCase(); });
  p.minor = '';
  p.bass = c.bass < 0 ? '' : bd ? bd.acc.replace('b', '♭').replace('#', '♯') + NUMERAL[bd.n] : numeral(c.bass, ref);
  p.sup = p.sup.replace(/^Maj/, (o && o.triangle === false) ? 'maj' : 'Δ').replace(/^aug/, '+');
  return p;
}
function nashSym(s, keyStr) {
  if (normChordSym(s) === 'N.C.') return 'N.C.';
  if (!chordRoot(s) || !parseKey(keyStr)) return s;
  var p = nashParts(s, keyStr);
  return p.root + p.minor + p.sup + (p.bass ? '/' + p.bass : '');
}
var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
function romanFor(s, keyStr) {
  var c = chordRoot(s), k = parseKey(keyStr);
  if (!c || !k) return '';
  var ref = relMajorRoot(k.root, k.minor), d = mod12(c.root - ref);
  var map = { 0: [0, ''], 1: [1, 'b'], 2: [1, ''], 3: [2, 'b'], 4: [2, ''], 5: [3, ''], 6: [3, '#'], 7: [4, ''], 8: [5, 'b'], 9: [5, ''], 10: [6, 'b'], 11: [6, ''] };
  var e = map[d], num = ROMAN[e[0]], q = c.qual;
  var minorQ = /^(m|min|dim|ø|°)(?!aj)/.test(q);
  if (minorQ) num = num.toLowerCase();
  var out = (e[1] === 'b' ? '♭' : e[1] === '#' ? '♯' : '') + num;
  if (/^(dim|°)/.test(q)) out += '°'; else if (/^ø|m7b5/.test(q)) out += 'ø';
  if (/7/.test(q) && !/maj|ø|dim7|°7/.test(q)) out += '⁷';
  if (c.bass >= 0 && c.bass !== c.root) {
    var iv = mod12(c.bass - c.root);
    if (iv === 3 || iv === 4) out += '⁶'; else if (iv === 7) out += '⁶₄';
  }
  return out;
}

/* ---------- pitches ---------- */
function pitchMidi(p) {
  var m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(String(p || '').replace(/♯/g, '#').replace(/♭/g, 'b'));
  if (!m) return null;
  var base = NAT[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return (Number(m[3]) + 1) * 12 + base;
}
function midiPitch(midi, flats) {
  var pc = mod12(midi), oct = Math.floor(midi / 12) - 1;
  return noteName(pc, flats) + oct;
}
function transposePitch(p, semis, flats) {
  var m = pitchMidi(p);
  return m == null ? p : midiPitch(m + semis, flats);
}

/* ---------- transposing a whole sheet ---------- */
function signedShift(from, to) {
  var s = semitoneShift(from, to);
  return s > 6 ? s - 12 : s;
}
function transposeSheet(sheet, semis, targetKey) {
  var out = JSON.parse(JSON.stringify(sheet));
  if (!semis && !targetKey) return out;
  semis = semis || 0;
  var tk = targetKey || transposeKeyName(sheet.key, semis);
  out.key = tk;
  var kk = parseKey(tk); if (kk) out.mode = kk.minor ? 'minor' : 'major';
  var curKey = tk;
  (out.bars || []).forEach(function (b, i) {
    if (b.key) {
      var src = sheet.bars[i].key;
      // keep an explicit accidental style of the target when the tonic matches the sheet tonic
      b.key = transposeKeyName(src, semis);
      curKey = b.key;
    }
    var flats = usesFlats(curKey);
    (b.ch || []).forEach(function (c) { c.c = transposeChordSym(c.c, semis, flats); });
    (b.ev || []).forEach(function (e) { if (e.p && e.p.length) e.p = e.p.map(function (p) { return transposePitch(p, semis, flats); }); });
  });
  return out;
}
function sheetToKey(sheet, key) {
  if (!key || !parseKey(key)) return sheet;
  var s = signedShift(sheet.key, key);
  if (!s && sheet.key === key) return sheet;
  return transposeSheet(sheet, s, key);
}

/* ---------- typed bar syntax ---------- */
/*
  One token per beat, separated by spaces. A beat can be split with commas: "A,B" is A on the beat and B on the "and".
    E        chord on this beat, comp slash
    E!       chord as a hit (stab)
    !        hit with no new chord
    ^B/D#    push: the chord lands one subdivision early, tied into this beat
    .        hold: continue the last chord (comp keeps one slash per beat, a hit is lengthened)
    r        rest
    %        repeat the previous bar (whole bar)
  Bar lines: | || |: :| |]   Before a bar: [A Intro] rehearsal mark, 1. or 2. ending. (text) is a cue.
  <2/4> at the start of a bar: only this bar has that length.
*/
function splitBeats(str) {
  return String(str || '').trim().split(/\s+/).filter(Boolean);
}

var LEN_RE = /<\s*(\d+\s*\/\s*\d+)\s*>/;
// Parse the content of ONE bar. ctx: {units, bu, meter?, sub?}. Returns {bar:{ch,ev,rep?,text?,mark?,label?,ending?}, errors:[], warnings:[]}
function parseBarText(text, ctx) {
  var errors = [], warnings = [], bar = {}, units = ctx.units, bu = ctx.bu;
  var s = String(text || '');
  // this bar's own length. Without the token the bar has the meter in force.
  var ln = LEN_RE.exec(s);
  if (ln) s = s.replace(LEN_RE, ' ');
  if (ln || (ctx.meter && ctx.odd)) {
    var sub = ctx.sub || 8, t = ln ? barTi(ln[1].replace(/\s/g, ''), ctx.meter || '4/4', sub) : timeInfo(ctx.meter, sub);
    units = t.units; bu = t.bu;
    if (t.odd) bar.len = t.time;
  }
  // rehearsal mark
  var mk = /^\s*\[([^\]]*)\]\s*/.exec(s);
  if (mk) {
    s = s.slice(mk[0].length);
    var ws = mk[1].trim().split(/\s+/);
    if (ws[0] && /^[A-Z]$/.test(ws[0])) { bar.mark = ws[0]; if (ws.length > 1) bar.label = ws.slice(1).join(' '); }
    else if (mk[1].trim()) { bar.label = mk[1].trim(); bar.mark = '*'; }
  }
  var en = /^\s*([12])\.\s+/.exec(s);
  if (en) { bar.ending = en[1] + '.'; s = s.slice(en[0].length); }
  s = s.replace(/\(([^)]*)\)/g, function (all, t) { if (t.trim()) bar.text = bar.text ? bar.text + ' ' + t.trim() : t.trim(); return ' '; });
  var toks = splitBeats(s);
  if (toks.length === 1 && toks[0] === '%') { bar.rep = '%'; bar.ch = []; bar.ev = []; return { bar: bar, errors: errors, warnings: warnings }; }
  if (!toks.length) { return { bar: Object.assign(bar, { ch: [], ev: [] }), errors: ['Empty bar'], warnings: warnings }; }
  var beats = Math.round(units / bu);
  if (toks.length > beats) errors.push('Too many beats: ' + toks.length + ' for ' + beats + '. Use "A,B" to split a beat.');
  var ch = [], ev = [], last = null;
  function addEv(e) { ev.push(e); last = e; return e; }
  toks.slice(0, beats).forEach(function (tok, b) {
    var parts = tok.split(','), start = b * bu;
    if (bu % parts.length !== 0) { errors.push('Beat ' + (b + 1) + ' has ' + parts.length + ' parts, too many for the grid.'); parts = [parts[0]]; }
    var len = bu / parts.length;
    parts.forEach(function (p, j) {
      var u = start + j * len;
      if (p === '' || p === '.') {
        if (last && last.k === 'h' && last.at + last.d === u) last.d += len;
        else if (last && last.k === 's' && last.at + last.d === u && Math.floor(last.at / bu) === Math.floor(u / bu)) last.d += len;
        else if (last && last.k === 's') addEv({ at: u, d: len, k: 's' });
        else addEv({ at: u, d: len, k: 'r' });
        return;
      }
      if (p === 'r' || p === 'R') { addEv({ at: u, d: len, k: 'r' }); return; }
      if (p === '!') { addEv({ at: u, d: len, k: 'h' }); return; }
      var push = false, hit = false, sym = p;
      if (sym.charAt(0) === '^') { push = true; sym = sym.slice(1); }
      if (/!$/.test(sym)) { hit = true; sym = sym.slice(0, -1); }
      if (!isChordSym(sym)) { errors.push('"' + p + '" is not a chord. Use r for a rest or . to hold.'); addEv({ at: u, d: len, k: 'r' }); return; }
      sym = normChordSym(sym);
      if (push && u === 0) { warnings.push('A push on beat 1 needs the chord in the bar before. Written as a hit.'); push = false; hit = true; }
      if (push) {
        if (last && last.at + last.d === u) { last.d -= 1; if (last.d <= 0) { ev.pop(); last = ev[ev.length - 1] || null; } }
        ch.push({ at: u - 1, c: sym });
        ev.push({ at: u - 1, d: 1, k: 'h', tie: true });
        addEv({ at: u, d: len, k: 'h' });
        return;
      }
      ch.push({ at: u, c: sym });
      addEv({ at: u, d: len, k: hit ? 'h' : 's' });
    });
  });
  while (toks.length < beats) {
    var u2 = toks.length * bu;
    if (last && last.k === 'h' && last.at + last.d === u2) last.d += bu;
    else if (last && last.k === 's') addEv({ at: u2, d: bu, k: 's' });
    else addEv({ at: u2, d: bu, k: 'r' });
    toks.push('.');
  }
  bar.ch = ch; bar.ev = ev;
  return { bar: bar, errors: errors, warnings: warnings };
}

function defaultEvents(units, bu) {
  var out = [];
  for (var u = 0; u < units; u += bu) out.push({ at: u, d: Math.min(bu, units - u), k: 's' });
  return out;
}

function evSorted(bar, ctx) {
  var ev = (bar.ev && bar.ev.length) ? bar.ev.slice() : defaultEvents(ctx.units, ctx.bu);
  return ev.sort(function (a, b) { return a.at - b.at; });
}

function chordStrFor(c, hit) { return c + (hit ? '!' : ''); }

// Bar content as text (no bar lines). Pitches and details that the text cannot hold are not written.
function barToText(bar, ctx) {
  var pre = bar.len ? '<' + bar.len + '> ' : '';
  if (bar.rep === '%') return pre + '%';
  var units = ctx.units, bu = ctx.bu, beats = Math.round(units / bu);
  var ev = evSorted(bar, ctx), chAt = {}, evAt = {};
  (bar.ch || []).forEach(function (c) { chAt[c.at] = c.c; });
  ev.forEach(function (e) { evAt[e.at] = e; });
  // pushes: a one-unit tied hit just before a beat, with its chord
  var push = {}, skip = {};
  ev.forEach(function (e) {
    if (e.k === 'h' && e.d === 1 && e.tie && (e.at + 1) % bu === 0 && chAt[e.at] != null && evAt[e.at + 1]) {
      push[(e.at + 1) / bu] = chAt[e.at]; skip[e.at] = true;
    }
  });
  var out = [];
  for (var b = 0; b < beats; b++) {
    var start = b * bu, offs = [];
    for (var u = start + 1; u < start + bu; u++) if (!skip[u] && (chAt[u] != null || evAt[u])) offs.push(u - start);
    var nparts = 1;
    if (offs.length) {
      var cand = [2, 4, bu].filter(function (n, i, a) { return bu % n === 0 && a.indexOf(n) === i; }).sort(function (x, y) { return x - y; });
      nparts = bu;
      for (var ci = 0; ci < cand.length; ci++) {
        var sz = bu / cand[ci];
        if (offs.every(function (o) { return o % sz === 0; })) { nparts = cand[ci]; break; }
      }
    }
    var sz2 = bu / nparts, toks = [];
    for (var j = 0; j < nparts; j++) {
      var uu = start + j * sz2, e2 = evAt[uu], c2 = chAt[uu], tok;
      if (j === 0 && push[b]) tok = '^' + push[b];
      else if (c2 != null && !skip[uu]) tok = chordStrFor(c2, e2 && e2.k === 'h');
      else if (e2 && !skip[uu]) tok = e2.k === 'r' ? 'r' : e2.k === 'h' ? '!' : '.';
      else tok = '.';
      // a hit with no chord that only continues the previous hit is a hold
      if (tok === '!' && j === 0 && !e2) tok = '.';
      toks.push(tok);
    }
    // a continuing slot written as "." after a hit that starts here is just a hold
    out.push(toks.join(','));
  }
  return pre + out.join(' ');
}

// Whole line(s) with bar lines, marks and endings. Returns text.
function barsToLine(rs, from, to) {
  var parts = [];
  for (var i = from; i < to; i++) {
    var r = rs[i], b = r.bar, s = '';
    var prevRep = i > from ? rs[i - 1].bar.repEnd : false;
    parts.push(b.repStart ? '|:' : (i === from || prevRep ? '|' : '|'));
    var pre = '';
    if (b.mark) pre += '[' + (b.mark === '*' ? '' : b.mark + (b.label ? ' ' : '')) + (b.label || '') + '] ';
    if (b.ending) pre += b.ending + ' ';
    var cue = b.text ? ' (' + b.text + ')' : '';
    parts.push(' ' + pre + barToText(b, r) + cue + ' ');
    if (b.repEnd) parts.push(':|');
    else if (b.final) parts.push('|]');
    else if (b.double) parts.push('||');
  }
  var s2 = parts.join('');
  if (!/(\||\]|:\|)$/.test(s2)) s2 += '|';
  return s2;
}

// Parse text with several bars. ctxFn(barIndexInOutput) -> {units, bu}. Returns {bars, errors, warnings}.
function parseBars(text, ctxFn) {
  var errors = [], warnings = [], bars = [];
  String(text || '').split(/\n/).forEach(function (line) {
    var tokens = line.split(/(\|\||\|:|:\||\|\]|\|)/);
    // tokens: content, bl, content, bl ...
    var pendingStart = false, any = false, pendingPrefix = '';
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (i % 2 === 1) {
        if (t === '|:') pendingStart = true;
        else if (bars.length) {
          var lastB = bars[bars.length - 1];
          if (lastB._lineOpen) {
            if (t === ':|') lastB.repEnd = true; else if (t === '|]') lastB.final = true; else if (t === '||') lastB.double = true;
            lastB._lineOpen = false;
          }
        }
        continue;
      }
      if (!t.trim()) continue;
      if (/^\s*(\[[^\]]*\]\s*)?([12]\.\s*)?(<[^>]*>\s*)?$/.test(t)) { pendingPrefix += t; continue; }
      t = pendingPrefix + t; pendingPrefix = '';
      var ctx = ctxFn(bars.length);
      var r = parseBarText(t, ctx);
      r.errors.forEach(function (e) { errors.push('Bar ' + (bars.length + 1) + ': ' + e); });
      r.warnings.forEach(function (e) { warnings.push('Bar ' + (bars.length + 1) + ': ' + e); });
      var nb = r.bar;
      if (pendingStart) { nb.repStart = true; pendingStart = false; }
      nb._lineOpen = true;
      bars.push(nb); any = true;
    }
  });
  bars.forEach(function (b) { delete b._lineOpen; });
  return { bars: bars, errors: errors, warnings: warnings };
}

function sheetToText(sheet) {
  var rs = resolveBars(sheet), lines = [], from = 0;
  for (var i = 1; i <= rs.length; i++) {
    if (i === rs.length || rs[i].bar.mark) { lines.push(barsToLine(rs, from, i)); from = i; }
  }
  return lines.join('\n');
}

/* ---------- sections, roadmap ---------- */
function sheetSections(sheet) {
  var out = [], cur = null;
  (sheet.bars || []).forEach(function (b, i) {
    if (b.mark || !cur) {
      cur = { mark: b.mark || '', label: b.label || (b.mark ? '' : 'Start'), from: i, to: i };
      out.push(cur);
    }
    cur.to = i;
  });
  return out;
}
function isChorusLabel(l) { return /(chorus|reff?|refrain|tag)/i.test(l || ''); }
function chorusBarRange(sheet) {
  var secs = sheetSections(sheet).filter(function (s) { return isChorusLabel(s.label); });
  return secs;
}

/* ---------- migration: old chart text -> sheet ---------- */
function chartToSheet(chart, songKey, time, tempo) {
  var model = parseChart(chart);
  var key = (parseKey(songKey) ? songKey : (firstChordKey(model) ? keyLabel(firstChordKey(model).root, firstChordKey(model).minor) : 'C'));
  var sheet = emptySheet(key, time || '4/4', tempo || 0);
  var ti = timeInfo(sheet.time, sheet.sub);
  var pendingKey = null, markCode = 65, curKey = key;
  model.forEach(function (n) {
    if (n.type === 'mod') {
      var nk = n.key;
      if (!nk && n.delta != null) { var ck = parseKey(curKey); if (ck) nk = { root: mod12(ck.root + n.delta), minor: ck.minor }; }
      if (nk) { pendingKey = keyLabel(nk.root, nk.minor); curKey = pendingKey; }
      return;
    }
    if (n.type !== 'sec') return;
    var first = sheet.bars.length, rep = n.rep || 0;
    n.bars.forEach(function (b, bi) {
      var bar = { ch: [], ev: [] }, cs = b.chords, cnt = cs.length;
      if (bi === 0) {
        bar.mark = String.fromCharCode(Math.min(90, markCode++));
        if (n.name) bar.label = n.name;
        if (pendingKey) { bar.key = pendingKey; pendingKey = null; }
        if (n.cues.length) bar.text = n.cues.join(' ');
        if (rep > 1) bar.repStart = true;
      }
      var slots = ti.beats;
      for (var u = 0; u < ti.units; u += ti.bu) bar.ev.push({ at: u, d: ti.bu, k: 's' });
      cs.forEach(function (c, ci) {
        var beat = Math.min(slots - 1, Math.floor(ci * slots / cnt)), at = beat * ti.bu;
        var rn = c.nc ? '' : noteName(c.root, usesFlats(curKey));
        var sl = !c.nc && c.bass >= 0 ? slashNames(rn, c.qual, c.bass, usesFlats(curKey)) : null;
        var sym = c.nc ? 'N.C.' : sl ? sl[0] + c.qual + '/' + sl[1] : rn + c.qual;
        if (c.push && at > 0) {
          bar.ch.push({ at: at - 1, c: sym });
          var prev = bar.ev.filter(function (e) { return e.at + e.d === at; })[0];
          if (prev && prev.d > 1) prev.d -= 1;
          bar.ev.push({ at: at - 1, d: 1, k: 'h', tie: true });
          bar.ev.forEach(function (e) { if (e.at === at) e.k = 'h'; });
        } else {
          bar.ch.push({ at: at, c: sym });
          if (c.hit) bar.ev.forEach(function (e) { if (e.at === at) e.k = 'h'; });
        }
      });
      bar.ev.sort(function (x, y) { return x.at - y.at; });
      if (bi === n.bars.length - 1 && rep > 1) { bar.repEnd = true; bar.times = rep; }
      sheet.bars.push(bar);
    });
    if (first === sheet.bars.length) return;
  });
  if (sheet.bars.length) sheet.bars[sheet.bars.length - 1].final = true;
  return sheet;
}

/* ---------- beat grid: bar start times ---------- */
// grid = {b:[bar start seconds...], end: seconds of the end of the last bar}
// beatsPerBar: one number, or a list with the beats of each bar (odd bars)
function beatsBefore(beatsPerBar, i) {
  if (!Array.isArray(beatsPerBar)) return i * (beatsPerBar || 4);
  var n = 0;
  for (var k = 0; k < i; k++) n += beatsPerBar[Math.min(k, beatsPerBar.length - 1)] || 4;
  return n;
}
function gridFromTempo(bpm, firstDownbeat, bars, beatsPerBar, duration) {
  var beatSec = 60 / bpm, b = [];
  for (var i = 0; i < bars; i++) b.push(round3(firstDownbeat + beatsBefore(beatsPerBar, i) * beatSec));
  return { b: b, end: round3(firstDownbeat + beatsBefore(beatsPerBar, bars) * beatSec) };
}
function round3(x) { return Math.round(x * 1000) / 1000; }
function gridBarAt(grid, t) {
  var b = grid && grid.b;
  if (!b || !b.length) return { bar: -1, frac: 0 };
  if (t < b[0]) return { bar: -1, frac: 0 };
  var lo = 0, hi = b.length - 1;
  while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (b[mid] <= t) lo = mid; else hi = mid - 1; }
  var end = lo + 1 < b.length ? b[lo + 1] : (grid.end || (b[lo] + (b[lo] - (b[lo - 1] || 0)) || b[lo] + 2));
  var frac = (t - b[lo]) / Math.max(0.001, end - b[lo]);
  if (lo === b.length - 1 && t > end) return { bar: -1, frac: 1, over: true };
  return { bar: lo, frac: Math.min(1, Math.max(0, frac)) };
}
function gridTimeAt(grid, bar, frac) {
  var b = grid && grid.b;
  if (!b || !b.length) return 0;
  bar = Math.max(0, Math.min(b.length, bar));
  var start = bar < b.length ? b[bar] : grid.end;
  var end = bar + 1 < b.length ? b[bar + 1] : (grid.end || start + 2);
  return start + (frac || 0) * (end - start);
}
function gridBarEnd(grid, bar) { return gridTimeAt(grid, bar + 1, 0); }
// Taps on bar 1s while the audio plays. taps: seconds. firstBar: index of the first tapped bar. Fills the rest.
function gridFromTaps(taps, firstBar, totalBars, duration) {
  var t = taps.slice().sort(function (a, b) { return a - b; });
  if (!t.length) return null;
  var iv = [];
  for (var i = 1; i < t.length; i++) iv.push(t[i] - t[i - 1]);
  var med = iv.length ? iv.slice().sort(function (a, b) { return a - b; })[Math.floor(iv.length / 2)] : 2;
  var b = [], k;
  for (k = 0; k < totalBars; k++) {
    var rel = k - firstBar;
    if (rel >= 0 && rel < t.length) b.push(t[rel]);
    else if (rel < 0) b.push(t[0] + rel * med);
    else b.push(t[t.length - 1] + (rel - t.length + 1) * med);
  }
  b = b.map(round3);
  return { b: b, end: round3(b[b.length - 1] + med) };
}
function gridFromAnalysis(a, totalBars) {
  if (!a || !a.bars || !a.bars.length) return null;
  var starts = a.bars.map(function (x) { return x.start; });
  var med = a.bars[0].end - a.bars[0].start;
  var b = starts.slice(0, totalBars);
  while (b.length < totalBars) b.push(b[b.length - 1] + med);
  b = b.map(round3);
  return { b: b, end: round3(b[b.length - 1] + med) };
}
// Shift every bar start so that bar k starts at time t (keeps spacing)
function gridSetBar(grid, k, t) {
  var d = t - grid.b[k];
  return { b: grid.b.map(function (x) { return round3(x + d); }), end: round3(grid.end + d) };
}
// Change the spacing: scale around bar 0 so the bar length becomes barSec
function gridSetTempo(grid, bpm, beatsPerBar) {
  var beatSec = 60 / bpm, t0 = grid.b[0];
  var b = grid.b.map(function (x, i) { return round3(t0 + beatsBefore(beatsPerBar, i) * beatSec); });
  return { b: b, end: round3(t0 + beatsBefore(beatsPerBar, grid.b.length) * beatSec) };
}
function parseGrid(s) {
  try { var g = typeof s === 'string' ? JSON.parse(s || 'null') : s; return g && Array.isArray(g.b) && g.b.length ? g : null; } catch (e) { return null; }
}

/* ---------- storage rows for the wsheets tab ---------- */
var SHEET_COLS = ['id', 'part', 'data', 'updated', 'deleted'];
var SHEET_PART = 40000, SHEET_MAX = 300000;

async function deflateBytes(bytes) {
  if (typeof CompressionStream !== 'undefined') return streamBytes('c', bytes);
  if (typeof require === 'function') { try { return new Uint8Array(require('zlib').deflateRawSync(Buffer.from(bytes))); } catch (e) { /* fall through */ } }
  return null;
}
async function inflateBytes(bytes) {
  if (typeof DecompressionStream !== 'undefined') return streamBytes('d', bytes);
  return new Uint8Array(require('zlib').inflateRawSync(Buffer.from(bytes)));
}
// -> {rows, size} or throws Error with a plain message
async function packSheet(id, sheet, updated) {
  var json = JSON.stringify(sheet), bytes = new TextEncoder().encode(json);
  var z = await deflateBytes(bytes), data = z ? 'z' + bytesToB64u(z) : 'r' + bytesToB64u(bytes);
  if (data.length > SHEET_MAX) throw new Error('This lead sheet is too big to save (' + Math.round(data.length / 1000) + ' KB of ' + Math.round(SHEET_MAX / 1000) + ' KB). Split it into two songs.');
  var rows = [], n = Math.max(1, Math.ceil(data.length / SHEET_PART));
  for (var i = 0; i < n; i++) rows.push({ id: id, part: String(i), data: data.slice(i * SHEET_PART, (i + 1) * SHEET_PART), updated: updated || nowISO(), deleted: '' });
  return { rows: rows, size: data.length };
}
async function unpackSheet(rows) {
  var parts = rows.filter(function (r) { return r.deleted !== '1'; }).slice().sort(function (a, b) { return Number(a.part) - Number(b.part); });
  if (!parts.length) return null;
  var data = parts.map(function (r) { return r.data; }).join('');
  var kind = data.charAt(0), bytes = b64uToBytes(data.slice(1));
  if (kind === 'z') bytes = await inflateBytes(bytes); else if (kind !== 'r') throw new Error('Unknown sheet format');
  return JSON.parse(new TextDecoder().decode(bytes));
}
// Timestamps compare as instants, not strings ("...13Z" and "...13.500Z" differ as text).
function tsNum(x) { var n = Date.parse(x); return isNaN(n) ? (x ? -1 : -2) : n; }
function tsCmp(a, b) { var x = tsNum(a), y = tsNum(b); if (x === y && x === -1) return a < b ? -1 : a > b ? 1 : 0; return x < y ? -1 : x > y ? 1 : 0; }
// Decide what to do with the remote version `ru` of one song, given the local entry {u, b, j, w}.
// b = version this device last read or wrote, w = versions this device wrote itself, u = last local edit.
// Returns 'adopt' (take remote), 'conflict' (keep local as a copy, then take remote) or 'skip'.
function sheetSyncAction(loc, ru, handled) {
  if (!loc) return 'adopt';
  if (tsCmp(ru, loc.b || '') <= 0) return 'skip';
  if ((loc.w || []).some(function (x) { return tsCmp(x, ru) === 0; })) return 'skip';
  // a chart added from a file replaces whatever the Sheet held before the file was added
  if (loc.imp && tsCmp(ru, loc.imp) <= 0) return 'skip';
  var dirty = !loc.b || tsCmp(loc.u, loc.b) > 0;
  if (!dirty) return 'adopt';
  if (handled && handled === ru) return 'skip';
  return 'conflict';
}
// After a successful POST of version `wrote`: it becomes the base and is remembered as our own.
function sheetMarkWritten(loc, wrote) {
  var w = (loc.w || []).concat([wrote]).slice(-20);
  loc.w = w;
  if (tsCmp(wrote, loc.b || '') > 0) loc.b = wrote;
  return loc;
}
function groupSheetRows(rows) {
  var map = {}, order = [];
  (rows || []).forEach(function (r) {
    if (!r || !r.id) return;
    var id = String(r.id);
    if (!map[id]) { map[id] = { id: id, updated: '', parts: [] }; order.push(id); }
    var g = map[id];
    var c = tsCmp(String(r.updated || ''), g.updated);
    if (c > 0 || !g.parts.length) { g.updated = String(r.updated || ''); g.parts = [r]; }
    else if (c === 0) g.parts.push(r);
  });
  return order.map(function (id) { return map[id]; });
}
// Newer group wins as a whole, so parts of an old and a new version never mix.
function mergeSheetRows(local, remote) {
  var L = groupSheetRows(local), R = groupSheetRows(remote), map = {}, order = [];
  R.forEach(function (g) { map[g.id] = g; order.push(g.id); });
  L.forEach(function (g) {
    if (!map[g.id]) { map[g.id] = g; order.push(g.id); }
    else if (tsCmp(g.updated, map[g.id].updated) > 0) map[g.id] = g;
  });
  var out = [];
  order.forEach(function (id) { map[id].parts.slice().sort(function (a, b) { return Number(a.part) - Number(b.part); }).forEach(function (r) { out.push(normRow(r, SHEET_COLS)); }); });
  return out;
}

/* ---------- songs from a file (.worship) ---------- */
// 'WSB1', uint32 little-endian header length, JSON header, then the recordings back to back.
function parseBundle(buf) {
  var u = new Uint8Array(buf), damaged = 'This file is damaged or did not download completely.';
  function fail(m) { throw new Error(m); }
  if (u.length < 8 || String.fromCharCode(u[0], u[1], u[2], u[3]) !== 'WSB1') fail('This is not a Worship file.');
  var n = new DataView(buf).getUint32(4, true), start = 8 + n, header = null;
  if (start > u.length) fail(damaged);
  try { header = JSON.parse(new TextDecoder().decode(u.subarray(8, start))); } catch (e) { fail(damaged); }
  if (header && header.v > 1) fail('This file was made for a newer version of the app.');
  if (!header || header.v !== 1 || !Array.isArray(header.songs) || !header.songs.length) fail(damaged);
  var end = 0;
  header.songs.forEach(function (s) {
    if (!s || !s.id || typeof s.id !== 'string' || !s.title || typeof s.title !== 'string') fail(damaged);
    if (!s.sheet || !Array.isArray(s.sheet.bars) || !s.sheet.bars.length) fail(damaged);
    var a = s.audio;
    if (!a) return;
    if (!(a.off >= 0 && a.len > 0 && a.off === Math.floor(a.off) && a.len === Math.floor(a.len) && a.name)) fail(damaged);
    end = Math.max(end, a.off + a.len);
  });
  if (end !== u.length - start) fail(damaged);
  return { header: header, audioStart: start };
}

/* ---------- chart model for Learn and Stage: blocks, song map, lift ---------- */
function prettyChord(x) { // also shows an older stored E/Ab as E/G#
  var s = String(x || '').replace(/^([A-G][#b]?)([^\/]*)\/([A-G][#b]?)(?![#b])/, function (all, r, q, b) { var sl = slashNames(r, q, noteIndex(b), /b/.test(b)); return sl[0] + q + '/' + sl[1]; });
  return s.replace(/#/g, '♯').replace(/([A-G])b/g, '$1♭').replace(/b(\d)/g, '♭$1');
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function chordSig(sheet, from, to) {
  var out = [];
  for (var i = from; i <= to; i++) { var b = sheet.bars[i]; out.push((b.len ? '<' + b.len + '>' : '') + (b.rep || '') + (b.ch || []).map(function (c) { return c.at + ':' + c.c; }).join(',')); }
  return out.join('|');
}
// Sections with the same mark and the same chords are one block. A mark reused with other chords stays its own block.
function blocks(sheet) {
  var out = [], byKey = {}, names = {};
  if (!sheet || !sheet.bars) return out;
  sheetSections(sheet).forEach(function (s) {
    var sig = chordSig(sheet, s.from, s.to);
    var base = s.mark && s.mark !== '*' ? s.mark : '_' + s.from, key = base, n = 2;
    while (byKey[key] && byKey[key].sig !== sig) key = base + '~' + (n++);
    if (byKey[key]) { byKey[key].occ.push({ from: s.from, to: s.to }); return; }
    var label = s.label && s.label !== 'Section' ? s.label : (s.mark && s.mark !== '*' ? 'Part ' + s.mark : 'Start');
    var name = label, k = 2;
    while (names[name]) name = label + ' ' + (k++);
    names[name] = 1;
    var b = { key: key, name: name, kind: sectionKind(label), from: s.from, to: s.to, sig: sig, occ: [{ from: s.from, to: s.to }] };
    byKey[key] = b; out.push(b);
  });
  return out;
}
function sectionKind(label) {
  var l = String(label || '').toLowerCase();
  if (/^pre/.test(l)) return 'pre';
  if (/^(chorus|reff?|refrain|tag)/.test(l)) return 'chorus';
  if (/^(verse|bait)/.test(l)) return 'verse';
  if (/^bridge/.test(l)) return 'bridge';
  return 'other';
}
function shortName(name) {
  var m = /^(.*?)(?:\s+(\d+))?$/.exec(name), base = m[1], n = m[2] || '';
  var map = { 'Verse': 'V', 'Chorus': 'C', 'Pre-Chorus': 'Pre', 'Bridge': 'B', 'Interlude': 'Inter', 'Instrumental': 'Instr', 'Outro': 'End', 'Ending': 'End' };
  if (/^Part /.test(name)) return name.slice(5);
  return (map[base] || base) + n;
}
function keyOfBlock(bl, barIndex) {
  for (var i = 0; i < bl.length; i++) for (var j = 0; j < bl[i].occ.length; j++) if (barIndex >= bl[i].occ[j].from && barIndex <= bl[i].occ[j].to) return bl[i].key;
  return null;
}
// Sections in order of appearance. A repeat played N times gives N entries.
function defaultMap(sheet) {
  var bl = blocks(sheet), secs = sheetSections(sheet), out = [], group = null;
  secs.forEach(function (s) {
    var n = { n: keyOfBlock(bl, s.from) }, starts = false, times = 0;
    for (var i = s.from; i <= s.to; i++) {
      if (sheet.bars[i].repStart) starts = true;
      if (sheet.bars[i].repEnd) times = Number(sheet.bars[i].times) || 2;
    }
    if (starts && !times) { group = [n]; return; }
    if (group) group.push(n);
    if (times) {
      var seq = group || [n];
      if (group) group = null;
      for (var t = 0; t < times; t++) seq.forEach(function (x) { out.push({ n: x.n }); });
      return;
    }
    if (!group) out.push(n);
  });
  if (group) group.forEach(function (x) { out.push(x); });
  return out;
}
function cleanMap(map, bl) {
  if (!Array.isArray(map)) return [];
  var ok = {}; bl.forEach(function (b) { ok[b.key] = 1; });
  return map.filter(function (m) { return m && ok[m.n]; }).map(function (m) { return m.up ? { n: m.n, up: true } : { n: m.n }; });
}
// The map in force: this service's own, else the song's, else the order of the sheet.
function songMap(sheet, marks, item) {
  var bl = blocks(sheet);
  var m = cleanMap(item && item.map, bl);
  if (!m.length) m = cleanMap(marks && marks._map, bl);
  if (!m.length) m = defaultMap(sheet);
  return m;
}
function sheetModulates(sheet) { return !!(sheet && sheet.bars && sheet.bars.some(function (b, i) { return i > 0 && b.key; })); }
// entries: {n, up, lifted, block}. Only a marked entry lifts, and only when the item has a `to` key.
function arrange(sheet, marks, item) {
  var bl = blocks(sheet), by = {}; bl.forEach(function (b) { by[b.key] = b; });
  var map = songMap(sheet, marks, item);
  if (item && item.only === 'chorus' && !item.showFull) {
    var f = map.filter(function (m) { return by[m.n].kind === 'chorus'; });
    if (f.length) map = f;
  }
  var lifted = false, hasUp = false;
  var entries = map.map(function (m) {
    var up = !!(m.up && item && item.to);
    if (up) { lifted = true; hasUp = true; }
    return { n: m.n, up: up, lifted: lifted, block: by[m.n] };
  });
  return { entries: entries, blocks: bl, liftUnknown: !!(item && item.to && !hasUp && !sheetModulates(sheet)) };
}
// op: 'again' | 'skip' | 'left' | 'right' | 'lift'. Returns {map, cur}.
function mapOp(map, i, op) {
  var m = map.map(function (x) { return x.up ? { n: x.n, up: true } : { n: x.n }; }), cur = i;
  if (i < 0 || i >= m.length) return { map: m, cur: 0 };
  if (op === 'again') { m.splice(i + 1, 0, { n: m[i].n }); cur = i + 1; }
  else if (op === 'skip') {
    if (m.length < 2) return { map: m, cur: i };
    var gone = m.splice(i, 1)[0];
    if (gone.up && m[i]) m[i].up = true;
    cur = Math.min(i, m.length - 1);
  } else if (op === 'left' || op === 'right') {
    var j = i + (op === 'left' ? -1 : 1);
    if (j < 0 || j >= m.length) return { map: m, cur: i };
    var t = m[i]; m[i] = m[j]; m[j] = t; cur = j;
  } else if (op === 'lift') {
    var was = !!m[i].up;
    m.forEach(function (x) { delete x.up; });
    if (!was) m[i].up = true;
  }
  return { map: m, cur: cur };
}

/* ---------- editing blocks. Every change is applied to all occurrences of the block. ---------- */
var HEAD_ATTRS = ['mark', 'label', 'repStart', 'key', 'time', 'tempo', 'segno'];
var TAIL_ATTRS = ['repEnd', 'times', 'final', 'double', 'ds', 'coda', 'fine'];
function moveAttrs(from, to, list) { list.forEach(function (k) { if (from[k] != null && to[k] == null) to[k] = from[k]; delete from[k]; }); }
// fn(bars) edits one occurrence's bar list in place
function editBlock(sheet, key, fn) {
  var b = blocks(sheet).filter(function (x) { return x.key === key; })[0];
  if (!b) return false;
  b.occ.slice().reverse().forEach(function (o) {
    var bars = sheet.bars.slice(o.from, o.to + 1);
    fn(bars);
    Array.prototype.splice.apply(sheet.bars, [o.from, o.to - o.from + 1].concat(bars));
  });
  if (!sheet.bars.length) sheet.bars = [{ ch: [], ev: [], mark: 'A', label: 'Verse' }];
  return true;
}
function plainBar(b) { var c = { ch: clone(b.ch || []), ev: clone(b.ev || []) }; if (b.rep) c.rep = b.rep; if (b.len) c.len = b.len; return c; }
var barOps = {
  setChord: function (bars, i, at, sym) {
    var b = bars[i]; if (!b) return;
    delete b.rep;
    b.ch = (b.ch || []).filter(function (c) { return c.at !== at; });
    if (sym) b.ch.push({ at: at, c: normChordSym(sym) });
    b.ch.sort(function (x, y) { return x.at - y.at; });
  },
  add: function (bars, i) {
    var nb = { ch: [], ev: [] };
    if (bars[i] && i === bars.length - 1) moveAttrs(bars[i], nb, TAIL_ATTRS);
    bars.splice(i + 1, 0, nb);
  },
  // an empty bar of its own length after bar i
  addLen: function (bars, i, len) {
    barOps.add(bars, i);
    bars[i + 1].len = len;
  },
  duplicate: function (bars, i) {
    var nb = plainBar(bars[i]);
    if (i === bars.length - 1) moveAttrs(bars[i], nb, TAIL_ATTRS);
    bars.splice(i + 1, 0, nb);
  },
  remove: function (bars, i) {
    var gone = bars.splice(i, 1)[0];
    if (!gone || !bars.length) return;
    if (i === 0) moveAttrs(gone, bars[0], HEAD_ATTRS);
    if (i === bars.length) moveAttrs(gone, bars[i - 1], TAIL_ATTRS);
  },
  // make room for one more chord: it lands halfway between this chord and the next one (or the bar end)
  split: function (bars, i, at, units) {
    var b = bars[i]; if (!b) return null;
    delete b.rep;
    b.ch = b.ch || [];
    var cur = b.ch.filter(function (c) { return c.at === at; })[0];
    if (!cur) return null;
    var next = units; b.ch.forEach(function (c) { if (c.at > at && c.at < next) next = c.at; });
    var mid = at + Math.ceil((next - at) / 2);
    if (mid <= at || mid >= next) return null;
    b.ch.push({ at: mid, c: cur.c });
    b.ch.sort(function (x, y) { return x.at - y.at; });
    return mid;
  }
};
function newMark(sheet) {
  var used = {}; (sheet.bars || []).forEach(function (b) { if (b.mark) used[b.mark] = 1; });
  for (var c = 65; c < 91; c++) if (!used[String.fromCharCode(c)]) return String.fromCharCode(c);
  return 'Z';
}
function hasChords(sheet) { return !!(sheet && sheet.bars && sheet.bars.some(function (b) { return b.ch && b.ch.length; })); }
// Adds a section of `n` empty bars at the end. Returns its block key.
function addSection(sheet, name, n) {
  if (!hasChords(sheet) && sheet.bars.every(function (b) { return !b.rep && !b.text; })) sheet.bars = [];
  var mark = newMark(sheet), at = sheet.bars.length;
  if (at) delete sheet.bars[at - 1].final;
  for (var i = 0; i < (n || 4); i++) sheet.bars.push({ ch: [], ev: [] });
  sheet.bars[at].mark = mark; sheet.bars[at].label = name;
  return mark;
}
function renameSection(sheet, key, name) {
  var b = blocks(sheet).filter(function (x) { return x.key === key; })[0];
  if (!b) return false;
  b.occ.forEach(function (o) { var f = sheet.bars[o.from]; if (!f.mark) f.mark = newMark(sheet); f.label = name; });
  return true;
}
function removeSection(sheet, key) { return editBlock(sheet, key, function (bars) { bars.length = 0; }); }

/* ---------- number pads ---------- */
// [number, semitones above the major tonic, suffix, bass semitones or -1]
var PAD_DEFS = [['1', 0, '', -1], ['4', 5, '', -1], ['5', 7, '', -1], ['6m', 9, 'm', -1], ['2m', 2, 'm', -1], ['3m', 4, 'm', -1],
  ['1/3', 0, '', 4], ['5/7', 7, '', 11], ['5sus', 7, 'sus', -1], ['4m', 5, 'm', -1], ['6', 9, '', -1], ['♭7', 10, '', -1]];
function padsFor(key) {
  var k = parseKey(key) || parseKey('C'), root = relMajorRoot(k.root, k.minor), flats = usesFlats(key);
  return PAD_DEFS.map(function (p) {
    var fl = flats || p[0] === '♭7';
    var rn = noteName(root + p[1], fl);
    var sym = rn + p[2] + (p[3] >= 0 ? '/' + bassName(rn, p[2], root + p[3], flats) : '');
    return { n: p[0], label: nashSym(sym, key), sym: sym, name: prettyChord(sym) };
  });
}
// chord qualities offered when a pad is held
function variantsOf(sym) {
  var c = chordRoot(sym); if (!c) return [];
  var r = c.rootName, minor = /^(m|min|-)(?!aj)/.test(c.qual);
  var list = minor ? ['m', 'm7', 'm9', 'madd9', 'm7b5', 'dim'] : ['', 'maj7', '7', '9', 'sus', 'sus2', '7sus', 'add9', '2', '6', 'dim', 'aug'];
  return list.map(function (q) { return r + q + (c.bass >= 0 ? '/' + bassName(r, q, c.bass, /b/.test(r)) : ''); });
}

/* ---------- guide: the Practice and Stage chart of a lead sheet that has `guide` ---------- */
function near6(d) { d = mod12(d); return d > 6 ? d - 12 : d; }
function startShift(d) { d = near6(d); return d === 6 ? -6 : d; }
function guideKeyName(pc, minor) { pc = mod12(pc); return !minor && pc === 6 ? 'F#' : keyLabel(pc, !!minor); }
function guideClock(s) { s = Math.max(0, s); return Math.floor(s / 60) + ':' + pad2(Math.floor(s % 60)); }
function round4(x) { return Math.round(x * 10000) / 10000; }

// The model the chart is drawn and played from, or null when the sheet has no guide that fits its bars.
function guideOf(sheet) {
  var g = sheet && sheet.guide;
  if (!g || g.v !== 1 || !sheet.bars || !sheet.bars.length || g.nb !== sheet.bars.length) return null;
  if (!(g.B > 0) || !isFinite(g.P0) || !Array.isArray(g.secs) || !g.secs.length) return null;
  var total = 0, good = g.secs.every(function (s) {
    return s && Array.isArray(s.lines) && s.lines.length && s.lines.every(function (n) { total += n; return n > 0 && n === Math.floor(n); });
  });
  if (!good || total !== sheet.bars.length) return null;
  var rs = resolveBars(sheet), k = parseKey(sheet.key) || parseKey('C'), cues = g.cues || {};
  var bars = rs.map(function (rb, i) {
    var b = rb.bar, bu = rb.mbu, n = round4(rb.units / bu), prev = i ? rs[i - 1] : null;
    var out = {
      n: n, key: rb.key, time: rb.time,
      ch: (b.ch || []).slice().sort(function (x, y) { return x.at - y.at; }).map(function (c) { return [round4(c.at / bu), c.c]; }),
      cue: (cues[i] || []).map(function (c) { return [c[0], String(c[1]), c[2] ? '^' : '_']; })
    };
    if (b.rep === '%' && !out.ch.length) out.pct = true;
    if (b.repStart) out.l = 1;
    if (b.repEnd) out.r = ':|.'; else if (b.final) out.r = '|.'; else if (b.double) out.r = '||';
    if (prev && rb.time !== prev.time) out.ts = rb.time;
    if (b.ev && b.ev.length) {
      var ev = b.ev.slice().sort(function (x, y) { return x.at - y.at; }), last = -1;
      ev.forEach(function (e, q) { if (e.k !== 'r') last = q; });
      out.ev = ev.map(function (e, q) {
        var m = (e.a === '>' || e.a === '^' ? '>' : '') + (e.tie ? '~' : '') + (b.ferm && q === (last < 0 ? 0 : last) ? 'f' : '');
        var row = [round4(e.at / bu), round4(e.d / bu), e.k === 'h' && e.g ? 'n' : e.k];
        if (m) row.push(m);
        return row;
      });
    }
    return out;
  });
  var b0 = g.b0 || 0, pos = b0, at = 0, seq = [];
  var secs = g.secs.map(function (s) {
    var lines = s.lines.map(function (len) { var l = []; for (var i = 0; i < len; i++) l.push(at++); return l; });
    var R = Math.max(1, Math.floor(s.play) || 1), first = seq.length;
    for (var p = 1; p <= R; p++) lines.forEach(function (l) { l.forEach(function (i) { seq.push([i, p, R, round4(pos)]); pos += bars[i].n; }); });
    return { n: String(s.n || ''), cue: String(s.cue || ''), lines: lines, i: first, R: R };
  });
  var endb = g.endb || round4(pos), m0 = timeInfo(rs[0].meter, rs[0].sub);
  return {
    key: sheet.key, minor: k.minor, rec: k.root, aud: k.root, time: m0.time, six: m0.compound, full: 4 * m0.units / m0.bu,
    P0: g.P0, B: g.B, b0: b0, end: g.end || g.P0 + endb * g.B, endb: endb, bars: bars, secs: secs, seq: seq
  };
}
function guideTime(model, beat) { return model.P0 + beat * model.B; }

// The sections as played: a repeat is split where the key changes inside it.
// plan = {k: start key pitch class, mods: [{s, p, k}]}. use = false shows the key of the recording.
function guideSections(model, plan, use) {
  var base = startShift(model.aud - model.rec), sh = use ? startShift(plan.k - model.rec) : base, at = mod12(use ? plan.k : model.aud), out = [];
  model.secs.forEach(function (s, k) {
    var R = s.R, len = 0;
    s.lines.forEach(function (l) { len += l.length; });
    var ms = use ? (plan.mods || []).filter(function (m) { return m.s === k && m.p >= 1 && m.p <= R; }) : [];
    var cut = [1].concat(ms.map(function (m) { return m.p; }).filter(function (p) { return p > 1; }).sort(function (a, b) { return a - b; }));
    cut.forEach(function (a, n) {
      var c = (cut[n + 1] || R + 1) - a, m = ms.filter(function (x) { return x.p === a; })[0], to = null;
      if (m && mod12(m.k) !== at) { to = near6(m.k - at); sh += to; at = mod12(m.k); }
      var i = s.i + (a - 1) * len, time = guideTime(model, model.seq[i][3]);
      out.push({
        n: s.n, cue: s.cue, lines: s.lines, src: k, p0: a, cnt: c, sh: sh, audio: sh - base, k: at, to: to, i: i, one: R > 1 && c === 1,
        play: R > 1 ? (c > 1 ? 'PLAY ' + c + 'X' : cut.length > 1 ? '1X' : '') : '', at: time, t: guideClock(time)
      });
    });
  });
  return out;
}
// What the sound has to do: [[from second, semitones], ...]
function guideSchedule(S) {
  return S.reduce(function (a, s, k) { if (!a.length || a[a.length - 1][1] !== s.audio) a.push([k ? Math.round(s.at * 1000) / 1000 : 0, s.audio]); return a; }, []);
}

var DEG_LETTER = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];
var ROM12 = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'];
// One note, `shift` semitones up from the chart key. Letters are spelled by scale degree, so F♯ gets E♯ and D♭ gets C♭.
function guideNote(pc, recKey, shift, roman) {
  var key = parseKey(recKey) || parseKey('C'), ref = relMajorRoot(key.root, key.minor), g = mod12(pc - ref);
  if (roman) return ROM12[g];
  var k = mod12(ref + shift), q = mod12(k + g), name = guideKeyName(k, false);
  var l = (LETTERS.indexOf(name.charAt(0)) + DEG_LETTER[g]) % 7, a = mod12(q - LETTER_PC[l] + 6) - 6;
  if (Math.abs(a) > 1) return prettyChord(noteName(q, flatsForRoot(k, false)));
  return LETTERS.charAt(l) + (a < 0 ? '♭' : a > 0 ? '♯' : '');
}
// [root+minor, superscript, bass] of a chord symbol. Text that is not a chord comes back as it is.
function guideChordParts(sym, recKey, shift, roman, o) {
  var s = normChordSym(sym);
  if (s === 'N.C.') return ['N.C.', '', ''];
  if (!isChordSym(s) || !chordRoot(s)) return [String(sym), '', ''];
  var c = chordRoot(s), p = chordParts(s, o), root = guideNote(c.root, recKey, shift, roman), sup = p.sup.replace(/^aug/, '+');
  var key = parseKey(recKey) || parseKey('C'), ref = relMajorRoot(key.root, key.minor), g = mod12(c.root - ref);
  var deg = DEG_LETTER[g], tonic = mod12(ref + shift), keyLetter = LETTERS.indexOf(guideKeyName(tonic, false).charAt(0));
  // a diminished chord on 1, 3 or 8 is a raised degree: G♯° in C, not A♭°
  if ((g === 1 || g === 3 || g === 8) && /dim|°|ø|m7\(?b5/.test(c.qual)) {
    var up = onLetter((keyLetter + deg - 1) % 7, c.root + shift);
    if (roman || up) { deg--; root = roman ? '♯' + ROM12[g - 1] : prettyChord(up); }
  }
  var bass = '';
  if (c.bass >= 0 && roman) {
    var bd = bassDegree(deg, mod12(c.bass - c.root), c.qual, c.bass - ref);
    bass = '/' + (bd ? bd.acc.replace('b', '♭').replace('#', '♯') + NUMERAL[bd.n] : guideNote(c.bass, recKey, shift, roman));
  } else if (c.bass >= 0) {
    var sl = slashNames(root.replace('♯', '#').replace('♭', 'b'), c.qual, c.bass + shift, flatsForRoot(tonic, false));
    root = prettyChord(sl[0]); bass = '/' + prettyChord(sl[1]);
  }
  if (roman) { if (p.minor || /^[°ø]/.test(sup)) root = root.replace(/[IV]+$/, function (x) { return x.toLowerCase(); }); }
  else root += p.minor;
  return [root, sup, bass];
}
// "walk B – C" and "bass B – A – G♯" move with the key
function guideCue(text, recKey, shift, roman) {
  if (!/^(walk|bass) [A-G]/i.test(text)) return text;
  return text.replace(/[A-G][♯♭#b]?(?![a-z])/g, function (x) { var i = noteIndex(x.replace('♯', '#').replace('♭', 'b')); return i < 0 ? x : guideNote(i, recKey, shift, roman); });
}

/* The key plan of one service (a set item, or marks._keys without a set): {key, key0, mods: [{s, p, k}], to}.
   fallback is the key in force when the object has none. */
function guidePlan(obj, fallback, minor) {
  obj = obj || {};
  var pk = function (x) { var k = parseKey(x); return k ? k.root : null; };
  var start = pk(obj.key); if (start == null) start = pk(fallback); if (start == null) start = 0;
  var list = pk(obj.key0); if (list == null) list = start;
  var mods = (Array.isArray(obj.mods) ? obj.mods : []).filter(function (m) { return m && m.s >= 0 && m.p >= 1 && pk(m.k) != null; })
    .map(function (m) { return { s: +m.s, p: +m.p, k: pk(m.k) }; }).sort(function (a, b) { return a.s - b.s || a.p - b.p; });
  return { k: start, list: list, mods: mods, to: pk(obj.to), name: guideKeyName(start, minor) };
}
// change: {start: pc} | {add: {s, p, k: pc}} | {remove: index} | {reset: true}. Edits obj in place.
function guideEdit(obj, change, fallback, minor) {
  var plan = guidePlan(obj, fallback, minor), mods = plan.mods, name = function (pc) { return guideKeyName(pc, minor); };
  // to0: the set list's own `to` while mods are using obj.to ('' when it had none)
  function giveBack() {
    if (obj.to0 == null) return;
    if (obj.to0) obj.to = obj.to0; else delete obj.to;
    delete obj.to0;
  }
  if (change.reset) {
    if (obj.key0) obj.key = obj.key0;
    if (obj.mods) giveBack();
    delete obj.key0; delete obj.mods; delete obj.to0;
    return obj;
  }
  if (change.start != null) {
    var d = change.start - plan.k;
    if (!mod12(d)) return obj;
    if (!obj.key0) obj.key0 = obj.key || fallback;
    obj.key = name(change.start);
    mods.forEach(function (m) { m.k = mod12(m.k + d); });
  }
  if (change.add) {
    mods = mods.filter(function (m) { return m.s !== change.add.s || m.p !== change.add.p; });
    mods.push(change.add); mods.sort(function (a, b) { return a.s - b.s || a.p - b.p; });
  }
  if (change.remove != null) mods.splice(change.remove, 1);
  if (mods.length) {
    if (!obj.mods) obj.to0 = obj.to || '';
    obj.mods = mods.map(function (m) { return { s: m.s, p: m.p, k: name(m.k) }; });
    obj.to = obj.mods[obj.mods.length - 1].k;
  } else if (obj.mods) { delete obj.mods; giveBack(); }
  return obj;
}

/* ---------- fixing chords and bars in the guide chart ---------- */
// The key a bar is shown in, `shift` semitones up from the key it is stored in.
function guideShownKey(barKey, shift) { var k = parseKey(barKey) || parseKey('C'); return guideKeyName(k.root + shift, k.minor); }
// A chord as tapped on screen -> as stored in a bar of barKey; and back, spelled so it can be edited again.
function guideStored(sym, shift, barKey) { return mod12(shift) ? transposeChordSym(sym, -shift, usesFlats(barKey)) : normChordSym(sym); }
function guideShown(sym, shift, barKey) { return mod12(shift) ? transposeChordSym(sym, shift, usesFlats(guideShownKey(barKey, shift))) : normChordSym(sym); }
// Where a chord can sit in a bar: every beat, plus every chord that is off the beat. bu = units per beat.
function guidePlaces(units, bu, ch) {
  var ats = [];
  for (var u = 0; u < units; u += bu) ats.push(u);
  (ch || []).forEach(function (c) { if (ats.indexOf(c.at) < 0) ats.push(c.at); });
  return ats.sort(function (a, b) { return a - b; }).map(function (at) {
    var off = at % bu, part = off / bu, c = (ch || []).filter(function (x) { return x.at === at; })[0];
    var tail = !off ? '' : part === 0.5 ? '&' : part === 0.25 ? 'e' : part === 0.75 ? 'a' : Math.abs(part - 1 / 3) < 0.01 ? '&' : Math.abs(part - 2 / 3) < 0.01 ? 'a' : '+';
    return { at: at, label: (Math.floor(at / bu) + 1) + tail, sym: c ? c.c : null };
  });
}
// The new position of the chord at `at` moved by `step` units, or null when it would leave the bar or land on another chord.
function guideMove(ch, at, step, units) {
  var to = at + step;
  if (to < 0 || to >= units || !(ch || []).some(function (c) { return c.at === at; }) || ch.some(function (c) { return c.at === to; })) return null;
  return to;
}
// Which section a bar is in: {k: index in guide.secs, from, to} (bar indexes), or null.
function guideSecAt(sheet, i) {
  var secs = sheet.guide.secs, from = 0;
  for (var k = 0; k < secs.length; k++) {
    var len = secs[k].lines.reduce(function (a, b) { return a + b; }, 0);
    if (i >= from && i < from + len) return { k: k, from: from, to: from + len - 1 };
    from += len;
  }
  return null;
}
function chSig(ch) { return JSON.stringify((ch || []).slice().sort(function (a, b) { return a.at - b.at; }).map(function (c) { return [c.at, c.c]; })); }
function baseName(n) { return String(n || '').trim().replace(/(\s+(\d+[a-z]?|[a-z])|\s*\d+)$/i, '').toLowerCase(); }
// Bars at the same place in other sections of the same name that had the chords bar i had before (beforeCh).
function guideTwins(sheet, i, beforeCh) {
  var here = guideSecAt(sheet, i); if (!here) return [];
  var secs = sheet.guide.secs, name = baseName(secs[here.k].n), pos = i - here.from, was = chSig(beforeCh), len = sheet.bars[i].len || '', from = 0, out = [];
  if (chSig(sheet.bars[i].ch) === was) return [];
  secs.forEach(function (s, k) {
    var n = s.lines.reduce(function (a, b) { return a + b; }, 0), j = from + pos, b = sheet.bars[j];
    if (k !== here.k && pos < n && baseName(s.n) === name && b && (b.len || '') === len && chSig(b.ch) === was) out.push({ i: j, n: String(s.n || '') });
    from += n;
  });
  return out;
}
// Add, duplicate or remove bar i and keep the guide fitting. false (and nothing changed) when a section would be left empty.
function guideBar(sheet, op, i) {
  var g = sheet.guide, sec = guideSecAt(sheet, i); if (!sec) return false;
  if (op === 'remove' && sec.from === sec.to) return false;
  var s = g.secs[sec.k], plays = Math.max(1, Math.floor(s.play) || 1), beatsOf = function (j) { var rb = resolveBars(sheet)[j]; return round4(rb.units / rb.mbu); };
  var li = 0, left = i - sec.from;
  while (left >= s.lines[li]) { left -= s.lines[li]; li++; }
  var slice = sheet.bars.slice(sec.from, sec.to + 1), j = i - sec.from, delta = op === 'remove' ? -1 : 1, beats;
  if (op === 'remove') {
    beats = -beatsOf(i);
    var gone = slice[j], after = sheet.bars[i + 1];
    // section names and repeat starts move on, end signs move back, key, time and tempo stay in force from here
    if (slice[j + 1]) moveAttrs(gone, slice[j + 1], ['mark', 'label', 'repStart', 'segno']);
    if (j) moveAttrs(gone, slice[j - 1], TAIL_ATTRS);
    if (after) moveAttrs(gone, after, ['key', 'time', 'tempo']);
    slice.splice(j, 1);
  } else if (op === 'dup') barOps.duplicate(slice, j);
  else barOps.add(slice, j);
  Array.prototype.splice.apply(sheet.bars, [sec.from, sec.to - sec.from + 1].concat(slice));
  if (delta > 0) beats = beatsOf(i + 1);
  s.lines[li] += delta;
  if (!s.lines[li]) s.lines.splice(li, 1);
  var cues = {};
  Object.keys(g.cues || {}).forEach(function (key) {
    var n = +key;
    if (delta < 0 && n === i) return;
    cues[n > i ? n + delta : n] = g.cues[key];
  });
  if (g.cues) g.cues = cues;
  if (g.endb) g.endb = round4(g.endb + beats * plays);
  g.nb = sheet.bars.length;
  return true;
}

/* ---------- tapping chords in ---------- */
function unitSec(bpm, bu) { return 60 / (bpm || 90) / (bu || 2); }
// seconds from bar 1 -> {at: unit in the section, pass} or null when tapped during the lead-in
// beats (optional): the unit positions of every beat in one pass, for sections with odd bars
function quantizeTap(sec, us, total, bu, upbeat, beats) {
  var pos = sec / us;
  if (pos < -0.6) return null;
  var q = upbeat ? Math.round(pos) : Math.round(pos / bu) * bu;
  if (!upbeat && beats) {
    var base = Math.floor(Math.max(0, pos) / total) * total, best = null;
    beats.concat([total]).forEach(function (b) { if (best == null || Math.abs(base + b - pos) < Math.abs(best - pos)) best = base + b; });
    q = best;
  }
  if (q < 0) q = 0;
  return { at: q % total, pass: Math.floor(q / total) };
}
// The bars being tapped: where each starts, and the unit position of every beat.
function tapBars(lens, n, meter, sub) {
  var bars = [], beats = [], start = 0;
  for (var i = 0; i < n; i++) {
    var ti = barTi(lens && lens[i], meter, sub || 8);
    bars.push({ start: start, units: ti.units, bu: ti.bu, beats: ti.beats, odd: !!ti.odd, time: ti.time });
    for (var u = 0; u < ti.units; u += ti.bu) beats.push(start + u);
    start += ti.units;
  }
  return { bars: bars, beats: beats, total: start };
}
function barAtUnit(bars, at) {
  for (var i = bars.length - 1; i > 0; i--) if (at >= bars[i].start) return i;
  return 0;
}
// Bar i gets `units` units: chords past its end go, chords in later bars move with them.
function tapResize(list, bars, i, units) {
  var b = bars[i], end = b.start + b.units, d = units - b.units, removed = 0, out = [];
  list.forEach(function (x) {
    if (x.at >= end) out.push(Object.assign({}, x, { at: x.at + d }));
    else if (x.at >= b.start + units) removed++;
    else out.push(x);
  });
  return { list: out, removed: removed };
}
function tapPut(list, at, sym, pass) {
  return list.filter(function (x) { return x.at !== at; }).concat([{ at: at, sym: sym, pass: pass || 0 }]).sort(function (a, b) { return a.at - b.at; });
}
// Chords of one block as tap entries, in the stored key
function blockTaps(sheet, key) {
  var b = blocks(sheet).filter(function (x) { return x.key === key; })[0];
  if (!b) return [];
  var rs = resolveBars(sheet), out = [], base = 0;
  for (var i = b.from; i <= b.to; i++) {
    (sheet.bars[i].ch || []).forEach(function (c) { out.push({ at: base + c.at, sym: c.c }); });
    base += rs[i].units;
  }
  return out;
}
// Write tapped chords (stored-key symbols, absolute units) into bars. A chord on the last eighth before a beat is a push.
// ti: the meter at the start of the section. Bars with their own `len` keep it.
function writeTaps(bars, list, ti) {
  var meter = ti.time, sub = ti.sub || 8, start = 0;
  var info = bars.map(function (bar) {
    if (bar.time) meter = bar.time;
    var t = barTi(bar.len, meter, sub), r = { start: start, units: t.units, bu: t.bu };
    start += t.units; return r;
  });
  bars.forEach(function (bar, bi) {
    var base = info[bi].start, units = info[bi].units, hadPush = (bar.ev || []).some(function (e) { return e.tie && e.d === 1; });
    delete bar.rep;
    bar.ch = list.filter(function (x) { return x.at >= base && x.at < base + units; }).map(function (x) { return { at: x.at - base, c: normChordSym(x.sym) }; });
    if (hadPush) bar.ev = [];
  });
  var g = Math.max(1, sub / 8); // one eighth in grid units
  list.forEach(function (x) {
    var bi = barAtUnit(info, x.at), units = info[bi] && info[bi].units, bu = info[bi] && info[bi].bu;
    if (!info[bi] || x.at >= info[bi].start + units) return;
    var u = x.at - info[bi].start;
    if (u % bu !== bu - g || bu <= g) return;
    var nb = u === units - g ? bars[bi + 1] : bars[bi];
    if (!nb || list.some(function (y) { return y.at === x.at + g; })) return;
    var bar = bars[bi];
    if (!bar.ev || !bar.ev.length) bar.ev = defaultEvents(units, bu);
    var prev = bar.ev.filter(function (e) { return e.at < u && e.at + e.d > u; })[0];
    if (prev) prev.d = u - prev.at;
    bar.ev = bar.ev.filter(function (e) { return e.at !== u; });
    bar.ev.push({ at: u, d: g, k: 'h', tie: true });
    bar.ev.sort(function (a, b) { return a.at - b.at; });
    var ni = nb === bar ? info[bi] : info[bi + 1];
    if (!nb.ev || !nb.ev.length) nb.ev = defaultEvents(ni.units, ni.bu);
    var at = u === units - g ? 0 : u + g;
    nb.ev.forEach(function (e) { if (e.at === at) e.k = 'h'; });
  });
}
// Commit a tapped section. key = existing block or null for a new section called `name`. Returns the block key.
// lens (optional): the own length of each bar, null for a normal one.
function commitTaps(sheet, key, name, list, nBars, lens) {
  var b = key && blocks(sheet).filter(function (x) { return x.key === key; })[0];
  if (!b) key = addSection(sheet, name, nBars);
  var sub = sheet.sub || 8;
  var meter = resolveBars(sheet)[blocks(sheet).filter(function (x) { return x.key === key; })[0].from].meter;
  editBlock(sheet, key, function (bars) {
    while (bars.length < nBars) barOps.add(bars, bars.length - 1);
    while (bars.length > nBars) barOps.remove(bars, bars.length - 1);
    if (lens) {
      var m = meter;
      bars.forEach(function (bar, i) {
        if (bar.time) m = bar.time;
        if ((bar.len || null) !== (lens[i] || null)) setBarLen(bar, lens[i] || null, m, sub);
      });
    }
    writeTaps(bars, list, timeInfo(meter, sub));
  });
  return blocks(sheet).some(function (x) { return x.key === key; }) ? key : null;
}
// Band hits tapped in one bar: comp slashes up to the first hit, then accented hits and rests.
function hitsToEvents(pos, units, bu) {
  var hits = pos.filter(function (p, i) { return p >= 0 && p < units && pos.indexOf(p) === i; }).sort(function (a, b) { return a - b; });
  if (!hits.length) return [];
  var ev = [], u = 0;
  while (u < hits[0]) { var d = Math.min(bu - (u % bu), hits[0] - u); ev.push({ at: u, d: d, k: 's' }); u += d; }
  hits.forEach(function (h, i) {
    var next = i + 1 < hits.length ? hits[i + 1] : units, end = Math.min(next, h - (h % bu) + bu);
    ev.push({ at: h, d: end - h, k: 'h', a: '>' });
    var r = end;
    while (r < next) { var d2 = Math.min(bu - (r % bu), next - r); ev.push({ at: r, d: d2, k: 'r' }); r += d2; }
  });
  return ev;
}
function hasHits(bar) { return !!(bar && bar.ev && bar.ev.some(function (e) { return e.k === 'h' && !e.tie || e.k === 'n' || e.k === 'r'; })); }

/* ---------- tap timing ---------- */
var CAL_MIN = -80, CAL_MAX = 350;
// The event's own time on the performance.now() timeline (ms). Some browsers stamp events on another timeline.
function eventPerf(stamp, now) { return typeof stamp === 'number' && stamp > 0 && stamp <= now + 5 && now - stamp < 1000 ? stamp : now; }
// seconds between scheduling a sound and hearing it
function outputDelay(ctx) {
  var d = ctx && (ctx.outputLatency > 0 ? ctx.outputLatency : ctx.baseLatency > 0 ? ctx.baseLatency : 0);
  return d > 0 ? Math.min(0.5, d) : 0;
}
// When the tap was meant, on the audio clock. lag = output delay plus the personal correction, seconds.
function tapAudioTime(ctxNow, perfNow, stamp, lag) { return ctxNow - (perfNow - eventPerf(stamp, perfNow)) / 1000 - (lag || 0); }
// The same on the media clock of a video or audio file playing at `rate`.
function tapMediaTime(media, perfNow, stamp, rate, lag) { return media - ((perfNow - eventPerf(stamp, perfNow)) / 1000 + (lag || 0)) * (rate || 1); }
// Tap timing test. taps and clicks in seconds on one clock (output delay already taken off the taps).
// Each tap goes with its nearest click; the first `skip` clicks do not count. Returns {ms, used} or {error}.
function calResult(taps, clicks, skip) {
  var period = clicks.length > 1 ? clicks[1] - clicks[0] : 1, byClick = {};
  taps.forEach(function (t) {
    var best = -1, bd = 0;
    clicks.forEach(function (c, i) {
      var d = t - c;
      // people tap late more than early, so a click owns a little more after it than before it
      if (d >= -0.3 * period && d < 0.7 * period) { best = i; bd = d; }
    });
    if (best >= (skip || 0) && (byClick[best] == null || Math.abs(bd) < Math.abs(byClick[best]))) byClick[best] = bd;
  });
  var diffs = Object.keys(byClick).map(function (k) { return byClick[k]; });
  if (diffs.length < 6) return { error: 'Not enough taps. Tap the big pad on every click.' };
  var med = median(diffs), ok = diffs.filter(function (d) { return Math.abs(d - med) <= 0.12; });
  if (ok.length < 6) return { error: 'Your taps were uneven. Try again.' };
  med = median(ok);
  if (median(ok.map(function (d) { return Math.abs(d - med); })) > 0.045) return { error: 'Your taps were uneven. Try again.' };
  return { ms: Math.max(CAL_MIN, Math.min(CAL_MAX, Math.round(med * 1000))), used: ok.length };
}
function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
// Band hits are kept as raw fractions of the bar; these are the grid positions they mean.
function tapUnit(frac, units) { return Math.max(0, Math.min(units - 1, Math.round(frac * units))); }
function tapUnits(fracs, units) {
  return fracs.map(function (f) { return tapUnit(f, units); }).filter(function (u, i, a) { return a.indexOf(u) === i; }).sort(function (a, b) { return a - b; });
}
// every hit one grid step earlier (-1) or later (+1). null when one would leave the bar.
function shiftTaps(fracs, units, dir) {
  var out = fracs.every(function (f) { var u = tapUnit(f, units) + dir; return u >= 0 && u < units; });
  return out ? fracs.map(function (f) { return (tapUnit(f, units) + dir) / units + (f - tapUnit(f, units) / units); }) : null;
}
// A section start or end tapped at media time t. lag: seconds late (0 when tap timing is not set).
// marks._cal records which section starts were corrected. An end is corrected only if its start was.
function markPatch(marks, name, which, t, lag, rate) {
  var cal = Object.assign({}, marks._cal), end = Object.assign({}, marks._end), patch = {};
  var use = which === 'start' ? lag : (cal[name] ? lag : 0);
  var at = Math.max(0, Math.round((t - use * (rate || 1)) * 100) / 100);
  if (which === 'start') {
    patch[name] = at;
    if (lag) cal[name] = 1; else delete cal[name];
  } else { end[name] = at; patch._end = end; }
  patch._cal = Object.keys(cal).length ? cal : undefined;
  return patch;
}
// Section names changed: move the start, the end and the correction flag together.
function renameMarks(marks, from, to) {
  var patch = {};
  if (from === to) return patch;
  if (marks[from] != null) { patch[to] = marks[from]; patch[from] = undefined; }
  ['_end', '_cal'].forEach(function (k) {
    var o = marks[k];
    if (!o || o[from] == null) return;
    var n = Object.assign({}, o); n[to] = n[from]; delete n[from]; patch[k] = n;
  });
  return patch;
}
// How much the real section (between its two marks) differs from what the BPM says. 1 when not close enough to trust.
function videoScale(expected, start, end) {
  if (!(expected > 0) || typeof start !== 'number' || !(end > start)) return 1;
  var k = (end - start) / expected;
  return Math.abs(k - 1) <= 0.04 ? k : 1;
}

/* ---------- which set the app shows ---------- */
// The nearest set dated today or later, else the latest past one.
function autoSet(sets, today) {
  var up = sets.filter(function (s) { return s.date && s.date >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.updated < b.updated ? 1 : -1); });
  if (up.length) return { set: up[0], past: false };
  var past = sets.filter(function (s) { return s.date && s.date < today; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  if (past.length) return { set: past[0], past: true };
  return { set: sets[sets.length - 1] || null, past: false };
}
// A set picked by hand {id, auto} holds while it exists and the automatic set is still the one it was picked over.
function pickSet(sets, today, pick) {
  var live = (sets || []).filter(function (s) { return s.deleted !== '1'; }), a = autoSet(live, today);
  if (pick && pick.auto === (a.set ? a.set.id : '')) {
    var s = live.filter(function (x) { return x.id === pick.id; })[0];
    if (s) return { set: s, past: false, picked: true };
  }
  return { set: a.set, past: a.past, picked: false };
}

/* ---------- readiness, source, recording ---------- */
// rec: a chart made from a recording that is not confirmed yet
var SRC_LABEL = { book: 'Official book', checked: 'Checked by you', web: 'Web draft', rec: 'Not checked yet' };
function sourceOf(marks, notes) {
  if (marks && typeof marks._src === 'string') return marks._src;
  if (/Worship Legacy book/i.test(notes || '')) return 'book';
  if (/Web draft/i.test(notes || '')) return 'web';
  return '';
}
// rows: [{title, chords, chart, loop, run}]
function nextAction(rows) {
  var steps = [['tap', function (r) { return !r.chords; }], ['check', function (r) { return !r.chart; }], ['loop', function (r) { return !r.loop; }], ['run', function (r) { return !r.run; }]];
  for (var s = 0; s < steps.length; s++) for (var i = 0; i < rows.length; i++) if (steps[s][1](rows[i])) return { step: steps[s][0], index: i };
  return { step: 'ready', index: -1 };
}
// Keyboard transpose so that playing in serviceKey sounds in recordingKey, -6..+5
function keyboardTranspose(recordingKey, serviceKey) {
  var s = semitoneShift(serviceKey, recordingKey);
  return s > 5 ? s - 12 : s;
}
function snapRate(rates, target) {
  var list = (rates && rates.length ? rates.slice() : [1]).sort(function (a, b) { return a - b; });
  var best = list[0];
  list.forEach(function (r) { if (r <= target + 0.001) best = r; });
  return best;
}

var api = {
  barTi: barTi, lenChoices: lenChoices, lenLabel: lenLabel, lenStep: lenStep, shortLen: shortLen, setBarLen: setBarLen, lostText: lostText, tapBars: tapBars, barAtUnit: barAtUnit, tapResize: tapResize,
  eventPerf: eventPerf, outputDelay: outputDelay, tapAudioTime: tapAudioTime, tapMediaTime: tapMediaTime, calResult: calResult, tapUnit: tapUnit, tapUnits: tapUnits, shiftTaps: shiftTaps,
  markPatch: markPatch, renameMarks: renameMarks, videoScale: videoScale,
  prettyChord: prettyChord, blocks: blocks, sectionKind: sectionKind, shortName: shortName, defaultMap: defaultMap, songMap: songMap, arrange: arrange, mapOp: mapOp,
  editBlock: editBlock, barOps: barOps, newMark: newMark, hasChords: hasChords, addSection: addSection, renameSection: renameSection, removeSection: removeSection,
  guideOf: guideOf, guideTime: guideTime, guideSections: guideSections, guideSchedule: guideSchedule, guideNote: guideNote, guideChordParts: guideChordParts, guideCue: guideCue, guideKeyName: guideKeyName, guidePlan: guidePlan, guideEdit: guideEdit, parseBundle: parseBundle,
  guideShownKey: guideShownKey, guideStored: guideStored, guideShown: guideShown, guidePlaces: guidePlaces, guideMove: guideMove, guideSecAt: guideSecAt, guideTwins: guideTwins, guideBar: guideBar, pickSet: pickSet,
  padsFor: padsFor, variantsOf: variantsOf, unitSec: unitSec, quantizeTap: quantizeTap, tapPut: tapPut, blockTaps: blockTaps, commitTaps: commitTaps,
  hitsToEvents: hitsToEvents, hasHits: hasHits, SRC_LABEL: SRC_LABEL, sourceOf: sourceOf, nextAction: nextAction, keyboardTranspose: keyboardTranspose, snapRate: snapRate,
  SHARP: SHARP, FLAT: FLAT, SONG_COLS: SONG_COLS, SET_COLS: SET_COLS,
  parseKey: parseKey, usesFlats: usesFlats, flatsForRoot: flatsForRoot, keyLabel: keyLabel, noteName: noteName, bassName: bassName,
  transposeKeyName: transposeKeyName, semitoneShift: semitoneShift,
  parseChord: parseChord, parseChart: parseChart, layoutChart: layoutChart, formatLayout: formatLayout,
  transposeChartText: transposeChartText, roadmap: roadmap, sectionNames: sectionNames, diatonicChords: diatonicChords,
  canonSection: canonSection,
  extractYouTube: extractYouTube, parseYtList: parseYtList,
  parseWhatsApp: parseWhatsApp, parseSongLine: parseSongLine, findDate: findDate, matchSong: matchSong, titleScore: titleScore, normTitle: normTitle,
  uid: uid, nowISO: nowISO, normRow: normRow, mergeRows: mergeRows, rowsEqual: rowsEqual,
  tapBpm: tapBpm, encodeShare: encodeShare, decodeShare: decodeShare,
  makeFFT: makeFFT, detectKey: detectKey, analyzeAudio: analyzeAudio, draftChart: draftChart, chordsForRanges: chordsForRanges,
  todayISO: todayISO, fmtDate: fmtDate,
  SHEET_COLS: SHEET_COLS, SHEET_PART: SHEET_PART, SHEET_MAX: SHEET_MAX,
  parseTime: parseTime, timeInfo: timeInfo, emptySheet: emptySheet, resolveBars: resolveBars,
  normChordSym: normChordSym, isChordSym: isChordSym, chordRoot: chordRoot, transposeChordSym: transposeChordSym, chordParts: chordParts, chordDisplay: chordDisplay, nashSym: nashSym, nashParts: nashParts, romanFor: romanFor,
  pitchMidi: pitchMidi, midiPitch: midiPitch, transposePitch: transposePitch,
  signedShift: signedShift, transposeSheet: transposeSheet, sheetToKey: sheetToKey,
  parseBarText: parseBarText, barToText: barToText, barsToLine: barsToLine, parseBars: parseBars, sheetToText: sheetToText, defaultEvents: defaultEvents, evSorted: evSorted,
  sheetSections: sheetSections, isChorusLabel: isChorusLabel, chorusBarRange: chorusBarRange, chartToSheet: chartToSheet,
  gridFromTempo: gridFromTempo, gridBarAt: gridBarAt, gridTimeAt: gridTimeAt, gridBarEnd: gridBarEnd, gridFromTaps: gridFromTaps, gridFromAnalysis: gridFromAnalysis, gridSetBar: gridSetBar, gridSetTempo: gridSetTempo, parseGrid: parseGrid,
  packSheet: packSheet, unpackSheet: unpackSheet, tsCmp: tsCmp, sheetSyncAction: sheetSyncAction, sheetMarkWritten: sheetMarkWritten, groupSheetRows: groupSheetRows, mergeSheetRows: mergeSheetRows
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.WCore = api;
})(typeof window !== 'undefined' ? window : this);
