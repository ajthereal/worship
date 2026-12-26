/* Worship home: the next service and what to do next. Also the Songs library. */
(function () {
'use strict';
var WS = window.WS, W = window.WCore;
var h = WS.h, add = WS.add, ib = WS.ib, toast = WS.toast, sheet = WS.sheet, S = WS.S, views = WS.views;
var go = WS.go, render = WS.render;

var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function parts(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
WS.weekday = function (set) { var d = set && parts(set.date); return d ? DAYS[d.getDay()] : 'Service'; };
WS.longDate = function (iso) { var d = parts(iso); return d ? d.getDate() + ' ' + MONTHS[d.getMonth()] : ''; };

// The nearest set dated today or later, else the latest past one.
WS.homeSet = function () {
  var sets = WS.live(S.sets), today = W.todayISO();
  var up = sets.filter(function (s) { return s.date && s.date >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.updated < b.updated ? 1 : -1); });
  if (up.length) return { set: up[0], past: false };
  var past = sets.filter(function (s) { return s.date; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  if (past.length) return { set: past[0], past: true };
  return sets.length ? { set: sets[sets.length - 1], past: false } : { set: null, past: false };
};

function learn(songId, setId, idx, extra) { go(Object.assign({ k: 'learn', id: songId, setId: setId, idx: idx }, extra || {})); }
WS.openLearn = learn;
WS.openStage = function (setId, idx) { go({ k: 'stage', setId: setId, idx: idx }); };

WS.mainNav = function (active, set) {
  function b(id, label, fn) { return h('button', { type: 'button', class: active === id ? 'on' : '', 'aria-current': active === id ? 'page' : null, text: label, onclick: fn }); }
  var cur = set || WS.homeSet().set;
  return h('nav', { class: 'mainnav', 'aria-label': 'Main' },
    b('sets', cur ? WS.weekday(cur) : 'Service', function () { WS.setTab('sets'); }),
    b('songs', 'Songs', function () { WS.setTab('songs'); }),
    b('stage', 'Stage', function () {
      if (!cur) { toast('Paste a song list first. Stage shows the songs of a set.'); return; }
      WS.openStage(cur.id);
    }));
};

function paste() { go({ k: 'paste', fresh: true }); }

function moreSheet(set, past) {
  var items = set ? WS.itemsOf(set) : [], first = 0;
  for (var i = 0; i < items.length; i++) if (items[i].t === 'song') { first = i; break; }
  var hasSong = items.some(function (x) { return x.t === 'song'; });
  var s, list = [];
  function item(label, fn) { list.push(h('button', { type: 'button', text: label, onclick: function () { s.close(); fn(); } })); }
  item('Paste a new list', paste);
  item('Add songs from a file', WS.pickBundle);
  if (set) item('Edit this set (songs, order, keys, notes)', function () { go({ k: 'set', id: set.id }); });
  if (hasSong) item('Listen to the whole set', function () { go({ k: 'song', mode: 'listen', setId: set.id, idx: first }); });
  if (hasSong) item('Share with the team', function () { WS.openShare(set); });
  item('All sets', function () { go({ k: 'allsets' }); });
  item('Keys', function () { go({ k: 'keys' }); });
  item('Sheet connection', function () { WS.openConnect(); });
  item('Settings', function () { WS.settingsSheet(); });
  s = sheet([h('h3', { text: 'More' }), h('div', { class: 'menu-list' }, list)]);
}

function segs(c) {
  var st = (c.item && c.item.st) || {};
  var chart = WS.chartDone(c) ? 'done' : (c.chords ? 'draft' : '');
  var states = [chart, st.loop ? 'done' : '', st.run ? 'done' : ''];
  var names = ['Chart', 'Loop', 'Run'];
  return h('div', { class: 'segs', role: 'img', 'aria-label': states.map(function (s, i) { return names[i] + ' ' + (s === 'done' ? 'done' : s === 'draft' ? 'to check' : 'not yet'); }).join(', ') },
    states.map(function (s) { return h('i', { class: s }); }));
}
function ctxRow(set, i) { return WS.songCtx(WS.itemsOf(set)[i].song, set.id, i); }
function statusOf(c, i, it) {
  var st = (c.item && c.item.st) || {};
  return { i: i, c: c, title: WS.itemTitle(it), chords: c.chords, chart: WS.chartDone(c), loop: !!st.loop, run: !!st.run };
}

function nextCard(set, rows) {
  var n = W.nextAction(rows), r = n.index >= 0 ? rows[n.index] : null, title, sub, label = 'Start', fn;
  var bare = rows.filter(function (x) { return !x.chords; }).length;
  if (n.step === 'ready') { title = 'Everything is ready'; sub = 'All ' + rows.length + ' songs are checked, looped and run.'; label = 'Open stage'; fn = function () { WS.openStage(set.id); }; }
  else {
    if (n.step === 'tap') { title = 'Tap in ' + r.title; sub = bare === 1 ? 'The only song without a chart.' : bare + ' songs still need chords.'; }
    else if (n.step === 'check') { title = 'Check ' + r.title; sub = 'Play it once and listen. Change any chord that is wrong.'; }
    else if (n.step === 'loop') { title = 'Loop ' + r.title; sub = 'Repeat each part until it is in your hands.'; }
    else { title = 'Run ' + r.title; sub = 'Play it once from the top.'; }
    fn = function () {
      var it = WS.itemsOf(set)[r.i];
      if (!r.c.song) { go({ k: 'set', id: set.id }); toast('This song is not in the library. Remove it and add it again.', 5000); return; }
      learn(it.song, set.id, r.i, { step: n.step === 'loop' ? 2 : n.step === 'run' ? 3 : 1, tap: n.step === 'tap' });
    };
  }
  return h('section', { class: 'next' }, h('div', null, h('div', { class: 'k', text: 'Do this next' }), h('div', { class: 't', text: title }), h('div', { class: 's', text: sub })),
    h('button', { type: 'button', class: 'go', text: label, onclick: fn }));
}

function askCard(rows) {
  var lines = [];
  rows.forEach(function (r) {
    var c = r.c, it = c.item;
    if (!it || !it.to) return;
    var liftUnknown = c.sheet ? (W.guideOf(c.sheet) ? !(it.mods && it.mods.length) : W.arrange(c.sheet, c.marks, it).liftUnknown) : true;
    if (liftUnknown) lines.push((it.singer ? it.singer + ', ' : '') + r.title + ' naik ke ' + it.to + '-nya di mana?');
  });
  if (!lines.length) return null;
  return h('section', { class: 'ask' },
    h('div', { class: 'hd' }, h('h2', { text: 'Ask before rehearsal' }), h('button', { type: 'button', class: 'link', text: 'Copy', onclick: function () {
      var txt = lines.join('\n');
      if (!navigator.clipboard || !navigator.clipboard.writeText) { toast('Copy is blocked here. Press and hold the text to copy it.'); return; }
      navigator.clipboard.writeText(txt).then(function () { toast('Copied.'); }).catch(function () { toast('Copy is blocked here. Press and hold the text to copy it.'); });
    } })),
    lines.map(function (l) { return h('p', { lang: 'id', text: l }); }));
}

views.sets = function (v) {
  var pick = WS.homeSet(), set = pick.set;
  var page = h('div', { class: 'home' });
  var items = set ? WS.itemsOf(set) : [];
  var rows = [];
  items.forEach(function (it, i) { if (it.t === 'song') rows.push(statusOf(ctxRow(set, i), i, it)); });
  var ready = rows.filter(function (r) { return r.chart && r.loop && r.run; }).length;

  if (set) page.classList.add('dash'); // two columns on wide screens
  add(page, h('div', { class: 'hbar' }, WS.pillEl(), h('button', { type: 'button', class: 'link', text: 'More', onclick: function () { moreSheet(set, pick.past); } })));
  add(page, h('header', { class: 'htitle' },
    h('div', null, h('h1', { text: !set ? 'Worship' : pick.past ? 'Last service' : WS.weekday(set) }),
      h('div', { class: 'd', text: set ? [set.name || 'Untitled set', WS.longDate(set.date)].filter(Boolean).join(', ') : 'No service yet' })),
    rows.length ? h('div', { class: 'count', text: ready + ' of ' + rows.length + ' ready' }) : null));

  if (!set || pick.past) {
    add(page, h('section', { class: 'next' }, h('div', null, h('div', { class: 't', text: 'Paste the song list' }), h('div', { class: 's', text: set ? 'Copy the new message in WhatsApp, then paste it here.' : 'Copy the song list message in WhatsApp, then paste it here. It becomes your next set.' })),
      h('button', { type: 'button', class: 'go', text: 'Paste list', onclick: paste })));
  } else if (rows.length) add(page, nextCard(set, rows));

  if (set) {
    var list = h('div', { class: 'songlist' });
    if (!items.length) add(list, h('p', { class: 'note', text: 'Nothing in this set yet. Tap More, then Edit this set.' }));
    items.forEach(function (it, i) {
      if (it.t === 'cue') { add(list, h('div', { class: 'cuerow', text: it.text })); return; }
      var r = rows.filter(function (x) { return x.i === i; })[0], c = r.c;
      var done = r.chart && r.loop && r.run;
      add(list, h('button', { type: 'button', class: 'srow', onclick: function () {
        if (!c.song) { go({ k: 'set', id: set.id }); toast('This song is not in the library. Remove it and add it again.', 5000); return; }
        learn(c.song.id, set.id, i, { step: !r.chart ? 1 : !r.loop ? 2 : 3, tap: !r.chords });
      } },
        h('div', { class: 'm' }, h('div', { class: 't', text: r.title }), h('div', { class: 'r' }, segs(c), h('span', { text: done ? 'Ready' : WS.srcText(c) }))),
        WS.keyHead(c.key, c.item && c.item.to)));
    });
    add(page, list, askCard(rows));
  } else {
    add(page, h('button', { type: 'button', class: 'link', text: 'Try the demo set', onclick: function () { WS.openStage('demo-set'); } }));
    if (!S.conn) add(page, h('p', { class: 'note', text: 'Not connected. Everything is kept on this device only. Tap the pill above to connect your Sheet.' }));
  }
  var off = WS.on('data', function () { render(true); });
  WS.onLeave(off);
  return h('div', { class: 'shell' }, h('div', { class: 'scroll' }, page), WS.mainNav('sets', set));
};

/* ---------- songs library ---------- */
var SONGQ = '', FILTER = 'All';
var FILTERS = ['All', 'Official book', 'Checked', 'Web draft', 'No chart'];
views.songs = function () {
  var page = h('div', { class: 'home lib' });
  add(page, h('div', { class: 'hbar' }, WS.pillEl(), h('div', { class: 'row' }, h('button', { type: 'button', class: 'link', text: 'From a file', onclick: function () { WS.pickBundle(); } }),
    h('button', { type: 'button', class: 'link', text: 'New song', onclick: function () { WS.newSong(); } }))),
    h('header', { class: 'htitle' }, h('div', null, h('h1', { text: 'Songs' }))));
  var q = h('input', { type: 'search', placeholder: 'Search songs', value: SONGQ, 'aria-label': 'Search songs' });
  var chips = h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter' });
  var list = h('div', { class: 'songlist' });
  function rows() {
    var t = W.normTitle(SONGQ);
    return [WS.songById(WS.demoId())].concat(WS.live(S.songs).slice().sort(function (a, b) { return a.title.localeCompare(b.title); }))
      .filter(function (s) { return !t || W.normTitle(s.title + ' ' + s.artist).indexOf(t) >= 0; })
      .map(function (s) { var c = WS.songCtx(s.id); c.checked = c.chords && (c.src === 'checked' || !!c.marks._ok); return c; });
  }
  function match(c) {
    if (FILTER === 'All') return true;
    if (FILTER === 'No chart') return !c.chords;
    if (FILTER === 'Checked') return c.checked;
    return c.chords && c.src === (FILTER === 'Official book' ? 'book' : 'web');
  }
  function draw() {
    WS.clear(chips); WS.clear(list);
    FILTERS.forEach(function (f) { add(chips, h('button', { type: 'button', class: f === FILTER ? 'on' : '', 'aria-pressed': f === FILTER ? 'true' : 'false', text: f, onclick: function () { FILTER = f; draw(); } })); });
    var shown = rows().filter(match);
    if (!shown.length) add(list, h('p', { class: 'note', text: SONGQ || FILTER !== 'All' ? 'No song matches.' : 'No songs yet. Tap New song.' }));
    shown.forEach(function (c) {
      var label = WS.srcText(c);
      if (c.checked && c.src !== 'checked') label += ', checked';
      if (!c.chords && c.song && WS.sheetPending(c.song.id)) label = 'Chart not loaded yet';
      add(list, h('button', { type: 'button', class: 'srow', onclick: function () { learn(c.song.id, null, null, { tap: !c.chords }); } },
        h('div', { class: 'm' }, h('div', { class: 't', text: c.song.title }), h('div', { class: 'r' }, h('span', { text: c.song.id === WS.demoId() ? 'Demo song' : label }))),
        h('div', { class: 'keyhead' }, h('span', { text: c.song.key ? W.prettyChord(c.song.key) : '–' }))));
    });
  }
  q.addEventListener('input', function () { SONGQ = q.value; draw(); });
  add(page, q, chips, list);
  draw();
  var off = WS.on('data', draw);
  WS.onLeave(off);
  return h('div', { class: 'shell' }, h('div', { class: 'scroll' }, page), WS.mainNav('songs'));
};
})();
