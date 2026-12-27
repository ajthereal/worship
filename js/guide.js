/* Worship guide: the Practice and Stage chart of a song whose lead sheet has `guide`. Practice runs a marker over the
   recording (made into the service keys on this device when needed). Stage shows big sections moved by tap or pedal.
   All maths (sections as played, chord names, key plan) is in core.js; chords and rhythm come from sheet.bars. */
(function () {
'use strict';
var WS = window.WS, W = window.WCore, E = window.WEdit;
var h = WS.h, add = WS.add, ib = WS.ib, toast = WS.toast, sheet = WS.sheet, views = WS.views;
var A = WS.Audio, Synth = WS.Synth;

var MYKEYS = {};   // songId -> practise in the service keys (true) or with the recording as it is
var warned = {};
var padAt = 0;     // last touch of a Stage pad; outlives the view, so the click of that touch is ignored after a song change
// the Stage pads act as soon as they are touched, by any finger, even with a palm resting on the screen
WS.stagePad = function (b, go) {
  var up = function (e) { b.classList.remove('down'); if (e.type === 'pointerup') padAt = Date.now(); };
  b.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false }); // no click, zoom or callout after a touch
  b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  b.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    padAt = Date.now(); b.classList.add('down'); go();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { b.addEventListener(n, up); });
  // a click with no touch or mouse press behind it (VoiceOver, a switch)
  b.addEventListener('click', function () { if (Date.now() - padAt > 700) go(); });
};
WS.hasGuide = function (songId) { return !!W.guideOf(WS.getSheet(songId)); };
// same, and says why when a song's chart can no longer be used
WS.guideCheck = function (songId) {
  var sh = WS.getSheet(songId);
  if (!sh || !sh.guide) return false;
  if (W.guideOf(sh)) return true;
  if (!(Date.now() - warned[songId] < 30000)) {
    warned[songId] = Date.now();
    setTimeout(function () { toast('Bars were added or removed, so the play-along chart is off for this song.', 6000); }, 50);
  }
  return false;
};
views.guide = function (v) { return WS.hasGuide(v.id) ? WS.guideView(v, v.mode || 'stage') : views.learn(v); };

var ICON = {
  moon: '<path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z"/>', prev: '<path d="M6 5h3v14H6zM20 5v14L10 12z"/>', next: '<path d="M15 5h3v14h-3zM4 5v14l10-7z"/>',
  play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z'
};
function svg(p, cls) { return '<svg class="gd-i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>'; }
var TEMPLATE =
  '<div class="gd-head"><button type="button" class="gd-key"></button><div class="gd-ttl"><div class="gd-name"></div><div class="gd-meta"></div></div>' +
  '<div class="gd-seg gd-mode" role="group" aria-label="Mode"><button type="button" data-v="practice">Practice</button><button type="button" data-v="stage">Stage</button></div>' +
  '<div class="gd-seg gd-view" role="group" aria-label="Chords as"><button type="button" data-v="rom" aria-label="Roman numerals">I IV V</button><button type="button" data-v="let" aria-label="Letter chords">E</button></div>' +
  '<div class="gd-seg" role="group" aria-label="Chart size"><button type="button" class="gd-sm" aria-label="Smaller chart">A</button><button type="button" class="gd-bg" aria-label="Bigger chart">A</button></div>' +
  '<button type="button" class="gd-ic gd-thm" aria-label="Dark or light">' + svg(ICON.moon) + '</button></div>' +
  '<div class="gd-nav" role="navigation" aria-label="Song map"><ol class="gd-map"></ol><button type="button" class="gd-kb">Change key</button></div>' +
  '<div class="gd-line" hidden><span>Not checked yet. Play it and listen. Tap Edit to fix a chord.</span><button type="button" class="gd-tx gd-ok">Chords are right</button></div>' +
  '<div class="gd-scr" tabindex="-1"><div class="gd-ch"></div></div>' +
  '<div class="gd-ep" role="region" aria-label="Edit chords" hidden></div>' +
  '<div class="gd-foot"><div class="gd-msg" role="status" hidden></div>' +
  '<div class="gd-pf"><div class="gd-trk" aria-hidden="true"></div><div class="gd-r">' +
  '<button type="button" class="gd-ic gd-pb" aria-label="Back one bar">' + svg(ICON.prev) + '</button>' +
  '<button type="button" class="gd-play" aria-label="Play" disabled>' + svg('<path class="gd-pi" d="' + ICON.play + '"/>', 'big') + '</button>' +
  '<button type="button" class="gd-ic gd-nb" aria-label="Forward one bar">' + svg(ICON.next) + '</button>' +
  '<div class="gd-now"><b class="gd-n1"></b><span class="gd-n2"></span></div>' +
  '<button type="button" class="gd-tx gd-lp" aria-pressed="false">Loop section</button>' +
  '<div class="gd-seg gd-pk" role="group" aria-label="Play in key"></div>' +
  '<div class="gd-seg gd-spd" role="group" aria-label="Speed"><button type="button" data-v="0.5">50%</button><button type="button" data-v="0.75">75%</button><button type="button" data-v="1">100%</button></div></div></div>' +
  '<div class="gd-sf gd-r" hidden><button type="button" class="gd-tx gd-bk">Back</button><button type="button" class="gd-nx"></button></div></div>' +
  '<div class="gd-dlg" hidden><form role="dialog" aria-modal="true"><h2 class="gd-dh"></h2>' +
  '<div><h3>Start in</h3><div class="gd-ks"></div></div>' +
  '<div><h3>Key changes</h3><ul class="gd-ml"></ul><div class="gd-add"><select class="gd-mw" aria-label="Where the key changes"></select><select class="gd-mk2" aria-label="New key"></select><button type="button" class="gd-ma">Add</button></div></div>' +
  '<p class="gd-saved"></p>' +
  '<div class="gd-r"><button type="button" class="gd-tx gd-rs"></button><button type="button" class="gd-dn">Done</button></div></form></div>' +
  '<audio preload="auto" playsinline></audio>';

function esc(t) { return WS.esc(t); }
function fmt(s) { return WS.fmtTime(s); }
function cap(n) { return String(n).toLowerCase().replace(/(^| )\w/g, function (x) { return x.toUpperCase(); }); }
function ord(n) { return n + (n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }
function ord1(n) { return n === 1 ? '1st' : ord(n); }
function near(d) { d = ((d % 12) + 12) % 12; return d > 6 ? d - 12 : d; }

WS.guideView = function (v, mode) {
  var root = h('div', { class: 'gd m-' + mode, html: TEMPLATE });
  var q = function (s) { return root.querySelector('.gd-' + s); };
  var qa = function (s) { return WS.$$(s, root); };
  var scr = q('scr'), box = q('ch'), au = root.querySelector('audio'), dlg = q('dlg');
  var C = null, D = null, plan = null, S = [], G = {};
  var cur = 0, speed = 1, loop = false, occ = -1, ready = false, want = 0, quiet = 0, tok = 0, lastLine = null;
  var pinned = null, job = null, jobKey = '', loaded = '', reloadLater = false, wl = null, dead = false, rafId = 0, wakeMsgT = null, dirty = false, back = null, sig = '', aim = null;
  var view = WS.chordView() === 'num' ? 'rom' : 'let';
  var zoom = +WS.lsGet('ws-gd-zoom-' + mode, 1) || 1;
  var cx = document.createElement('canvas').getContext('2d');
  root.querySelector('.gd-head').insertBefore(ib('back', 'Back', WS.back, 'gd-back'), q('key'));
  if (mode === 'stage') { q('pf').hidden = true; q('sf').hidden = false; }
  var editing = false, sel = null, hist = [], barEnd = null, edBtn = null;
  root.setAttribute('data-t', WS.lsGet('ws-gd-theme-' + mode, mode === 'stage' ? 'dark' : WS.baseTheme()));

  /* ---------- data ---------- */
  // everything about the song and service, read fresh from the store
  function read() {
    var set = v.setId ? WS.setById(v.setId) : null;
    if (set && set.deleted === '1') set = null;
    var items = set ? WS.itemsOf(set) : [], songId = pinned || v.id, idx = -1;
    if (v.k === 'stage') {
      if (!set) return null;
      if (!songId) songId = items[v.idx] && items[v.idx].song;
      if (items[v.idx] && items[v.idx].song === songId) idx = v.idx;
    }
    var c = WS.songCtx(songId, set ? v.setId : null, idx >= 0 ? idx : v.idx);
    if (!c.song) return null;
    pinned = c.song.id; // a set reordered on another device must not swap the song on screen
    idx = c.item ? c.idx : -1;
    if (idx >= 0) v.idx = idx;
    var model = W.guideOf(c.sheet);
    if (model) { var rk = W.parseKey(c.marks._rk); if (rk) model.aud = rk.root; }
    return { set: idx >= 0 ? set : null, items: idx >= 0 ? items : [], idx: idx, item: c.item, song: c.song, songId: c.song.id, sheet: c.sheet, marks: c.marks, bpm: c.bpm, model: model };
  }
  function songKey() { return C.song.key || C.sheet.key; }
  function planNow() { return W.guidePlan(C.item || C.marks._keys, songKey(), D.minor); }
  function kn(pc) { return W.prettyChord(W.guideKeyName(pc, D.minor)); }
  function use() { return mode === 'stage' || !!MYKEYS[C.songId]; }
  function differs() { return plan.k !== D.aud || plan.mods.length > 0; }
  function build() { S = W.guideSections(D, plan, use()); }
  function savePlan(change) {
    if (C.item) WS.updateItem(C.set.id, C.idx, C.songId, function (it) { W.guideEdit(it, change, songKey(), D.minor); });
    else {
      var o = JSON.parse(JSON.stringify(C.marks._keys || {}));
      if (change.reset) o = {}; else W.guideEdit(o, change, songKey(), D.minor);
      delete o.key0; delete o.to; delete o.to0;
      WS.setMarks(C.songId, { _keys: o.key || o.mods ? o : undefined });
    }
    var fresh = read(); if (fresh && fresh.model) { C = fresh; D = C.model; }
    plan = planNow();
  }
  function secOf(i) { var s = 0; S.forEach(function (x, k) { if (x.i <= i) s = k; }); return s; }
  // keep the place in the song when the sections are split differently
  function keepPlace(f) { var at = S[cur] ? S[cur].i : 0; f(); build(); cur = secOf(at); }

  /* ---------- names ---------- */
  function parts(c, bar, sh) { return W.guideChordParts(c, bar.key, sh, view === 'rom', { triangle: WS.lsGet('ws-tri', true) !== false }); }

  /* ---------- drawing ---------- */
  function tw(t, s) { cx.font = '700 ' + s + 'px ' + (view === 'rom' ? '"GD Numeral","GD Fira",serif' : '"GD Fira",system-ui,sans-serif'); return cx.measureText(t).width; }
  function cw(p, s) { return tw(p[0], s) + (p[1] ? tw(p[1], s * .66) + s * .03 : 0) + (p[2] ? tw(p[2], s * .78) : 0); }
  function draw() {
    var st = getComputedStyle(box), W0 = Math.max(280, box.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight));
    var fs = Math.max(17, Math.min(46, W0 * .0425)) * zoom;
    build(); G = {};
    var html = '';
    S.forEach(function (s, k) {
      html += '<section class="gd-sec" data-k="' + k + '"><h2 class="gd-sh" style="font-size:' + Math.max(15, fs * .62) + 'px"><b>' + esc(s.n) + '</b>' + (s.play ? '<b class="gd-p">' + s.play + '</b>' : '') +
        (s.to != null ? '<b class="gd-p">' + toTxt(s) + '</b>' : '') + (mode === 'practice' ? '<time>' + s.t + '</time>' : '') + (s.cue ? '<i>' + esc(s.cue).replace(/ {3}/g, ' · ') + '</i>' : '') + '</h2>';
      s.lines.forEach(function (L) { html += line(L, W0, fs, s.sh, k, s.one); });
      html += '</section>';
    });
    box.innerHTML = html + '<div class="gd-mk" hidden></div>';
    occ = -1; aim = null; hi(); panel(); fit();
  }
  // one line of the chart as SVG: chords, staff, rhythm, bar lines, cues
  function line(L, width, fs, sh, sk, one) {
    var B = L.map(function (i) { var b = D.bars[i]; return one ? Object.assign({}, b, { l: 0, r: b.r === ':|.' ? '||' : b.r }) : b; });
    var beats = B.reduce(function (a, b) { return a + b.n; }, 0), pb = width / Math.max(D.full, beats), g = fs * .19;
    var hasUp = B.some(function (b) { return b.cue.some(function (c) { return c[2] === '^'; }); }), hasDn = B.some(function (b) { return b.cue.some(function (c) { return c[2] === '_'; }); });
    var hasSt = B.some(function (b) { return (b.ev || []).some(function (e) { return e[2] === 'h' || e[2] === 'n'; }); });
    var cs = Math.max(12.5, fs * .44), yc = fs * 1.02, yt = yc + fs * .2 + (hasSt ? fs * .62 : 0) + (hasUp ? cs * 1.12 : 0), ym = yt + 2 * g, yb = yt + 4 * g, H = yb + (hasDn ? cs * 1.35 : fs * .12) + fs * .16;
    var x = 0, o = '', top = '', X = [];
    // one chord size for the whole line, small enough that no two chords touch
    B.forEach(function (b, j) {
      var x0 = x, x1 = x + b.n * pb, first = L[j] === 0, ts = b.ts || (first ? D.time : null), lead = g * 1.2 + (b.l ? g * 2.1 : 0) + (ts ? g * 3 : 0);
      var px = function (t) { return x0 + lead + t / b.n * (x1 - x0 - lead); };
      var P = b.ch.map(function (c) { return parts(c[1], b, sh); }), u = (x1 - x0) / b.n, Q = X[j] = { x0: x0, x1: x1, ts: ts, px: px, f: fs, pl: [], P: P };
      for (var f = fs; ; f -= 1) {
        var r = j === B.length - 1 ? x1 + f * .14 - 1 : x1 + g * .8, ok = true, pl = []; // the last chord of a line ends inside it
        for (var n = b.ch.length - 1; n >= 0; n--) {
          var at = px(b.ch[n][0]), w = cw(P[n], f), room = r - f * .14 - at, sx = at, k = 1;
          if (w > room) { var mv = n ? Math.min(w - room, u * .34) : 0; sx = at - mv; k = Math.min(1, (room + mv) / w); if (k < .8) ok = false; }
          pl[n] = [sx, k]; r = sx;
        }
        if (ok || f <= fs * .5 || f <= 11) { Q.f = f; Q.pl = pl.map(function (z) { return [z[0], Math.max(.55, z[1])]; }); break; }
      }
      x = x1;
    });
    var end = x, i5;
    for (i5 = 0; i5 < 5; i5++) o += '<path class="st" d="M0 ' + (yt + i5 * g) + 'H' + end + '"/>';
    B.forEach(function (b, j) {
      var Q = X[j], x0 = Q.x0, x1 = Q.x1, ts = Q.ts, px = Q.px, f = Q.f, pl = Q.pl, i = L[j];
      top += '<rect class="bb" data-b="' + i + '" x="' + x0 + '" y="0" width="' + (x1 - x0) + '" height="' + H + '" rx="5"/>';
      G[sk + ':' + i] = { x0: x0, x1: x1, px: px, n: b.n, H: H };
      b.ch.forEach(function (c, n) {
        var p = Q.P[n];
        o += '<text class="cd" transform="translate(' + pl[n][0] + ' ' + yc + ') scale(' + pl[n][1] + ' 1)" font-size="' + f + '">' + esc(p[0]) +
          (p[1] ? '<tspan font-size="' + f * .66 + '" dx="' + f * .03 + '" dy="' + (-f * .2) + '">' + esc(p[1]) + '</tspan>' : '') +
          (p[2] ? '<tspan font-size="' + f * .78 + '"' + (p[1] ? ' dy="' + f * .2 + '"' : '') + '>' + esc(p[2]) + '</tspan>' : '') + '</text>';
      });
      if (b.pct) o += '<text class="cd" font-size="' + f + '" x="' + px(0) + '" y="' + yc + '">%</text>';
      if (ts) { var t = ts.split('/'), tx = x0 + (b.l ? g * 2.1 : 0) + g * 1.7; o += '<text class="tsg" font-size="' + g * 2.9 + '" x="' + tx + '" y="' + (yt + g * 2) + '">' + t[0] + '</text><text class="tsg" font-size="' + g * 2.9 + '" x="' + tx + '" y="' + (yt + g * 4) + '">' + t[1] + '</text>'; }
      // bar lines
      var vl = function (at, w) { return '<path class="bl" stroke-width="' + w + '" d="M' + at + ' ' + yt + 'V' + yb + '"/>'; };
      var dots = function (at) { return '<circle class="fk" cx="' + at + '" cy="' + (yt + 1.5 * g) + '" r="' + g * .24 + '"/><circle class="fk" cx="' + at + '" cy="' + (yt + 2.5 * g) + '" r="' + g * .24 + '"/>'; };
      var tk = g * .5;
      if (b.l) o += vl(x0 + tk / 2, tk) + vl(x0 + tk + g * .4, 1.6) + dots(x0 + tk + g * .95);
      if (b.r === ':|.') o += vl(x1 - tk / 2, tk) + vl(x1 - tk - g * .4, 1.6) + dots(x1 - tk - g * .95);
      else if (b.r === '|.') o += vl(x1 - tk / 2, tk) + vl(x1 - tk - g * .4, 1.6);
      else if (b.r === '||') o += vl(x1 - 1, 1.6) + vl(x1 - 1 - g * .5, 1.6);
      else o += vl(x1 - .8, 1.4);
      o += rhythm(b, px, x1, g, yt, ym);
      b.cue.forEach(function (c) {
        var t0 = W.guideCue(c[1], b.key, sh, view === 'rom'), u = c[2] === '^';
        cx.font = 'italic 600 ' + cs + 'px "GD Fira",system-ui,sans-serif';
        var tx2 = Math.max(0, Math.min(px(c[0]), width - cx.measureText(t0).width - 2));
        o += '<text class="cu" font-size="' + cs + '" x="' + tx2 + '" y="' + (u ? yt - (hasSt ? fs * .62 : 0) - cs * .28 : yb + cs * 1.02) + '">' + esc(t0) + '</text>';
      });
    });
    var label = B.map(function (b) { return b.ch.map(function (c) { return parts(c[1], b, sh).join(''); }).join(' '); }).join(', ') || 'hold';
    return '<svg class="gd-ln" viewBox="0 0 ' + width + ' ' + H + '" width="' + width + '" height="' + H + '" role="img" aria-label="' + esc(label) + '">' + top + o + '</svg>';
  }
  function rhythm(b, px, x1, g, yt, ym) {
    var ev = b.ev, stp = yt - g * 1.5, hw = g * 1.35;
    if (!ev) { ev = []; for (var s = 0; s < b.n; s++) ev.push([s, Math.min(1, b.n - s), 's']); }
    var o = '<g class="' + (b.ev ? '' : 'sl') + '">';
    ev.forEach(function (e, n) {
      var at = e[0], d = e[1], kd = e[2], m = e[3] || '', xx = px(at), K = kd === 'h' ? 'ht' : 'nh', F = kd === 'h' ? 'htf' : 'fk';
      if (kd === 'r') { o += '<path class="nh" stroke-width="' + g * .32 + '" stroke-linejoin="round" d="M' + (xx + g * .2) + ' ' + (yt + g * .45) + 'l' + g * .75 + ' ' + g * .95 + 'q' + (-g * .75) + ' ' + g * .55 + ' 0 ' + g * 1.15 + 'q' + (-g * 1.2) + ' ' + (-g * .25) + ' ' + (-g * .35) + ' ' + g * .85 + '"/>'; return; }
      if (d >= 2) o += '<path class="' + K + '" stroke-width="' + g * .24 + '" d="M' + xx + ' ' + (ym + g * .95) + 'L' + (xx + g * 1.15) + ' ' + (ym - g * .95) + 'h' + g * .75 + 'L' + (xx + g * .75) + ' ' + (ym + g * .95) + 'z"/>';
      else o += '<path class="' + K + '" stroke-width="' + g * .5 + '" d="M' + (xx + g * .1) + ' ' + (ym + g) + 'L' + (xx + hw - g * .05) + ' ' + (ym - g) + '"/>';
      if (D.six && d === 1 || d === .75) o += '<circle class="' + F + '" cx="' + (xx + hw + g * .75) + '" cy="' + (ym - g * .5) + '" r="' + g * .22 + '"/>';
      if (kd !== 's' && d < 4 && d !== b.n) {
        var sx = xx + hw;
        o += '<path class="' + K + '" stroke-width="' + g * .22 + '" d="M' + sx + ' ' + (ym - g * .9) + 'V' + stp + '"/>';
        if (d < 1) {
          var nx = ev[n + 1], pv = ev[n - 1], same = function (z) { return z && z[1] < 1 && z[2] !== 'r' && Math.floor(z[0]) === Math.floor(at); };
          if (same(nx)) o += '<path class="' + K + '" stroke-width="' + g * .5 + '" d="M' + sx + ' ' + (stp + g * .25) + 'H' + (px(nx[0]) + hw) + '"/>';
          if (d < .5 && same(pv)) o += '<path class="' + K + '" stroke-width="' + g * .5 + '" d="M' + (sx - g * 1.1) + ' ' + (stp + g * 1.05) + 'H' + sx + '"/>';
          // a short note with nothing to beam to gets a flag, so it does not read as a full beat
          if (!same(nx) && !same(pv)) o += '<path class="' + K + '" stroke-width="' + g * .22 + '" fill="none" d="M' + sx + ' ' + stp + 'q' + g * 1.1 + ' ' + g * .5 + ' ' + g * .85 + ' ' + g * 1.5 + '"/>';
        }
      }
      if (m.indexOf('>') >= 0) o += '<path class="' + K + '" stroke-width="' + g * .26 + '" d="M' + (xx + g * .3) + ' ' + (stp - g * 1.25) + 'l' + g * 1.5 + ' ' + g * .42 + 'l' + (-g * 1.5) + ' ' + g * .42 + '"/>';
      if (m.indexOf('f') >= 0) o += '<path class="' + K + '" stroke-width="' + g * .26 + '" d="M' + (xx - g * .2) + ' ' + (yt - g * .45) + 'q' + g * 1.2 + ' ' + (-g * 2) + ' ' + g * 2.4 + ' 0"/><circle class="' + F + '" cx="' + (xx + g) + '" cy="' + (yt - g * .7) + '" r="' + g * .2 + '"/>';
      if (m.indexOf('~') >= 0) { var nn = ev[n + 1], e2 = nn ? px(nn[0]) : x1 + g * .6; o += '<path class="' + K + '" stroke-width="' + g * .2 + '" d="M' + (xx + g * .7) + ' ' + (ym + g * 1.35) + 'q' + (e2 - xx) / 2 + ' ' + g * 1.1 + ' ' + (e2 - xx - g * .2) + ' 0"/>'; }
    });
    return o + '</g>';
  }

  /* ---------- map, key button, footer ---------- */
  function toTxt(s) { return s.to == null ? '' : (s.to > 0 ? 'UP' : 'DOWN') + ' TO ' + kn(s.k); }
  function map() {
    q('map').innerHTML = S.map(function (s, k) {
      return '<li><button type="button" data-k="' + k + '"><span class="gd-nm">' + esc(cap(s.n)) + '</span>' +
        (s.to != null ? '<span class="gd-up" aria-label="' + (s.to > 0 ? 'up' : 'down') + ' to ' + kn(s.k) + '">' + (s.to > 0 ? '↑' : '↓') + ' ' + kn(s.k) + '</span>' : '') +
        (s.play ? '<span class="gd-x">' + s.play.replace('PLAY ', '') + '</span>' : '') + '</button></li>';
    }).join('');
    q('trk').innerHTML = S.map(function (s, k) {
      var a = D.seq[s.i][3], z = S[k + 1] ? D.seq[S[k + 1].i][3] : D.endb;
      return '<i style="flex:' + (z - a) + ' 0 0" data-k="' + k + '">' + esc(cap(s.n)) + '</i>';
    }).join('') + '<b class="gd-pos"></b>';
  }
  function hi() {
    qa('.gd-sec').forEach(function (e, k) { e.classList.toggle('on', k === cur); });
    qa('.gd-map button').forEach(function (b, k) { b.setAttribute('aria-current', k === cur ? 'true' : 'false'); b.className = k < cur ? 'past' : ''; });
    qa('.gd-trk i').forEach(function (b, k) { b.classList.toggle('on', k === cur); });
    var b = qa('.gd-map button')[cur], n = q('nav');
    if (b) {
      if (window.innerWidth < 900) n.scrollLeft = b.offsetLeft - 60;
      else { var y = b.offsetTop - n.offsetTop; if (y < n.scrollTop || y + 50 > n.scrollTop + n.clientHeight) n.scrollTop = y - 80; }
    }
    var c = S[cur], nk = S.slice(cur + 1).filter(function (s) { return s.to != null; })[0];
    q('key').textContent = kn(c.k) + (nk ? ' ▸ ' + kn(nk.k) : '');
    q('key').setAttribute('aria-label', 'Key ' + kn(c.k) + (nk ? ', then ' + kn(nk.k) : '') + '. Change key');
    root.querySelector('.gd-view [data-v=let]').textContent = kn(c.k);
    v.sec = c.i; // a redraw or a switch of mode comes back to this section
    foot();
  }
  function smooth() { return matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'; }
  // Stage: how far below the top of the chart a section of height sh sits, so the part before it stays in view
  function above(sh) {
    var vh = scr.clientHeight;
    if (vh < 300) return Math.max(0, Math.min(6, vh - sh)); // a phone held sideways: every line counts
    return sh <= vh * .72 - 8 ? vh * .28 : sh <= vh ? Math.max(0, vh - sh - 8) : Math.min(60, vh * .2);
  }
  // just enough room under the chart for the last section to get to its place
  function fit() {
    var all = qa('.gd-sec'), e = all[all.length - 1];
    if (mode === 'stage' && e) box.style.paddingBottom = Math.max(12, Math.ceil(scr.clientHeight - above(e.offsetHeight) - e.offsetHeight - 4)) + 'px';
  }
  // aim is where the chart is heading, so a fast second tap does not measure a scroll that is still moving
  function scrollChart(top, how) { aim = Math.max(0, Math.min(top, scr.scrollHeight - scr.clientHeight)); scr.scrollTo({ top: aim, behavior: how || smooth() }); }
  function toSec(k, how) {
    var e = qa('.gd-sec')[k];
    if (e) scrollChart(k ? e.offsetTop - (mode === 'stage' ? above(e.offsetHeight) : 6) : 0, how);
  }
  function press(cls, val) { qa('.gd-' + cls + ' button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === String(val) ? 'true' : 'false'); }); }

  /* ---------- stage ---------- */
  // what comes after this song: {name, key}
  function nextItem() {
    var x = C.set && C.items[C.idx + 1];
    if (!x) return null;
    if (x.t === 'cue') return { name: x.text, key: '' };
    var song = WS.songById(x.song), k = x.key || (song && song.key) || '';
    return { name: WS.itemTitle(x), key: W.prettyChord(k) };
  }
  function foot() {
    if (mode !== 'stage') return;
    var n = S[cur + 1], nx = q('nx'), after = n ? null : nextItem();
    var pad = function (label, name, tags) {
      tags = tags.filter(Boolean).map(function (t) { return '<span class="gd-x">' + esc(t) + '</span>'; }).join('');
      return (label ? '<small>' + label + '</small>' : '') + '<span class="gd-nn' + (name.length > 13 ? ' long' : '') + '">' + esc(name) + '</span>' + (tags ? '<span class="gd-bd">' + tags + '</span>' : '');
    };
    nx.innerHTML = n ? pad('Next', n.n, [n.play, toTxt(n)])
      : after ? pad(after.key ? 'Next song' : 'Next', after.name, [after.key])
        : pad('', C.set ? 'End of the set' : 'End of the song', []);
  }
  function goItem(i, end) { if (!C.set || i < 0 || i >= C.items.length) return; WS.replaceTop({ k: 'stage', setId: C.set.id, idx: i, end: end }); }
  function step(d) {
    var e = qa('.gd-sec')[cur]; if (!e) return;
    // only a section taller than the screen takes an extra tap, and only while part of it is on screen
    var vh = scr.clientHeight, top = aim == null ? scr.scrollTop : aim, z = e.offsetTop + e.offsetHeight;
    if (d > 0 && e.offsetHeight > vh && e.offsetTop < top + vh && z > top + vh + 4) { scrollChart(Math.min(z - vh + 8, top + vh * .7)); return; }
    var n = cur + d;
    if (n < 0) { goItem(C.idx - 1, true); return; }
    if (n >= S.length) { goItem(C.idx + 1, false); return; }
    cur = n; hi(); toSec(cur);
  }
  function wake() {
    if (mode !== 'stage' || document.hidden || wl || dead) return;
    function fail() {
      say('This screen cannot be kept on. Set Auto-Lock to Never in Settings, Display, before you play.');
      clearTimeout(wakeMsgT); wakeMsgT = setTimeout(function () { say(''); }, 7000);
    }
    if (!('wakeLock' in navigator)) { fail(); return; }
    navigator.wakeLock.request('screen').then(function (l) {
      if (dead) { l.release(); return; }
      wl = l; l.addEventListener('release', function () { wl = null; });
    }).catch(fail);
  }

  /* ---------- practice ---------- */
  // a line of text above the controls, with buttons when something can be done about it
  function say(text, nodes) {
    var m = q('msg'); WS.clear(m); m.hidden = !text && !nodes;
    if (text) add(m, h('span', { class: 'gd-say', text: text }));
    if (nodes) add(m, h('div', { class: 'gd-acts' }, nodes));
  }
  function now() { return ready ? au.currentTime : want; }
  function sched() { return W.guideSchedule(S); }
  function cancelJob() { if (job) job.cancel(); job = null; jobKey = ''; }
  function noRecording() {
    var audio = C.song.audio, local = A.isLocal(audio);
    var text = !audio ? 'No recording linked yet.' : local ? A.OTHER_DEVICE : 'The recording is in Drive, not on this device yet.';
    var after = function () { var f = read(); if (f && f.model) { C = f; D = C.model; sig = signature(); load(); } };
    var pick = WS.localPick(C.song, 'gd-tx gd-main', after);
    pick[0].textContent = 'Choose the recording on this ' + WS.deviceName();
    var nodes = [pick[0], pick[1]];
    if (audio && !local) nodes.push(h('button', { type: 'button', class: 'gd-tx', text: 'Download the recording', onclick: function () {
      var btn = this; btn.disabled = true; btn.textContent = 'Downloading…';
      A.download(audio, { name: C.song.audioName, onProgress: function (i, n) { btn.textContent = 'Downloading… ' + Math.round(i / n * 100) + '%'; } })
        .then(function () { if (!dead) after(); })
        .catch(function (e) { btn.disabled = false; btn.textContent = 'Download the recording'; pick[2].className = 'gd-err'; pick[2].textContent = (e && e.message) || 'The download failed.'; });
    } }));
    nodes.push(h('button', { type: 'button', class: 'gd-tx', text: 'Choose from Drive', onclick: function () { WS.audioSheet(C.song, function () { WS.render(true); }); } }));
    nodes.push(pick[2]);
    say(text, nodes);
  }
  // put the right sound behind the play button: the recording, or a copy of it in the service keys
  function load() {
    var me = ++tok, on = !au.paused, sc = sched(), plain = sc.length === 1 && !sc[0][1];
    ready = false; reloadLater = false; barEnd = null; q('play').disabled = true; au.pause(); say(''); barBtn();
    var key = mode === 'practice' && !plain && C.song.audio ? A.keyCopyKey(C.song.audio, sc) : '';
    if (job && jobKey !== key) cancelJob();
    loaded = JSON.stringify([C.song.audio, sc]);
    if (mode !== 'practice') return;
    var id = C.song.audio;
    A.init().then(function () {
      if (me !== tok || dead) return;
      if (!id || !A.has(id)) { noRecording(); return; }
      var url = plain ? A.url(id) : A.keyCopyUrl(id, sc).then(function (u) {
        if (u || me !== tok || dead) return u;
        var progress = function (p) { if (me === tok && !dead) say('Making the practice sound in your keys… ' + Math.round(p * 100) + '%'); };
        progress(0);
        job = A.makeKeyCopy(id, sc, { onProgress: progress }); jobKey = key;
        return job.promise.then(function () { job = null; jobKey = ''; return A.keyCopyUrl(id, sc); });
      });
      return url.then(function (u) {
        if (me !== tok || dead) return;
        return new Promise(function (ok, no) {
          var t = setTimeout(ok, 4000); // some iPads load nothing until Play is pressed
          au.onloadedmetadata = function () { clearTimeout(t); if (me === tok) au.currentTime = want; ok(); };
          au.onerror = function () { clearTimeout(t); no({ message: 'This browser could not read the audio.' }); };
          au.src = u; au.load();
        }).then(function () {
          if (me !== tok || dead) return;
          rate(); ready = true; q('play').disabled = false; say(''); barBtn();
          if (on) au.play().catch(function (e) { say('The browser blocked playback: ' + e.message); });
          tick(true);
        });
      });
    }).catch(function (e) {
      if (me !== tok || dead || (e && e.cancelled)) return;
      job = null; jobKey = '';
      var why = (e && e.message) || 'The audio could not be opened.';
      say(plain ? why : 'Could not make the practice sound: ' + why + ' The chart still shows your keys. Tap ' + kn(D.aud) + ' recording to play the original.');
    });
  }
  function rate() { au.preservesPitch = au.webkitPreservesPitch = true; au.defaultPlaybackRate = au.playbackRate = speed; }
  function tOf(b) { return W.guideTime(D, b); }
  function seek(t) { t = Math.max(0, Math.min(D.end, t)); if (barEnd && (t < barEnd.a - .05 || t > barEnd.z)) barEnd = null; want = t; if (ready) au.currentTime = t; quiet = 0; tick(true); }
  function secT(k) { return [k ? S[k].at : 0, S[k + 1] ? S[k + 1].at : D.end]; }
  function where(t) {
    var b = (t - D.P0) / D.B, lo = 0, top = D.seq.length - 1;
    while (lo < top) { var m = (lo + top + 1) >> 1; if (D.seq[m][3] <= b + .001) lo = m; else top = m - 1; }
    return [lo, b];
  }
  function tick(force) {
    if (mode !== 'practice' || !D) return;
    var t = now();
    if (loop && ready && !au.paused) { var z = secT(cur); if (t >= z[1] - .02 || t < z[0] - .3) { au.currentTime = z[0]; t = z[0]; } }
    var w = where(t), i = w[0], b = w[1], at = D.seq[i], k = loop ? cur : secOf(i), bar = at[0], g = G[k + ':' + bar];
    if (!g) return;
    if (i !== occ || force) {
      occ = i; qa('.bb.on').forEach(function (e) { e.classList.remove('on'); });
      var r = root.querySelector('.gd-sec[data-k="' + k + '"] .bb[data-b="' + bar + '"]'); r.classList.add('on');
      if (k !== cur) { cur = k; hi(); }
      var sv = r.ownerSVGElement; g.el = sv;
      if ((sv !== lastLine || force) && Date.now() > quiet) {
        var sec = sv.closest('.gd-sec'), first = sec.querySelector('svg') === sv, y = sec.offsetTop + (first ? 0 : sv.getBoundingClientRect().top - sec.getBoundingClientRect().top);
        var height = scr.clientHeight, to = Math.max(0, y - height * .16);
        if (Math.abs(to - scr.scrollTop) > height * .12 || force) scr.scrollTo({ top: to, behavior: force ? 'auto' : smooth() });
      }
      lastLine = sv;
      var s = S[k], flat = [].concat.apply([], s.lines);
      q('n1').textContent = cap(s.n) + (at[2] > 1 ? ', time ' + at[1] + ' of ' + at[2] : '') + ', bar ' + (flat.indexOf(bar) + 1);
    }
    var m = q('mk'), svg0 = g.el;
    if (!m || !svg0) return;
    var br = box.getBoundingClientRect(), sr = svg0.getBoundingClientRect(), n = Math.max(0, Math.min(g.n, b - at[3]));
    m.hidden = false; m.style.height = g.H + 'px'; m.style.transform = 'translate(' + (sr.left - br.left + g.px(n)) + 'px,' + (sr.top - br.top) + 'px)';
    var bt = Math.max(1, Math.min(Math.ceil(g.n), Math.floor(b - at[3] + .001) + 1)); q('n2').textContent = fmt(t) + ', beat ' + bt + ' of ' + g.n;
    q('pos').style.left = Math.max(0, Math.min(100, (b - D.seq[0][3]) / (D.endb - D.seq[0][3]) * 100)) + '%';
  }
  function raf() {
    if (dead) return;
    if (!au.paused) {
      // "Play bar" stops at the end of the bar and goes back to its start
      if (barEnd && au.currentTime >= barEnd.z - .02) { var a = barEnd.a; barEnd = null; au.pause(); seek(a + .001); }
      else tick();
    }
    rafId = requestAnimationFrame(raf);
  }
  function playIcon() { root.querySelector('.gd-pi').setAttribute('d', au.paused ? ICON.play : ICON.pause); q('play').setAttribute('aria-label', au.paused ? 'Play' : 'Pause'); barBtn(); }
  au.onplay = playIcon;
  au.onpause = function () { barEnd = null; playIcon(); if (reloadLater && !dead) { want = au.currentTime; load(); } };
  au.onended = function () { playIcon(); seek(0); };
  function jump(d) { var n = Math.max(0, Math.min(D.seq.length - 1, where(now())[0] + d)); if (loop && secOf(n) !== cur) return; seek(tOf(D.seq[n][3]) + .005); }

  /* ---------- header ---------- */
  function header() {
    var name = q('name'); WS.clear(name);
    if (C.set) {
      var sel = h('select', { 'aria-label': 'Song' }), no = 0, pos = 0, total = 0;
      C.items.forEach(function (x, i) {
        if (x.t !== 'song') return;
        total++; no++; if (i === C.idx) pos = no;
        sel.appendChild(h('option', { value: i, text: no + '. ' + WS.itemTitle(x) }));
      });
      sel.value = C.idx;
      sel.addEventListener('change', function () {
        var i = +sel.value, x = C.items[i];
        WS.replaceTop(mode === 'stage' ? { k: 'stage', setId: C.set.id, idx: i } : { k: 'learn', id: x.song, setId: C.set.id, idx: i });
      });
      add(name, sel);
    } else add(name, h('div', { class: 'gd-only', text: C.song.title }));
    var bits = [];
    if (C.set) bits.push(pos + ' of ' + total);
    if (C.item && C.item.singer) bits.push(C.item.singer);
    if (C.bpm) bits.push(D.six ? '♪ = ' + Math.round(C.bpm * 2) : Math.round(C.bpm * 10) / 10 + ' BPM');
    bits.push(D.time);
    if (C.item && C.item.note) bits.push(C.item.note);
    if (mode === 'stage' && C.song.patch) bits.push(C.song.patch);
    q('meta').textContent = bits.join(', ');
  }
  function paint() {
    root.classList.toggle('rom', view === 'rom');
    press('mode', mode); press('view', view); press('spd', speed);
    header();
    var pk = q('pk'), df = mode === 'practice' && differs();
    pk.hidden = !df;
    pk.innerHTML = df ? '<button type="button" data-v="false">' + kn(D.aud) + '<span> recording</span></button><button type="button" data-v="true">' + [plan.k].concat(plan.mods.map(function (m) { return m.k; })).map(kn).join(' ▸ ') + '<span> my key' + (plan.mods.length ? 's' : '') + '</span></button>' : '';
    press('pk', !!MYKEYS[C.songId]);
    build(); cur = Math.max(0, Math.min(cur, S.length - 1)); map(); draw();
    if (mode === 'practice') tick(true); else toSec(cur, 'auto');
  }
  // draw again without losing the place on screen
  function keep() {
    if (dead) return;
    var y = scr.scrollTop; press('view', view); root.classList.toggle('rom', view === 'rom'); build(); map(); draw(); scr.scrollTop = y;
    if (mode === 'practice') tick(true); else toSec(cur, 'auto');
  }

  /* ---------- fixing chords and bars (Practice only) ---------- */
  function checked() { return !!C.marks._ok || C.src === 'checked'; }
  function statusLine() {
    q('line').hidden = mode !== 'practice' || checked();
    q('line').firstChild.textContent = editing ? 'Not checked yet. Play it and listen.' : 'Not checked yet. Play it and listen. Tap Edit to fix a chord.';
  }
  function chartRight() {
    WS.markChecked(C.songId, C.set ? C.set.id : null, C.set ? C.idx : undefined);
    refresh(); statusLine(); panel(); toast('Marked as checked.');
  }
  function notChecked() {
    WS.markUnchecked(C.songId, C.set ? C.set.id : null, C.set ? C.idx : undefined);
    refresh(); statusLine(); panel(); toast('Marked as not checked.');
  }
  function refresh() { var f = read(); if (f && f.model) { C = f; D = C.model; plan = planNow(); sig = signature(); } return !!(f && f.model); }
  function setEditing(on) {
    editing = mode === 'practice' && on; v.edit = editing;
    root.classList.toggle('ed', editing);
    if (edBtn) { edBtn.setAttribute('aria-pressed', editing ? 'true' : 'false'); edBtn.innerHTML = WS.icon(editing ? 'check' : 'edit') + '<span>' + (editing ? 'Done' : 'Edit') + '</span>'; }
    if (!editing) { sel = null; barEnd = null; }
    else if (loop) q('lp').click(); // the loop button is out of sight on a phone while editing
    panel();
  }
  // the selected bar as it is now, or null when it is gone
  function info() {
    if (!sel) return null;
    var k = S.findIndex(function (s) { return s.src === sel.src && sel.p >= s.p0 && sel.p < s.p0 + s.cnt; });
    if (k < 0) k = S.findIndex(function (s) { return s.src === sel.src; });
    var flat = k < 0 ? [] : [].concat.apply([], S[k].lines);
    if (flat.indexOf(sel.i) < 0) { sel = null; return null; }
    var rb = W.resolveBars(C.sheet)[sel.i], places = W.guidePlaces(rb.units, rb.mbu, rb.bar.ch);
    var here = places.filter(function (x) { return x.at <= sel.at; }).pop() || places[0];
    sel.at = here.at;
    return { k: k, s: S[k], i: sel.i, n: flat.indexOf(sel.i) + 1, rb: rb, places: places, sym: here.sym, sh: S[k].sh };
  }
  function barRect(k, i) { return root.querySelector('.gd-sec[data-k="' + k + '"] .bb[data-b="' + i + '"]'); }
  // where bar i of section k starts in the recording, this time through
  function occurrence(k, i) {
    var end = S[k + 1] ? S[k + 1].i : D.seq.length, list = D.seq.slice(S[k].i, end).filter(function (z) { return z[0] === i; }), c = D.seq[Math.max(0, occ)];
    return list.filter(function (z) { return k === cur && z[1] === c[1]; })[0] || list[0];
  }
  function reveal() {
    var x = info(), r = x && barRect(x.k, x.i);
    if (!r) return;
    var vr = scr.getBoundingClientRect(), b = r.getBoundingClientRect();
    if (b.top < vr.top || b.bottom > vr.bottom) scr.scrollTop += b.top - vr.top - Math.max(4, (vr.height - b.height) / 3);
  }
  function select(k, i, x) {
    au.pause();
    var rb = W.resolveBars(C.sheet)[i], ch = rb.bar.ch || [], g = G[k + ':' + i];
    var before = sel && sel.i === i ? sel.before : E.clone(ch);
    var left = function (p) { return g.px(p.at / rb.mbu) <= x + 8; }, places = W.guidePlaces(rb.units, rb.mbu, ch);
    var at = places.filter(function (p) { return p.sym && left(p); }).pop() || places.filter(left).pop() || places[0];
    sel = { src: S[k].src, p: S[k].p0, i: i, at: at.at, before: before };
    var y = scr.scrollTop;
    if (loop) { cur = k; hi(); }
    seek(tOf(occurrence(k, i)[3]) + .005);
    scr.scrollTop = y; panel(); reveal();
  }
  function playBar() {
    var x = info(); if (!x || !ready) return;
    if (barEnd && !au.paused) { au.pause(); return; }
    var o = occurrence(x.k, x.i), a = tOf(o[3]), z = tOf(o[3] + D.bars[x.i].n);
    if (loop) { cur = x.k; hi(); }
    var y = scr.scrollTop; barEnd = null; seek(a + .001); scr.scrollTop = y; reveal();
    barEnd = { a: a, z: z }; quiet = Date.now() + 3000;
    au.play().then(function () { say(''); barBtn(); }).catch(function (e) { barEnd = null; say('The browser blocked playback: ' + e.message); });
  }
  function barBtn() {
    var b = root.querySelector('.gd-pbar'); if (!b) return;
    b.disabled = !ready; b.textContent = barEnd && !au.paused ? 'Stop' : 'Play bar';
  }
  // change the sheet: kept for undo, saved at once, drawn again in place
  function edit(fn, marks) {
    if (!refresh()) return false;
    var before = JSON.stringify(C.sheet), sh = E.clone(C.sheet), was = sel && E.clone(sel);
    if (fn(sh) === false) return false;
    var after = JSON.stringify(sh);
    if (after === before) return false;
    var back2 = null;
    if (marks) { back2 = {}; Object.keys(marks).forEach(function (k) { back2[k] = C.marks[k]; }); }
    hist.push({ before: before, after: after, marks: back2, sel: was });
    if (hist.length > 60) hist.shift();
    WS.saveSheet(C.songId, sh);
    if (marks) WS.setMarks(C.songId, marks);
    redraw();
    return true;
  }
  function undo() {
    if (!refresh()) return;
    var u = hist[hist.length - 1];
    if (!u) { toast('Nothing to undo.'); return; }
    if (JSON.stringify(C.sheet) !== u.after) { hist = []; toast('The chart changed on another device, so undo is cleared.'); redraw(); return; }
    hist.pop();
    WS.saveSheet(C.songId, JSON.parse(u.before));
    if (u.marks) WS.setMarks(C.songId, u.marks);
    sel = u.sel; redraw(); reveal();
  }
  // same scroll place, same selection, and the sound only made again when its key changes moved
  function redraw() {
    var y = scr.scrollTop;
    if (!refresh()) { WS.render(true); return; }
    build(); map(); draw(); tick(true); scr.scrollTop = y;
    if (JSON.stringify([C.song.audio, sched()]) !== loaded) {
      if (!au.paused) { reloadLater = true; say('The bars changed. Pause to update the sound.'); }
      else { if (ready) want = au.currentTime; load(); }
    }
  }

  function letters(sym, x) { return W.guideChordParts(sym, D.bars[x.i].key, x.sh, false, { triangle: WS.lsGet('ws-tri', true) !== false }).join(''); }
  // a chord as tapped on screen (or null), put at the selected beat
  function putChord(shown) {
    var x = info(); if (!x) return;
    if (shown) { Synth.unlock(); if (au.paused) Synth.chord(Synth.chordMidis(shown, 48)); }
    var key = x.rb.key, at = sel.at;
    edit(function (sh) { W.barOps.setChord(sh.bars, x.i, at, shown ? W.guideStored(shown, x.sh, key) : null); });
  }
  function moveChord(dir) {
    var x = info(); if (!x) return;
    if (!x.sym) { toast('There is no chord on this beat.'); return; }
    var step = Math.max(1, x.rb.sub / 8) * dir, at = sel.at, to = W.guideMove(x.rb.bar.ch, at, step, x.rb.units);
    if (to == null) { toast(at + step < 0 || at + step >= x.rb.units ? 'It cannot leave the bar.' : 'There is another chord there.'); return; }
    edit(function (sh) {
      W.barOps.setChord(sh.bars, x.i, at, null); W.barOps.setChord(sh.bars, x.i, to, x.sym);
      sel.at = to;
    });
  }
  function changeBar(op) {
    var x = info(); if (!x) return;
    var sec = W.guideSecAt(C.sheet, x.i);
    if (op === 'remove' && sec.from === sec.to) { toast('A section needs at least one bar.'); return; }
    var done = edit(function (sh) {
      if (!W.guideBar(sh, op, x.i)) return false;
      var i = op === 'remove' ? Math.min(x.i, sec.to - 1) : x.i + 1;
      sel = { src: sel.src, p: sel.p, i: i, at: 0, before: E.clone(sh.bars[i].ch || []) };
    });
    if (done) { reveal(); toast('Everything after this bar moves by one bar in the recording. Undo if that is wrong.', 6000); }
  }
  function sectionSheet() {
    var x = info(); if (!x) return;
    var src = x.s.src, sec = C.sheet.guide.secs[src], was = cap(sec.n || ''), cueWas = String(sec.cue || '').replace(/ {3}/g, ' · ');
    var name = h('input', { type: 'text', value: was, 'aria-label': 'Section name' });
    var cue = h('input', { type: 'text', value: cueWas, 'aria-label': 'Cue' });
    var s = sheet([h('h3', { text: 'Section' }), h('label', { class: 'fld' }, h('small', { text: 'Name' }), name), h('label', { class: 'fld' }, h('small', { text: 'Cue for the band' }), cue),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn grow', text: 'Cancel', onclick: function () { s.close(); } }),
        h('button', { type: 'button', class: 'btn pri grow', text: 'Save', onclick: function () {
          var nn = name.value.trim(), nc = cue.value.trim();
          if (!nn) { toast('Type a name first.'); return; }
          if (!refresh()) return;
          var from = W.guideSecAt(C.sheet, x.i).from, label = C.sheet.bars[from].label, patch = null;
          if (nn !== was && label) patch = W.renameMarks(C.marks, label, nn);
          s.close();
          edit(function (sh) {
            var t = sh.guide.secs[src];
            if (nn !== was) {
              t.n = t.n && t.n === t.n.toUpperCase() ? nn.toUpperCase() : nn;
              if (sh.bars[from].label) sh.bars[from].label = nn;
            }
            if (nc !== cueWas) t.cue = nc.replace(/ · /g, '   ');
          }, patch);
        } }))]);
  }

  function btn(cls, text, fn, attrs) { return h('button', Object.assign({ type: 'button', class: cls, text: text, onclick: fn }, attrs || {})); }
  function panel() {
    var el = q('ep');
    el.hidden = !editing; statusLine();
    qa('.bb.sel').forEach(function (e) { e.classList.remove('sel'); });
    if (!editing) { WS.clear(el); return; }
    var x = info(), opsAt = el.querySelector('.gd-eops'), left = opsAt ? opsAt.scrollLeft : 0;
    WS.clear(el);
    var ok = checked() ? null : btn('gd-tx gd-okm', 'Chords are right', chartRight);
    if (!x) {
      add(el, h('div', { class: 'gd-eh' }, h('span', { class: 'gd-hint', text: 'Tap a bar to change its chords.' }), ok, btn('gd-tx gd-undo', 'Undo', undo)));
      return;
    }
    var r = barRect(x.k, x.i); if (r) r.classList.add('sel');
    var key = x.rb.key, shownKey = W.guideShownKey(key, x.sh);
    var stored = function (sym) { return W.guideStored(sym, x.sh, key); };
    var same = function (a, b) {
      var p = a && W.chordRoot(a), o = b && W.chordRoot(b);
      return p && o ? p.root === o.root && p.qual === o.qual && p.bass === o.bass : a === b;
    };
    var pads = W.padsFor(shownKey).slice(0, 9);
    var variants = function (base) {
      WS.variantSheet(W.chordRoot(base) ? base : pads[0].sym, { flats: W.usesFlats(shownKey), label: function (s) { return letters(stored(s), x); }, pick: putChord });
    };
    var cur2 = x.sym ? W.guideShown(x.sym, x.sh, key) : null;
    add(el, h('div', { class: 'gd-eh' }, h('b', { text: cap(x.s.n) + ', bar ' + x.n }), btn('gd-tx gd-pbar', 'Play bar', playBar), btn('gd-tx gd-undo', 'Undo', undo)),
      h('div', { class: 'gd-beats', role: 'group', 'aria-label': 'Beat' }, x.places.map(function (p) {
        return h('button', { type: 'button', 'aria-pressed': p.at === sel.at ? 'true' : 'false', onclick: function () { sel.at = p.at; panel(); } },
          h('small', { text: p.label }), h('b', { text: p.sym ? parts(p.sym, D.bars[x.i], x.sh).join('') : '–' }));
      })),
      h('div', { class: 'pads' }, pads.map(function (p) {
        var at = stored(p.sym);
        return WS.padButton({ label: p.label, name: letters(at, x), sym: p.sym }, same(x.sym, at), function () { putChord(p.sym); }, function () { variants(p.sym); });
      }), h('button', { type: 'button', class: 'pad', title: 'Hold a pad for 7, 9, sus or another bass', onclick: function () { variants(cur2 || pads[0].sym); } }, h('span', { class: 'n', text: '…' }), h('span', { class: 'c', text: 'More' }))));
    var twins = W.guideTwins(C.sheet, x.i, sel.before);
    var ops = h('div', { class: 'gd-eops' },
      twins.length ? btn('gd-tx gd-same', 'Same fix in ' + twins.map(function (t) { return cap(t.n); }).join(', '), function () {
        edit(function (sh) {
          var ch = sh.bars[x.i].ch || [];
          twins.forEach(function (t) { sh.bars[t.i].ch = E.clone(ch); delete sh.bars[t.i].rep; });
          sel.before = E.clone(ch);
        });
        toast('Fixed there too.');
      }) : null,
      ok,
      btn('gd-tx', 'Remove chord', function () { if (!x.sym) toast('There is no chord on this beat.'); else putChord(null); }),
      btn('gd-tx', 'Half beat earlier', function () { moveChord(-1); }),
      btn('gd-tx', 'Half beat later', function () { moveChord(1); }),
      btn('gd-tx', 'Add bar after', function () { changeBar('add'); }),
      btn('gd-tx', 'Duplicate bar', function () { changeBar('dup'); }),
      btn('gd-tx', 'Remove bar', function () { changeBar('remove'); }),
      btn('gd-tx', 'Section…', sectionSheet),
      btn('gd-tx', 'Full sheet', function () { openFrom({ k: 'song', mode: 'transcribe' }); }));
    add(el, ops);
    ops.scrollLeft = twins.length ? 0 : left;
    barBtn();
  }
  function openFrom(extra) { au.pause(); WS.go(Object.assign({ id: C.songId, setId: C.set ? C.set.id : null, idx: C.set ? C.idx : undefined }, extra)); }

  /* ---------- the Keys panel ---------- */
  function steps(d) { if (!d) return 'no change'; var a = Math.abs(d); return (d > 0 ? 'up ' : 'down ') + (a === 1 ? '½ step' : a % 2 ? (a - 1) / 2 + '½ steps' : a === 2 ? '1 step' : a / 2 + ' steps'); }
  function secStart(s, p) { var sc = D.secs[s], len = [].concat.apply([], sc.lines).length; return tOf(D.seq[sc.i + (p - 1) * len][3]); }
  function keysUI() {
    q('dh').textContent = 'Keys for ' + C.song.title;
    q('saved').textContent = 'Works without internet. ' + (C.set ? 'Saved for this service.' : 'Saved for this song.');
    q('rs').textContent = C.set ? 'Use set list keys' : 'Use the song key';
    var html = '';
    for (var k = 0; k < 12; k++) html += '<button type="button" data-k="' + k + '" aria-pressed="' + (k === plan.k ? 'true' : 'false') + '">' + kn(k) + (k === D.aud ? '<small>recording</small>' : C.set && k === plan.list ? '<small>set list</small>' : '') + '</button>';
    q('ks').innerHTML = html;
    var at = plan.k;
    var rows = plan.mods.map(function (m, i) {
      var d = near(m.k - at); at = m.k;
      var ok = D.secs[m.s] && m.p <= D.secs[m.s].R;
      return '<li><b>' + (ok ? esc(cap(D.secs[m.s].n)) + (m.p > 1 ? ', ' + ord(m.p) + ' time' : '') + ' <span class="gd-at">at ' + fmt(secStart(m.s, m.p)) + '</span>' : 'A part that is not in the chart any more') +
        '</b><span>' + steps(d) + '</span><span class="gd-t">' + kn(m.k) + '</span><button type="button" class="gd-tx" data-i="' + i + '">Remove</button></li>';
    }).join('');
    q('ml').innerHTML = rows || '<li><span>None yet.' + (C.item && plan.to != null ? ' The set list says up to ' + kn(plan.to) + ', but not where.' : '') + '</span></li>';
  }
  function opts(first) {
    var cnt = {}, tot = {}, html = '';
    D.secs.forEach(function (s) { tot[s.n] = (tot[s.n] || 0) + 1; });
    D.secs.forEach(function (s, k) {
      cnt[s.n] = (cnt[s.n] || 0) + 1;
      for (var p = 0; p < s.R; p++) if (k + p) html += '<option value="' + k + ':' + (p + 1) + '">' + esc(cap(s.n)) + (tot[s.n] > 1 ? ' (' + ord1(cnt[s.n]) + ')' : '') + (p ? ', ' + ord(p + 1) + ' time' : '') + ', ' + fmt(secStart(k, p + 1)) + '</option>';
    });
    q('mw').innerHTML = html;
    var k2 = ''; for (var k = 0; k < 12; k++) k2 += '<option value="' + k + '">to ' + kn(k) + '</option>';
    q('mk2').innerHTML = k2;
    if (first) { var n = S[Math.min(S.length - 1, mode === 'stage' ? cur + 1 : Math.max(1, cur))]; if (n) q('mw').value = n.src + ':' + n.p0; }
    var last = plan.mods.length ? plan.mods[plan.mods.length - 1].k : null;
    q('mk2').value = last != null ? (last + 1) % 12 : C.item && plan.to != null ? plan.to : (plan.k + 1) % 12;
  }
  function keysOpen() { back = document.activeElement; dirty = false; if (!au.paused) { want = au.currentTime; au.pause(); } keysUI(); opts(true); dlg.hidden = false; q('dn').focus({ preventScroll: true }); }
  function keysClose() { dlg.hidden = true; if (back && back.isConnected) back.focus({ preventScroll: true }); if (dirty && mode === 'practice') load(); dirty = false; }
  function changed(change) {
    if (ready) want = au.currentTime;
    dirty = true;
    keepPlace(function () { savePlan(change); MYKEYS[C.songId] = differs(); });
    sig = signature(); keysUI(); paint();
  }

  /* ---------- More ---------- */
  function more() {
    var s, list = [];
    function item(label, fn) { list.push(h('button', { type: 'button', text: label, onclick: function () { s.close(); fn(); } })); }
    if (mode === 'practice') {
      item('Edit chords', function () { setEditing(true); });
      if (checked()) item('Mark as not checked', notChecked);
    } else item('Edit chords', function () {
      WS.replaceTop({ k: 'learn', id: C.songId, setId: C.set ? C.set.id : null, idx: C.set ? C.idx : undefined, sec: S[cur].i, edit: true });
    });
    item('Full sheet (chords, typing, staff)', function () { openFrom({ k: 'song', mode: 'transcribe' }); });
    item('Learn screen (loops with YouTube, band hits)', function () { openFrom({ k: 'learn', old: true }); });
    item('Listen', function () { openFrom({ k: 'song', mode: 'listen' }); });
    item('Song details', function () { au.pause(); WS.editSong(WS.songById(C.songId), function () { WS.render(true); }); });
    item('Audio file', function () { au.pause(); WS.audioSheet(WS.songById(C.songId), function () { WS.render(true); }); });
    s = sheet([h('h3', { text: C.song.title }), h('div', { class: 'menu-list' }, list)]);
  }
  if (mode === 'practice') {
    edBtn = h('button', { type: 'button', class: 'gd-tx gd-edit', 'aria-pressed': 'false', html: WS.icon('edit') + '<span>Edit</span>', onclick: function () { setEditing(!editing); } });
    add(root.querySelector('.gd-head'), edBtn);
    root.classList.add('can-edit');
  }
  add(root.querySelector('.gd-head'), ib('more', 'More', more, 'gd-more'));
  q('ok').onclick = chartRight;

  /* ---------- controls ---------- */
  function on(cls, fn) { q(cls).addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) fn(b.getAttribute('data-v'), b); }); }
  on('mode', function (m) {
    if (m === mode) return;
    var sec = S[cur].i;
    if (m === 'stage') WS.replaceTop(C.set ? { k: 'stage', setId: C.set.id, idx: C.idx, sec: sec } : { k: 'guide', id: C.songId, mode: 'stage', sec: sec });
    else WS.replaceTop({ k: 'learn', id: C.songId, setId: C.set ? C.set.id : null, idx: C.set ? C.idx : undefined, sec: sec });
  });
  on('view', function (x) { view = x; WS.setChordView(x === 'rom' ? 'num' : 'name'); sig = signature(); keep(); });
  function size(d) { zoom = Math.max(.7, Math.min(1.5, Math.round((zoom + d) * 10) / 10)); WS.lsSet('ws-gd-zoom-' + mode, zoom); keep(); }
  q('sm').onclick = function () { size(-.1); }; q('bg').onclick = function () { size(.1); };
  q('thm').onclick = function () { var t = root.getAttribute('data-t') === 'dark' ? 'light' : 'dark'; root.setAttribute('data-t', t); WS.lsSet('ws-gd-theme-' + mode, t); };
  q('map').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; cur = +b.getAttribute('data-k'); hi(); if (mode === 'stage') toSec(cur); else seek(secT(cur)[0]); };
  q('key').onclick = keysOpen; q('kb').onclick = keysOpen; q('dn').onclick = keysClose;
  dlg.onclick = function (e) { if (e.target === dlg) keysClose(); };
  dlg.firstChild.onsubmit = function (e) { e.preventDefault(); };
  q('ks').onclick = function (e) { var b = e.target.closest('button'); if (b) { changed({ start: +b.getAttribute('data-k') }); opts(); } };
  q('ma').onclick = function () { var x = q('mw').value.split(':').map(Number); if (!q('mw').value) return; changed({ add: { s: x[0], p: x[1], k: +q('mk2').value } }); opts(); };
  q('ml').onclick = function (e) { var b = e.target.closest('button'); if (b) { changed({ remove: +b.getAttribute('data-i') }); opts(); } };
  q('rs').onclick = function () { changed({ reset: true }); opts(true); };
  box.onclick = function (e) {
    if (mode === 'stage') { var sec = e.target.closest('.gd-sec'); if (sec) { cur = +sec.getAttribute('data-k'); hi(); toSec(cur); } return; }
    var s = e.target.closest('svg.gd-ln'); if (!s) return;
    var x = e.clientX - s.getBoundingClientRect().left, k = +s.closest('.gd-sec').getAttribute('data-k');
    var bb = WS.$$('.bb', s).filter(function (b) { var g = G[k + ':' + b.getAttribute('data-b')]; return x >= g.x0 && x < g.x1; })[0]; if (!bb) return;
    var j = +bb.getAttribute('data-b');
    if (editing) { select(k, j, x); return; }
    var same = occurrence(k, j);
    if (loop) { cur = k; hi(); }
    seek(tOf(same[3]) + .005);
  };
  WS.stagePad(q('bk'), function () { step(-1); }); WS.stagePad(q('nx'), function () { step(1); });
  q('play').onclick = function () {
    if (!ready) return;
    if (au.paused) { quiet = 0; au.play().then(function () { say(''); }).catch(function (e) { say('The browser blocked playback: ' + e.message); }); } else au.pause();
  };
  q('pb').onclick = function () { jump(-1); }; q('nb').onclick = function () { jump(1); };
  q('lp').onclick = function () { loop = !loop; q('lp').setAttribute('aria-pressed', loop ? 'true' : 'false'); tick(true); };
  on('spd', function (x) { speed = +x; press('spd', speed); rate(); });
  on('pk', function (x) { if (ready) want = au.currentTime; keepPlace(function () { MYKEYS[C.songId] = x === 'true'; }); paint(); load(); });
  q('trk').onclick = function (e) {
    var r = q('trk').getBoundingClientRect(), a = D.seq[0][3], t = tOf(a + (e.clientX - r.left) / r.width * (D.endb - a));
    if (loop) { cur = secOf(where(t)[0]); hi(); }
    seek(t);
  };
  ['wheel', 'touchmove'].forEach(function (n) { scr.addEventListener(n, function () { quiet = Date.now() + 5000; }, { passive: true }); });
  // moved by hand: go by where the chart really is
  ['wheel', 'touchstart', 'mousedown'].forEach(function (n) { scr.addEventListener(n, function () { aim = null; }, { passive: true }); });

  /* ---------- keyboard and pedal ---------- */
  function onKey(e) {
    if (document.querySelector('.sheet-bg')) return;
    if (!dlg.hidden) { if (e.key === 'Escape') keysClose(); return; }
    var t = e.target, tag = t && t.tagName;
    if (/^(SELECT|INPUT|TEXTAREA)$/.test(tag) || e.metaKey || e.ctrlKey) return;
    var f = ['ArrowRight', 'ArrowDown', 'PageDown'].indexOf(e.key) >= 0, b = ['ArrowLeft', 'ArrowUp', 'PageUp'].indexOf(e.key) >= 0, sp = e.key === ' ' || e.key === 'Enter';
    if (mode === 'stage') {
      if (f || (sp && (tag !== 'BUTTON' || t.closest('.gd-foot')))) { e.preventDefault(); if (!e.repeat) step(t.classList && t.classList.contains('gd-bk') && sp ? -1 : 1); }
      else if (b) { e.preventDefault(); if (!e.repeat) step(-1); }
    } else if (e.key === 'Escape' && editing) { e.preventDefault(); setEditing(false); }
    else if (e.key === ' ' && (tag !== 'BUTTON' || (editing && t.closest('.gd-ep')))) { e.preventDefault(); q('play').click(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); jump(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); jump(-1); }
  }
  // Space on a focused button would also click it on key up
  function onKeyUp(e) { if (e.key === ' ' && e.target && e.target.tagName === 'BUTTON' && e.target.closest(mode === 'stage' ? '.gd-foot' : '.gd-ep')) e.preventDefault(); }

  /* ---------- changes from the Sheet or the audio store ---------- */
  function signature() {
    var it = C.item || {};
    return JSON.stringify([C.sheet.guide, C.sheet.bars, C.sheet.key, it.key, it.key0, it.mods, it.to, it.singer, it.note, it.only, C.marks._keys, C.marks._rk,
      C.items.map(function (x) { return [x.t, x.song, x.title, x.key, x.text]; }), C.marks._ok, C.src, C.idx, C.song.title, C.song.key, C.bpm, C.song.patch, C.song.audio, A.state(C.song.audio), WS.chordView(), WS.lsGet('ws-tri', true)]);
  }
  function onData() {
    if (dead || !D) return;
    var f = read();
    if (!f) { WS.back(); return; }
    if (!f.model) { WS.replaceTop(v); return; }
    var old = C; C = f;
    var next = signature();
    if (next === sig) { C = old; return; }
    sig = next;
    view = WS.chordView() === 'num' ? 'rom' : 'let';
    var at = S[cur] ? S[cur].i : 0, y = scr.scrollTop;
    var had = differs();
    D = C.model; plan = planNow();
    // someone set keys where there were none: practise in them. A choice to hear the recording stays.
    if (!had || !differs()) MYKEYS[C.songId] = differs();
    build(); cur = secOf(Math.min(at, D.seq.length - 1)); paint(); if (mode === 'stage') scr.scrollTop = y;
    if (!dlg.hidden) { var w = q('mw').value, k = q('mk2').value; keysUI(); opts(); if (w) q('mw').value = w; q('mk2').value = k; dirty = true; return; }
    if (mode === 'practice' && JSON.stringify([C.song.audio, sched()]) + A.state(C.song.audio) !== loaded + A.state(old.song.audio)) {
      if (!au.paused) { reloadLater = true; say('The keys or the recording changed. Pause to update the sound.'); }
      else { if (ready) want = au.currentTime; load(); }
    } else if (mode === 'practice' && !ready && !job && A.has(C.song.audio)) load();
  }

  /* ---------- start and leave ---------- */
  function onVis() { wake(); }
  var rw = 0, watch = null, off = WS.on('data', onData), off2 = WS.on('audio', onData);
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
  document.addEventListener('visibilitychange', onVis);
  WS.onLeave(function () {
    dead = true; tok++; off(); off2(); cancelJob(); cancelAnimationFrame(rafId); clearTimeout(wakeMsgT);
    if (watch) watch.disconnect();
    document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); document.removeEventListener('visibilitychange', onVis);
    au.onplay = au.onpause = au.onended = au.onerror = au.onloadedmetadata = null;
    au.pause(); au.removeAttribute('src'); try { au.load(); } catch (e) { /* ignore */ }
    // copies made in other keys are large: let their memory go
    Object.keys(A.urls).forEach(function (k) { if (/:k[0-9a-z]+$/.test(k)) { URL.revokeObjectURL(A.urls[k]); delete A.urls[k]; } });
    if (wl) { try { wl.release(); } catch (e) { /* ignore */ } wl = null; }
  });

  C = read();
  if (!C || !C.model) {
    WS.clear(root); root.className = 'page';
    add(root, h('p', { class: 'err', text: 'This song is not in the library any more.' }), h('button', { type: 'button', class: 'btn', text: 'Back', onclick: WS.back }));
    return root;
  }
  D = C.model; plan = planNow(); sig = signature();
  if (MYKEYS[C.songId] == null) MYKEYS[C.songId] = differs();
  setTimeout(function () {
    if (dead) return;
    build();
    if (v.end) cur = S.length - 1;
    else if (v.sec != null) cur = secOf(v.sec);
    else if (mode === 'stage' && C.item && C.item.only === 'chorus') cur = Math.max(0, S.findIndex(function (s) { return /^chorus/i.test(s.n); }));
    v.end = false;
    want = cur ? secT(cur)[0] : 0;
    if (v.edit) setEditing(true);
    paint(); load();
    rw = scr.clientWidth; var rh = scr.clientHeight;
    watch = new ResizeObserver(function () {
      var w = scr.clientWidth, hh = scr.clientHeight, e = qa('.gd-sec')[cur];
      if (w !== rw) { rw = w; rh = hh; keep(); }
      else if (mode === 'stage' && hh !== rh) { rh = hh; fit(); if (e && e.offsetHeight <= hh) toSec(cur, 'auto'); }
    });
    watch.observe(scr);
    if (mode === 'practice') raf();
    wake();
    if (document.fonts) Promise.all(['700 20px "GD Fira"', 'italic 600 14px "GD Fira"', '800 20px "GD Fira"', '700 20px "GD Numeral"'].map(function (f) { return document.fonts.load(f); })).then(keep).catch(function () { /* the fallback font stays */ });
    scr.focus({ preventScroll: true });
  }, 0);
  root.__gd = { state: function () { return { S: S, D: D, cur: cur, occ: occ, G: G, view: view, mode: mode, ready: ready, plan: plan }; }, seek: seek, sched: sched, step: step };
  return root;
};
})();
