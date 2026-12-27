/* Worship Stage: one screen per song, dark, follows the song map. Buttons, arrow keys and a pedal step through it. */
(function () {
'use strict';
var WS = window.WS, W = window.WCore;
var h = WS.h, add = WS.add, ib = WS.ib, toast = WS.toast, views = WS.views;

var FULL_NAME = function (b) { return b.name; };
function btn(cls, text, fn, attrs) { return h('button', Object.assign({ type: 'button', class: cls, text: text, onclick: fn }, attrs || {})); }

// the item Stage should show: the one asked for, else the first song
function itemIndex(v, items) {
  if (!(v.idx >= 0) || v.idx >= items.length) { v.idx = 0; for (var i = 0; i < items.length; i++) if (items[i].t === 'song') { v.idx = i; break; } }
  return v.idx;
}

views.stage = function (v) {
  var set = WS.setById(v.setId);
  // a song with a play-along chart has its own Stage (js/guide.js)
  if (set && set.deleted !== '1') {
    var first = WS.itemsOf(set)[itemIndex(v, WS.itemsOf(set))];
    if (first && first.t === 'song' && WS.guideCheck(first.song)) return WS.guideView(v, 'stage');
  }
  var root = h('div', { class: 'stg' });
  if (!set || set.deleted === '1') {
    add(root, h('div', { class: 'stg-msg' }, h('p', { text: 'This set is gone.' }), btn('sb', 'Back', WS.back)));
    return root;
  }
  var head = h('header', { class: 'stg-head' }), mapEl = h('div', { class: 'stg-map', role: 'group', 'aria-label': 'Song map' });
  var view = h('div', { class: 'stg-view' }), foot = h('footer', { class: 'stg-foot' });
  add(root, head, mapEl, view, foot);
  var st = { cur: v.end ? 9999 : 0, edit: false, hist: [], full: {}, wl: null, demo: {}, dead: false };
  var items = [], it = null, C = null, arr = null;
  v.end = false; // only for arriving from the item after this one

  function load() {
    set = WS.setById(v.setId);
    items = set ? WS.itemsOf(set) : [];
    it = items[itemIndex(v, items)] || null;
    if (it && it.t === 'song' && WS.guideCheck(it.song)) { WS.replaceTop({ k: 'stage', setId: v.setId, idx: v.idx, end: st.cur === 9999 }); return false; }
    C = it && it.t === 'song' ? WS.songCtx(it.song, v.setId, v.idx) : null;
    if (C && C.item && set.id === 'demo-set' && st.demo[v.idx]) C.item.map = st.demo[v.idx];
    arr = C && C.song && C.chords ? W.arrange(C.sheet, C.marks, Object.assign({}, C.item, { showFull: !!st.full[v.idx] })) : null;
    if (arr) st.cur = Math.max(0, Math.min(st.cur, arr.entries.length - 1));
    return true;
  }
  function goItem(i, atEnd) {
    if (i < 0) { toast('This is the first item.'); return; }
    if (i >= items.length) { toast('End of the set.'); return; }
    v.idx = i; st.cur = atEnd ? 9999 : 0; st.edit = false; st.hist = [];
    draw();
  }
  // one step: scroll on inside a part that is taller than the screen, then the next part of the map, then the next song
  function step(d) {
    if (!arr) { goItem(v.idx + d, d < 0); return; }
    var blk = view.querySelector('.sblk.on');
    if (blk) {
      var vr = view.getBoundingClientRect(), br = blk.getBoundingClientRect(), page = view.clientHeight - 80;
      if (br.height > view.clientHeight + 2) {
        if (d > 0 && br.bottom > vr.bottom + 2) { view.scrollTop += page; return; }
        if (d < 0 && br.top < vr.top - 2) { view.scrollTop -= page; return; }
      }
    }
    var n = st.cur + d;
    if (n < 0 || n >= arr.entries.length) { goItem(v.idx + d, d < 0); return; }
    st.cur = n; paint();
  }
  function jump(i) { st.cur = i; paint(); }

  /* ----- map changes, saved on this service only ----- */
  function mapNow() { return arr.entries.map(function (e) { return e.up ? { n: e.n, up: true } : { n: e.n }; }); }
  function writeMap(map) {
    if (set.id === 'demo-set') { st.demo[v.idx] = map; return; }
    WS.updateItem(v.setId, v.idx, it.song, function (x) { if (map) x.map = map; else delete x.map; });
  }
  function change(op) {
    var r = W.mapOp(mapNow(), st.cur, op);
    st.hist.push({ map: C.item && C.item.map ? C.item.map : null, cur: st.cur });
    st.cur = r.cur; writeMap(r.map); draw();
  }
  function undo() {
    var u = st.hist.pop();
    if (!u) return;
    st.cur = u.cur; writeMap(u.map); if (set.id === 'demo-set' && !u.map) delete st.demo[v.idx]; draw();
  }

  /* ----- drawing ----- */
  function songNo() { var n = 0, total = 0; items.forEach(function (x, i) { if (x.t === 'song') { total++; if (i <= v.idx) n++; } }); return n + ' of ' + total; }
  function keyNow() {
    var e = arr && arr.entries[st.cur];
    return e && e.lifted ? it.to : C.key;
  }
  function drawHead() {
    WS.clear(head);
    var title = it ? (it.t === 'cue' ? it.text : WS.itemTitle(it)) : 'Empty set';
    var sub = [];
    if (C && C.song) {
      sub.push(songNo()); if (it.singer) sub.push(it.singer); if (C.bpm) sub.push(C.bpm + ' BPM');
      if (it.note && !/^chorus only$/i.test(it.note)) sub.push(it.note);
      if (C.song.patch) sub.push(C.song.patch);
    }
    add(head, ib('back', 'Leave stage', WS.back), C && C.song ? h('div', { class: 'stg-key', text: W.prettyChord(keyNow()) }) : null,
      h('div', { class: 'ttl' }, h('h1', { text: title }), h('div', { class: 's', text: sub.join(', ') })),
      it && it.t === 'song' && it.only === 'chorus' && arr ? btn('sb', st.full[v.idx] ? 'Chorus only' : 'Show full', function () { st.full[v.idx] = !st.full[v.idx]; st.cur = 0; draw(); }) : null,
      C && C.song && C.chords ? btn('sb fs', 'Full sheet', function () { WS.go({ k: 'song', id: C.song.id, mode: 'live', setId: set.id === 'demo-set' ? null : set.id, idx: v.idx }); }) : null,
      arr ? WS.numBtn('sb num', redrawInPlace) : null,
      arr ? btn('sb', st.edit ? 'Done' : 'Change the map', function () { st.edit = !st.edit; draw(); }) : null);
  }
  function drawMap() {
    WS.clear(mapEl);
    mapEl.style.display = arr ? '' : 'none';
    if (!arr) return;
    arr.entries.forEach(function (e, i) {
      add(mapEl, h('button', { type: 'button', class: 'mchip k-' + e.block.kind, 'aria-label': e.block.name + (e.up ? ', goes up to ' + it.to : ''), onclick: function () { jump(i); } },
        h('span', { class: 'band', 'aria-hidden': 'true' }), h('span', { class: 'lbl' }, W.shortName(e.block.name), e.up ? h('span', { html: WS.ARROW }) : null)));
    });
  }
  function drawBlocks() {
    WS.clear(view);
    if (!it) { add(view, h('div', { class: 'stg-msg' }, h('p', { text: 'Nothing in this set yet.' }))); return; }
    if (it.t === 'cue') { add(view, h('div', { class: 'stg-msg cue' }, h('h2', { text: it.text }), it.trans ? h('p', { text: it.trans }) : null)); return; }
    if (!arr) {
      var pending = C.song && WS.sheetPending(C.song.id);
      add(view, h('div', { class: 'stg-msg' }, h('p', { text: !C.song ? 'This song is not in the library.' : pending ? 'The chart has not loaded from your Sheet yet.' : 'No chords for this song yet.' }),
        !C.song ? null : pending ? btn('sb light', 'Load now', function () { WS.syncAll().then(function () { if (!st.dead) draw(); }); })
          : btn('sb light', 'Tap in', function () { WS.openLearn(C.song.id, set.id === 'demo-set' ? null : set.id, v.idx, { tap: true }); })));
      return;
    }
    var narrow = window.innerWidth < 600, per = narrow ? 2 : 4;
    var low = W.sheetToKey(C.sheet, C.key), list = h('div', { class: 'sblocks' });
    var lifted = arr.entries[st.cur] && arr.entries[st.cur].lifted;
    var shown = lifted ? W.sheetToKey(C.sheet, it.to) : low, rs = W.resolveBars(shown);
    var used = {}; arr.entries.forEach(function (e) { used[e.n] = 1; });
    var only = it.only === 'chorus' && !st.full[v.idx];
    arr.blocks.forEach(function (b) {
      if (only && !used[b.key]) return;
      var el = WS.blockEl(shown, rs, b, { perRow: per });
      el.classList.add('sblk'); add(list, el);
    });
    add(view, list);
  }
  // make the type as large as the screen allows: rows share the height, between 40 and 96 px
  function fit() {
    var list = view.querySelector('.sblocks'); if (!list) return;
    var rows = WS.$$('.brow', list), n = rows.length; if (!n) return;
    var hitRows = WS.$$('.hits', list).length, blocksN = WS.$$('.sblk', list).length;
    var avail = view.clientHeight - (blocksN - 1) * 10 - Math.min(hitRows, n) * 30;
    var rowH = Math.max(40, Math.min(96, Math.floor(avail / n)));
    if (window.innerWidth < 600) rowH = Math.max(rowH, 56);
    var font = Math.max(22, Math.min(46, Math.round(rowH * 0.54)));
    list.style.setProperty('--row', rowH + 'px');
    list.style.setProperty('--chord', font + 'px');
    WS.fitChords(list);
  }
  function paint() {
    var e = arr.entries[st.cur];
    // a lift changes key and chords, so the blocks are drawn again
    if (st.lifted !== !!e.lifted) { st.lifted = !!e.lifted; drawBlocks(); fit(); }
    drawHead(); drawFoot();
    WS.$$('.mchip', mapEl).forEach(function (c, i) {
      c.classList.toggle('on', i === st.cur); c.classList.toggle('past', i < st.cur);
      c.setAttribute('aria-pressed', i === st.cur ? 'true' : 'false');
    });
    var on = mapEl.children[st.cur];
    if (on) mapEl.scrollLeft = Math.max(0, on.offsetLeft - mapEl.offsetLeft - mapEl.clientWidth / 3);
    var blks = WS.$$('.sblk', view), active = null;
    blks.forEach(function (b) { var is = b.getAttribute('data-key') === e.n; b.classList.toggle('on', is); if (is) active = b; });
    if (active) {
      var vr = view.getBoundingClientRect(), br = active.getBoundingClientRect();
      if (view.scrollHeight <= view.clientHeight + 2) view.scrollTop = 0;
      else if (br.top < vr.top || br.bottom > vr.bottom) {
        // keep a little of the part before in sight
        var row = active.querySelector('.brow'), lead = br.height < view.clientHeight - 90 ? (row ? row.offsetHeight : 60) : 0;
        view.scrollTop += br.top - vr.top - lead;
      }
    }
  }
  function nextInfo() {
    for (var i = v.idx + 1; i < items.length; i++) {
      var x = items[i];
      if (x.t === 'cue') return { t: 'Then ' + x.text, s: x.trans || (it && it.trans) || '' };
      var sg = WS.songById(x.song), k = x.key || (sg && sg.key) || '';
      var endKey = it && it.t === 'song' ? (arr && arr.entries.some(function (e) { return e.up; }) ? it.to : C.key) : null;
      var bits = [];
      if (endKey && k && W.parseKey(endKey) && W.parseKey(k) && W.parseKey(endKey).root === W.parseKey(k).root) bits.push('Same key, you can hold the pad.');
      if (it && it.trans) bits.push(it.trans);
      var meta = [sg && sg.time && sg.time !== '4/4' ? sg.time : '', sg && sg.bpm ? sg.bpm + ' BPM' : ''].filter(Boolean).join(', ');
      if (meta) bits.push(meta + '.');
      return { t: 'Then ' + WS.itemTitle(x) + (k ? ', in ' + W.prettyChord(k) : ''), s: bits.join(' ') };
    }
    return { t: 'Last one', s: (it && it.trans) || '' };
  }
  function drawFoot() {
    WS.clear(foot);
    if (st.edit && arr) {
      var e = arr.entries[st.cur];
      add(foot, h('div', { class: 'cur-name', text: FULL_NAME(e.block) }),
        btn('sb', 'Play it again', function () { change('again'); }), btn('sb', 'Skip it', function () { change('skip'); }),
        btn('sb', 'Move left', function () { change('left'); }), btn('sb', 'Move right', function () { change('right'); }),
        it.to ? btn('sb', e.up ? 'Stay in ' + W.prettyChord(C.key) : 'Go up to ' + W.prettyChord(it.to) + ' here', function () { change('lift'); }) : null,
        btn('sb', 'Undo', undo, st.hist.length ? {} : { 'aria-disabled': 'true' }));
      return;
    }
    var after = arr && arr.entries[st.cur + 1];
    var nextName = after ? after.block.name : (v.idx + 1 < items.length ? (items[v.idx + 1].t === 'cue' ? items[v.idx + 1].text : WS.itemTitle(items[v.idx + 1])) : 'end of set');
    var ni = nextInfo();
    // Prayer and other cues: the same big pads in the same places as in a song, so the hand stays where it is
    var cue = !!it && it.t === 'cue';
    root.classList.toggle('cue', cue);
    if (cue) {
      var b = h('button', { type: 'button', class: 'pad-bk', text: 'Back' });
      var n = h('button', { type: 'button', class: 'pad-nx' }, nextName === 'end of set' ? null : h('small', { text: 'Next' }), h('span', { text: nextName === 'end of set' ? 'End of the set' : nextName }));
      WS.stagePad(b, function () { step(-1); }); WS.stagePad(n, function () { step(1); });
      add(foot, h('div', { class: 'then' }, h('div', { class: 't', text: ni.t }), h('div', { class: 's', text: ni.s })), b, n);
      return;
    }
    add(foot, btn('sb back', 'Back', function () { step(-1); }), btn('sb next', 'Next: ' + nextName, function () { step(1); }),
      h('div', { class: 'then' }, h('div', { class: 't', text: ni.t }), h('div', { class: 's', text: ni.s })));
  }
  function draw() {
    if (st.dead || !load()) return;
    root.classList.toggle('editing', st.edit);
    drawHead(); drawMap(); drawFoot(); view.scrollTop = 0;
    st.lifted = !!(arr && arr.entries[st.cur] && arr.entries[st.cur].lifted);
    drawBlocks();
    fit();
    if (arr) paint();
  }

  // draw again without losing the place in the song
  function redrawInPlace() {
    var keep = view.scrollTop;
    draw(); if (st.dead || !arr) return; view.scrollTop = keep; paint();
  }

  /* ----- wake lock, keys ----- */
  function requestWake() {
    if (!('wakeLock' in navigator)) { toast('The screen may turn off. Set Auto-Lock to Never in Settings.', 5000); return; }
    navigator.wakeLock.request('screen').then(function (l) {
      if (st.dead) { l.release(); return; }
      st.wl = l; l.addEventListener('release', function () { st.wl = null; });
    }).catch(function () { toast('The screen may turn off. Set Auto-Lock to Never in Settings, Display.', 5000); });
  }
  function onVis() { if (!document.hidden && !st.wl) requestWake(); }
  function onKey(e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (document.querySelector('.sheet-bg')) return;
    var k = e.key;
    if (k === ' ' && e.target && e.target.tagName === 'BUTTON') e.preventDefault();
    if (k === 'ArrowRight' || k === 'PageDown' || k === ' ' || k === 'ArrowDown') { e.preventDefault(); if (!e.repeat) step(1); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp') { e.preventDefault(); if (!e.repeat) step(-1); }
  }
  // Space on a focused button would also click it on key up
  function onKeyUp(e) { if (e.key === ' ' && e.target && e.target.tagName === 'BUTTON') e.preventDefault(); }
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
  var offResize = WS.on('resize', draw);
  var offData = WS.on('data', redrawInPlace);
  WS.onLeave(function () {
    st.dead = true;
    document.removeEventListener('visibilitychange', onVis); document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp);
    offResize(); offData();
    if (st.wl) { try { st.wl.release(); } catch (e) { /* ignore */ } }
  });
  setTimeout(function () { if (st.dead) return; requestWake(); draw(); }, 0);
  root.__stage = { state: st, step: step };
  return root;
};
})();
