/* Worship chart pieces shared by Home, Learn and Stage: song context, key heading, bars, rhythm notation. */
(function () {
'use strict';
var WS = window.WS, W = window.WCore;
var h = WS.h, add = WS.add;

var ARROW = '<svg class="up" viewBox="0 0 16 16" role="img" aria-label="up to"><path d="M3 13 L13 3 M5.5 3 H13 V10.5" fill="none" stroke="currentColor" stroke-width="2.6"></path></svg>';
WS.ARROW = ARROW;
WS.keyHead = function (key, to, cls) {
  return h('div', { class: 'keyhead ' + (cls || '') }, h('span', { text: W.prettyChord(key || '?') }), to ? h('span', { html: ARROW }) : null, to ? h('span', { text: W.prettyChord(to) }) : null);
};

// Everything a screen needs about one song, read fresh from the store every time.
WS.songCtx = function (songId, setId, idx) {
  var set = setId ? WS.setById(setId) : null, items = set ? WS.itemsOf(set) : [], i = -1;
  if (set) {
    if (items[idx] && items[idx].t === 'song' && (!songId || items[idx].song === songId)) i = idx;
    else for (var k = 0; k < items.length; k++) if (items[k].t === 'song' && items[k].song === songId) { i = k; break; }
  }
  var item = i >= 0 ? items[i] : null;
  var song = WS.songById(songId || (item && item.song));
  var sh = song ? WS.getSheet(song.id) : null;
  var key = (item && item.key) || (song && song.key) || (sh && sh.key) || 'C';
  var marks = song ? WS.marksOf(song) : {};
  return {
    set: set, items: items, idx: i, item: item, song: song, sheet: sh, key: key, marks: marks,
    src: song ? W.sourceOf(marks, song.notes) : '', chords: W.hasChords(sh),
    bpm: (song && Number(song.bpm)) || (sh && sh.tempo) || 0
  };
};
// the chart counts as confirmed for this service, or was confirmed earlier. One made from a recording needs AJ's own yes.
WS.chartDone = function (c) { return c.chords && !!(c.src === 'rec' ? c.marks._ok : (c.item && c.item.st && c.item.st.chart) || c.marks._ok || c.src === 'checked'); };
WS.srcText = function (c) { return !c.chords ? 'Needs chords' : c.src === 'rec' && c.marks._ok ? W.SRC_LABEL.checked : (W.SRC_LABEL[c.src] || 'Your chart'); };

WS.markChecked = function (songId, setId, idx) {
  var c = WS.songCtx(songId, setId, idx);
  if (c.item) WS.updateItem(setId, c.idx, songId, function (it) { it.st = Object.assign({}, it.st, { chart: true }); });
  WS.setMarks(songId, { _ok: true, _src: c.src === 'book' ? 'book' : 'checked' });
};
WS.markUnchecked = function (songId, setId, idx) {
  var c = WS.songCtx(songId, setId, idx);
  if (c.item && c.item.st) WS.updateItem(setId, c.idx, songId, function (it) { var st = Object.assign({}, it.st); delete st.chart; it.st = st; });
  WS.setMarks(songId, { _ok: undefined, _src: c.src === 'book' || c.src === 'web' ? c.src : 'rec' });
};

// Change the item of a set. Unknown keys on the item stay as they are.
WS.updateItem = function (setId, idx, songId, fn) {
  var set = WS.setById(setId); if (!set) return;
  var items = WS.itemsOf(set), it = items[idx];
  if (!it || (songId && it.song !== songId)) it = items.filter(function (x) { return x.t === 'song' && x.song === songId; })[0];
  if (!it) return;
  var before = JSON.stringify(items);
  fn(it);
  if (JSON.stringify(items) !== before) WS.commitSet(set, items);
};

/* ---------- chord names or numbers, one saved choice for Learn, Stage and Live ---------- */
WS.chordView = function () {
  var v = WS.lsGet('ws-chord-view', null);
  if (v === 'num' || v === 'name') return v;
  return WS.lsGet('ws-live-nash', false) ? 'num' : 'name'; // the older Live only setting
};
WS.setChordView = function (v) { WS.lsSet('ws-chord-view', v === 'num' ? 'num' : 'name'); };
WS.numBtn = function (cls, redraw) {
  var on = WS.chordView() === 'num';
  return h('button', { type: 'button', class: cls + (on ? ' on' : ''), text: 'I IV V', 'aria-label': 'Roman numerals', 'aria-pressed': on ? 'true' : 'false',
    onclick: function () { WS.setChordView(on ? 'name' : 'num'); redraw(); } });
};

/* ---------- number pads ---------- */
// one chord pad: tap picks it, hold 500 ms opens the other forms
WS.padButton = function (p, on, tapFn, holdFn) {
  var t = null, held = false;
  var el = h('button', { type: 'button', class: 'pad' + (on ? ' on' : '') }, h('span', { class: 'n', text: p.label }), h('span', { class: 'c', text: p.name }));
  el.addEventListener('pointerdown', function () { held = false; clearTimeout(t); t = setTimeout(function () { held = true; holdFn(p); }, 500); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { el.addEventListener(n, function () { clearTimeout(t); }); });
  el.addEventListener('click', function () { if (!held) tapFn(p); });
  el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  return el;
};
// 7, 9, sus, another bass. o: {flats, label(sym), pick(sym or null)}
WS.variantSheet = function (sym, o) {
  var s, label = o.label || W.prettyChord;
  function pick(x) { s.close(); o.pick(x); }
  function chip(text, x) { return h('button', { type: 'button', class: 'chip', text: text, onclick: function () { pick(x); } }); }
  function wide(text, fn) { return h('button', { type: 'button', class: 'btn grow', text: text, onclick: fn }); }
  var c = W.chordRoot(sym);
  var bass = c ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (pc) {
    var name = W.bassName(c.rootName, c.qual, pc, o.flats), x = c.rootName + c.qual + '/' + name;
    return chip('/' + (o.label ? label(x).split('/').pop() : W.prettyChord(name)), x);
  }) : [];
  s = WS.sheet([h('h3', { text: label(sym) }),
    h('div', { class: 'chipgrid' }, W.variantsOf(sym).map(function (x) { return chip(label(x), x); })),
    h('div', { class: 'small', text: 'Another bass note' }), h('div', { class: 'chipgrid' }, bass),
    h('div', { class: 'row' }, wide('N.C.', function () { pick('N.C.'); }), wide('No chord here', function () { pick(null); }), wide('Cancel', function () { s.close(); }))]);
};

/* ---------- chords in a bar ---------- */
WS.chordEl = function (sym, key) {
  var el = h('span', { class: 'ch' });
  if (WS.chordView() === 'num' && key && W.chordRoot(sym) && W.parseKey(key)) {
    var p = W.nashParts(sym, key);
    el.setAttribute('role', 'img'); el.setAttribute('aria-label', W.prettyChord(sym));
    el.appendChild(document.createTextNode(p.root + p.minor));
    if (p.sup) el.appendChild(h('sup', { class: 'q', text: p.sup }));
    if (p.bass) el.appendChild(h('small', { text: '/' + p.bass }));
    return el;
  }
  var t = W.prettyChord(sym), m = /^([^\/]+)(\/.+)?$/.exec(t);
  el.appendChild(document.createTextNode(m ? m[1] : t));
  if (m && m[2]) el.appendChild(h('small', { text: m[2] }));
  return el;
};
/* rb = resolved bar. o: {onChord(at), sel: at|null, hits: bool} */
WS.barEl = function (rb, o) {
  o = o || {};
  var bar = rb.bar, el = h('div', { class: 'bar' }), line = h('div', { class: 'chs' }), ch = (bar.ch || []).slice().sort(function (a, b) { return a.at - b.at; });
  if (bar.rep === '%' && !ch.length) add(line, h('span', { class: 'rep', text: '%' }));
  else if (!ch.length) {
    if (o.onChord) add(line, h('button', { type: 'button', class: 'slot empty' + (o.sel === 0 ? ' sel' : ''), 'aria-label': 'Empty bar', text: '·', onclick: function () { o.onChord(0); } }));
  } else {
    if (ch[0].at > 0) {
      var gap = o.onChord ? h('button', { type: 'button', class: 'slot empty' + (o.sel === 0 ? ' sel' : ''), 'aria-label': 'Beat 1', onclick: function () { o.onChord(0); } }) : h('span', { class: 'slot' });
      gap.style.flexGrow = ch[0].at; add(line, gap);
    }
    ch.forEach(function (c, i) {
      var next = i + 1 < ch.length ? ch[i + 1].at : rb.units;
      var e8 = Math.max(1, rb.sub / 8), push = rb.bu > e8 && c.at % rb.bu === rb.bu - e8;
      var s = o.onChord ? h('button', { type: 'button', class: 'slot' + (o.sel === c.at ? ' sel' : ''), onclick: function () { o.onChord(c.at); } }) : h('span', { class: 'slot' });
      s.style.flexGrow = Math.max(1, next - c.at);
      if (push) add(s, h('i', { class: 'push', text: '‹' }));
      add(s, WS.chordEl(c.c, rb.key));
      add(line, s);
    });
  }
  add(el, line);
  // a bar with its own length says so in the top corner
  if (rb.odd) { el.classList.add('has-odd'); add(el, h('span', { class: 'odd', text: rb.time, 'aria-label': 'This bar is ' + rb.time })); }
  if (bar.text) add(el, h('div', { class: 'cue-t', text: bar.text }));
  if (W.hasHits(bar)) add(el, h('div', { class: 'hits', html: WS.rhythmSvg(bar.ev, rb.units, rb.bu) }));
  return el;
};

// Rows of one block: the label cell then up to perRow bars each. o: {barOpts(i, rb), perRow}
WS.blockEl = function (shown, rs, block, o) {
  var el = h('div', { class: 'blk k-' + block.kind, 'data-key': block.key });
  for (var from = block.from, row = 0; from <= block.to; from += o.perRow, row++) {
    var bars = h('div', { class: 'bars', style: { gridTemplateColumns: 'repeat(' + o.perRow + ', minmax(0, 1fr))' } });
    for (var i = from; i < from + o.perRow && i <= block.to; i++) {
      var be = WS.barEl(rs[i], o.barOpts ? o.barOpts(i - block.from, rs[i]) : {});
      be.setAttribute('data-bar', i - block.from);
      add(bars, be);
    }
    add(el, h('div', { class: 'brow' }, h('div', { class: 'blabel', text: row ? '' : block.name }), bars));
  }
  return el;
};
// Shrink the chord text of bars that would overflow.
WS.fitChords = function (root) {
  WS.$$('.chs', root).forEach(function (line) {
    line.style.fontSize = '';
    line.classList.remove('wrap');
    var avail = line.clientWidth, need = line.scrollWidth;
    if (!avail || need <= avail + 1) return;
    var base = parseFloat(getComputedStyle(line).fontSize);
    for (var f = Math.max(12, Math.floor(base * avail / need)); f >= 12; f--) {
      line.style.fontSize = f + 'px';
      if (line.scrollWidth <= line.clientWidth + 1) return;
    }
    // too many long chords for one line: let them go onto a second one
    line.classList.add('wrap');
  });
};

/* ---------- rhythm notation for one bar: slashes, stems, flags and beams, ties, rests ---------- */
WS.rhythmSvg = function (ev, units, bu) {
  var step = 27, wd = units * step + 6, out = [], words = [];
  var list = (ev || []).slice().sort(function (a, b) { return a.at - b.at; });
  function p(d, w, acc, fill) { out.push('<path d="' + d + '" stroke="currentColor" stroke-width="' + w + '" fill="' + (fill ? 'currentColor' : 'none') + '" class="' + (acc ? 'acc' : '') + '"></path>'); }
  list.forEach(function (e, i) {
    var x = 2 + e.at * step, hit = e.k === 'h' || e.k === 'n', acc = hit;
    var eighths = e.d * 2 / bu; // length in eighths of a simple beat
    var short = e.d < bu;
    if (e.k === 'r') {
      words.push('rest');
      if (short) p('M' + (x + 4) + ' 11 h8 l-5 15 M' + (x + 4) + ' 11 q4 5 8 0', 2);
      else if (e.d < 2 * bu) p('M' + (x + 6) + ' 7 l6 7 l-5 5 l6 7 q-8 -2 -4 5', 2.6);
      else p('M' + (x + 4) + ' 14 h14 v4 h-14 z', 1.5, false, true);
      return;
    }
    words.push(e.k === 's' ? 'comp' : (e.a ? 'accented hit' : 'hit'));
    if (!short && e.d >= 2 * bu) p('M' + x + ' 25 L' + (x + 9) + ' 15 l4 0 l-9 10 z', 2, acc);
    else p('M' + x + ' 25 L' + (x + 9) + ' 15', 5, acc);
    if (!hit) return;
    var sx = x + 10;
    p('M' + sx + ' 15 V3', 2.2, acc);
    if (short) {
      var nx = list[i + 1];
      var beamNext = nx && nx.d < bu && nx.k !== 'r' && nx.k !== 's' && Math.floor(nx.at / bu) === Math.floor(e.at / bu);
      var pv = list[i - 1];
      var beamPrev = pv && pv.d < bu && pv.k !== 'r' && pv.k !== 's' && Math.floor(pv.at / bu) === Math.floor(e.at / bu);
      if (beamNext) p('M' + (sx - 1) + ' 3.5 H' + (2 + nx.at * step + 11), 4, acc);
      else if (!beamPrev) p('M' + sx + ' 3 q9 4 7 11', 2.2, acc);
    }
    if (e.d === 3 || eighths === 3) p('M' + (x + 16) + ' 20 h.1', 4, acc);
    if (e.a === '>') p('M' + (x + 6) + ' 27 l10 2.5 l-10 2.5', 1.8, acc);
    else if (e.a === '^') p('M' + (x + 5) + ' 33 l4 -6 l4 6', 1.8, acc);
    else if (e.a === '.') p('M' + (x + 8) + ' 31 h.1', 4, acc);
    if (e.tie) p('M' + (x + 7) + ' 29 q' + (e.d * step / 2) + ' 7 ' + (e.d * step) + ' 0', 1.6, acc);
  });
  return '<svg viewBox="0 0 ' + wd + ' 34" role="img" aria-label="Rhythm: ' + words.join(', ') + '" preserveAspectRatio="xMinYMid meet">' + out.join('') + '</svg>';
};
})();
