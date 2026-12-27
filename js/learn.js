/* Worship Learn: one screen per song with three steps (Chart, Loop, Run), the player, tap in and band hits.
   The player stays in place; only the panels around it are redrawn. */
(function () {
'use strict';
var WS = window.WS, W = window.WCore, E = window.WEdit;
var h = WS.h, add = WS.add, ib = WS.ib, icon = WS.icon, toast = WS.toast, sheet = WS.sheet, views = WS.views;
var A = WS.Audio, Synth = WS.Synth;

var NEW_SECTIONS = ['Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Interlude', 'Bridge', 'Outro'];
var LINK_RE = /^https?:\/\//i;

function btn(cls, text, fn, attrs) { return h('button', Object.assign({ type: 'button', class: cls, text: text, onclick: fn }, attrs || {})); }

views.learn = function (v) {
  if (!v.step) v.step = 1;
  var C = WS.songCtx(v.id, v.setId, v.idx);
  if (!C.song) {
    return h('div', { class: 'learn' }, h('div', { class: 'page' }, h('p', { class: 'err', text: 'This song is not in the library any more.' }), btn('btn', 'Back', WS.back)));
  }
  var songId = C.song.id;
  // a song with a play-along chart opens in Practice; this screen stays behind More, Learn screen
  if (!v.old && WS.guideCheck(songId)) return WS.guideView(v, 'practice');
  var waiting = !v.old && !C.sheet;
  var ui = { sel: null, mapSel: -1, player: null, source: null, speed: 1, ramp: WS.lsGet('ws-pr-ramp', false), loopKey: null, loops: 0, tap: null, hit: null, runAt: -1, dead: false, playerSig: '' };
  var hist = [];

  var head = h('header', { class: 'lr-head' });
  var videoHost = h('div', { class: 'lr-player' }), videoMsg = h('div', { class: 'lr-msg' }), videoBox = h('div', { class: 'lr-video' }, videoHost, videoMsg);
  var srcRow = h('div', { class: 'lr-src' });
  var transport = h('div', { class: 'lr-transport' });
  var main = h('div', { class: 'lr-main' });
  var side = h('div', { class: 'lr-side' });
  var body = h('div', { class: 'lr-body' }, videoBox, srcRow, transport, main, side);
  var root = h('div', { class: 'learn' }, head, body);

  function fresh() { C = WS.songCtx(songId, v.setId, v.idx); if (C.idx >= 0) v.idx = C.idx; return C; }
  function shownSheet(key) { return C.sheet ? W.sheetToKey(C.sheet, key || C.key) : null; }
  // a chord seen on screen (service key) as it is stored (the sheet's own key)
  function toStored(sym, stored, bi) {
    var semis = W.signedShift(C.key, stored.key);
    if (!semis) return W.normChordSym(sym);
    var rb = W.resolveBars(stored)[bi || 0];
    return W.transposeChordSym(sym, semis, W.usesFlats(rb ? rb.key : stored.key));
  }
  function fromStored(sym) { var s = W.signedShift(C.sheet ? C.sheet.key : C.key, C.key); return s ? W.transposeChordSym(sym, s, W.usesFlats(C.key)) : sym; }
  function blockByKey(k) { return C.sheet ? W.blocks(C.sheet).filter(function (b) { return b.key === k; })[0] : null; }

  /* ---------- saving, undo ---------- */
  function state() { return JSON.stringify({ s: C.sheet || null, m: C.marks._map || null, i: (C.item && C.item.map) || null }); }
  function record(before) {
    fresh();
    var after = state();
    if (after !== before) { hist.push({ before: before, after: after }); if (hist.length > 60) hist.shift(); }
  }
  function edit(fn) {
    fresh();
    if (!C.sheet) return;
    var before = state(), sh = E.clone(C.sheet);
    if (fn(sh) === false) return;
    WS.saveSheet(songId, sh);
    record(before);
    draw();
  }
  function undo() {
    fresh();
    var u = hist[hist.length - 1];
    if (!u) { toast('Nothing to undo.'); return; }
    if (state() !== u.after) { hist = []; toast('The chart changed on another device, so undo is cleared.'); draw(); return; }
    hist.pop();
    var b = JSON.parse(u.before);
    if (b.s && JSON.stringify(b.s) !== JSON.stringify(C.sheet)) WS.saveSheet(songId, b.s);
    WS.setMarks(songId, { _map: b.m || undefined });
    if (C.item) WS.updateItem(v.setId, C.idx, songId, function (it) { if (b.i) it.map = b.i; else delete it.map; });
    fresh(); ui.sel = null; ui.mapSel = -1; draw();
  }
  // The song keeps the order of the parts. The going-up point belongs to this service only.
  function saveMap(map) {
    var before = state();
    var plain = map.map(function (m) { return { n: m.n }; });
    var up = map.some(function (m) { return m.up; });
    if (C.item && (up || C.item.map)) WS.updateItem(v.setId, C.idx, songId, function (it) { it.map = map; });
    if (!(C.item && C.item.only === 'chorus')) WS.setMarks(songId, { _map: plain });
    record(before);
    draw();
  }
  function setSt(k, val) {
    if (!C.item) return;
    WS.updateItem(v.setId, C.idx, songId, function (it) { var st = Object.assign({}, it.st); st[k] = val; it.st = st; });
    fresh();
  }

  /* ---------- player ---------- */
  function links() { return W.parseYtList(C.song.yt).filter(function (l) { return l.valid; }); }
  function sources() {
    var out = [];
    if (links().length) out.push('video');
    if (C.song.audio && A.state(C.song.audio) === 'device') out.push('audio');
    return out;
  }
  function destroyPlayer() { if (ui.player) ui.player.destroy(); ui.player = null; WS.clear(videoHost); }
  function mountPlayer(force) {
    var have = sources();
    if (have.indexOf(ui.source) < 0) ui.source = have[0] || null;
    var li = links()[v.link || 0] || links()[0];
    var sig = ui.source + ':' + (ui.source === 'video' ? li.id : C.song.audio);
    if (!force && sig === ui.playerSig) return;
    ui.playerSig = sig;
    destroyPlayer(); WS.clear(videoMsg);
    videoBox.className = 'lr-video' + (ui.source === 'audio' ? ' audio' : '') + (ui.source ? '' : ' nolink');
    if (ui.source === 'video') {
      add(videoMsg, h('div', { text: 'Loading the video…' }));
      ui.player = WS.videoPlayer(videoHost, li.id, onPlayer);
    } else if (ui.source === 'audio') {
      A.url(C.song.audio).then(function (url) {
        if (ui.dead || ui.playerSig !== sig) return;
        ui.player = WS.audioPlayer(videoHost, url, onPlayer); drawTransport();
      }).catch(function (e) { add(videoMsg, h('div', { text: (e && e.message) || 'The audio on this device could not be opened.' })); });
    } else linkForm();
    drawSrc(); drawTransport();
  }
  function linkForm() {
    var inp = h('input', { type: 'text', placeholder: 'Paste a YouTube link', 'aria-label': 'YouTube link', autocapitalize: 'none', autocorrect: 'off' });
    var bad = (C.song.yt || '').trim();
    add(videoMsg, h('div', { text: bad ? 'The saved link is not a YouTube video. Paste it again.' : 'No video for this song yet.' }), inp,
      btn('big-btn yellow', 'Use this link', function () {
        var y = W.extractYouTube(inp.value.trim());
        if (!y || !y.valid) { toast('That is not a YouTube video link.'); return; }
        fresh(); C.song.yt = y.url + (C.song.yt ? '\n' + C.song.yt : ''); WS.commitSong(C.song); v.link = 0; mountPlayer(true);
      }));
  }
  function onPlayer(ev) {
    if (ui.dead || !ui.player) return;
    if (ev === 'ready') { WS.clear(videoMsg); ui.player.setRate(ui.speed); drawTransport(); drawPanels(); }
    else if (ev === 'error') {
      var msg = ui.player.error, li = links()[v.link || 0] || links()[0], msgKind = ui.player.kind;
      WS.clear(videoMsg); destroyPlayer(); videoBox.className = 'lr-video failed';
      add(videoMsg, h('div', { text: msg }),
        msgKind === 'video' && li && LINK_RE.test(li.url) ? h('a', { class: 'big-btn yellow', href: li.url, target: '_blank', rel: 'noopener', text: 'Open in YouTube' }) : null,
        btn('link light', 'Try again', function () { mountPlayer(true); }));
      drawTransport(); drawPanels();
    } else drawTransport();
  }
  function ready() { return !!(ui.player && ui.player.ready); }
  function drawSrc() {
    WS.clear(srcRow);
    var have = sources();
    if (have.length > 1) add(srcRow, h('div', { class: 'pick', role: 'group', 'aria-label': 'Source' }, have.map(function (s) {
      return btn(s === ui.source ? 'on' : '', s === 'video' ? 'Video' : 'Audio', function () { ui.source = s; mountPlayer(); }, { 'aria-pressed': s === ui.source ? 'true' : 'false' });
    })));
    if (ui.source === 'video' && links().length > 1) add(srcRow, h('div', { class: 'pick', role: 'group', 'aria-label': 'Video link' }, links().map(function (l, i) {
      return btn(i === (v.link || 0) ? 'on' : '', l.label || 'Link ' + (i + 1), function () { v.link = i; mountPlayer(); });
    })));
  }
  function setSpeed(x) {
    ui.speed = Math.max(0.25, Math.min(1, Math.round(x * 100) / 100));
    if (ui.player) ui.player.setRate(ui.speed);
    drawTransport(); drawPanels();
  }
  function rateNow() { return ready() ? ui.player.rate : ui.speed; }
  function nextRate(d) {
    var r = (ready() ? ui.player.rates() : [0.5, 0.75, 1]).filter(function (x) { return x <= 1; }).sort(function (a, b) { return a - b; });
    var i = r.indexOf(rateNow()); if (i < 0) i = r.length - 1;
    return r[Math.max(0, Math.min(r.length - 1, i + d))];
  }
  function playPause() {
    if (!ready()) { toast('The player is not ready.'); return; }
    Synth.unlock();
    if (ui.player.playing()) { ui.player.pause(); return; }
    var lp = v.step === 2 ? loopRange() : null;
    if (lp && lp.end) { var t = ui.player.time(); if (t < lp.start - 0.3 || t >= lp.end - 0.1) ui.player.seek(lp.start); }
    ui.player.play();
    var p = ui.player;
    setTimeout(function () { if (ui.player === p && p.ready && !p.playing() && p.kind === 'video' && p.time() === 0) toast('If nothing plays, tap the video once to start it.', 5000); }, 1500);
  }
  function drawTransport() {
    WS.clear(transport);
    if (!ready() || v.tap) return;
    var on = ui.player.playing();
    add(transport, btn('tb', '−5 s', function () { ui.player.seek(ui.player.time() - 5); }),
      h('button', { type: 'button', class: 'tb play-b', onclick: playPause, html: icon(on ? 'pause' : 'play') + '<span>' + (on ? 'Pause' : 'Play') + '</span>' }),
      btn('tb', Math.round(rateNow() * 100) + '%', function () {
        var n = nextRate(-1);
        setSpeed(n === rateNow() || rateNow() <= 0.5 ? 1 : n);
      }, { 'aria-label': 'Speed, now ' + Math.round(rateNow() * 100) + ' percent' }));
  }

  /* ---------- header ---------- */
  function drawHead() {
    WS.clear(head);
    var sub = [];
    if (C.item && C.item.singer) sub.push(C.item.singer + ' sings');
    if (C.bpm) sub.push(C.bpm + ' BPM');
    sub.push((C.sheet && C.sheet.time) || C.song.time || '4/4');
    add(head, ib('back', C.set ? 'Back to the set' : 'Back', WS.back),
      h('div', { class: 'ttl' }, h('h1', { text: C.song.title }), h('div', { class: 's', text: sub.join(', ') })),
      WS.keyHead(C.key, C.item && C.item.to, 'big'),
      h('div', { class: 'steprow' }, h('div', { class: 'steps', role: 'group', 'aria-label': 'Steps' }, ['1 Chart', '2 Loop', '3 Run'].map(function (t, i) {
        return btn(v.step === i + 1 ? 'on' : '', t, function () { goStep(i + 1); }, { 'aria-pressed': v.step === i + 1 ? 'true' : 'false' });
      })), numToggle()),
      ib('more', 'More', moreSheet));
  }
  // chord names or numbers; kept in place but hidden while a chord is selected so the steps do not jump
  function numToggle() {
    if (!C.chords || v.tap) return null;
    var b = WS.numBtn('numbtn', draw);
    if (ui.sel) b.style.visibility = 'hidden';
    return b;
  }
  function goStep(n) {
    stopTap(); ui.hit = null; v.tap = false; v.step = n; ui.sel = null; ui.mapSel = -1; ui.loops = 0;
    draw(); body.scrollTop = 0; main.scrollTop = 0;
  }
  function moreSheet() {
    fresh();
    var s, list = [];
    function item(label, fn) { list.push(btn('', label, function () { s.close(); fn(); })); }
    item('Full sheet (staff, typing, piano)', function () { WS.go({ k: 'song', id: songId, mode: 'transcribe', setId: v.setId, idx: v.idx }); });
    item('Practice with the audio file', function () { WS.go({ k: 'song', id: songId, mode: 'practice', setId: v.setId, idx: v.idx }); });
    item('Listen', function () { WS.go({ k: 'song', id: songId, mode: 'listen', setId: v.setId, idx: v.idx }); });
    item('Keys', function () { WS.go({ k: 'keys', id: songId, setId: v.setId, idx: v.idx }); });
    item('Audio file from Drive', function () { WS.audioSheet(C.song, function () { fresh(); mountPlayer(); draw(); }); });
    item('Song details and links', function () { WS.editSong(fresh().song, function () { fresh(); mountPlayer(); draw(); }); });
    if (songId !== WS.demoId()) item('Delete this song', function () { WS.confirmSheet('Delete "' + C.song.title + '"?', 'It is removed from the library on all your devices. The audio file in Drive is not touched.', 'Delete', function () { WS.deleteSong(C.song); WS.back(); }, true); });
    s = sheet([h('h3', { text: C.song.title }), h('div', { class: 'menu-list' }, list)]);
  }

  /* ---------- map strip ---------- */
  function mapStrip(arr, onPick, cur) {
    var el = h('div', { class: 'map', role: 'group', 'aria-label': 'Song map' });
    arr.entries.forEach(function (e, i) {
      var short = W.shortName(e.block.name);
      add(el, h('button', { type: 'button', class: 'chip-m k-' + e.block.kind + (short.length > 6 ? ' long' : '') + (i === cur ? ' cur' : ''), 'aria-pressed': i === cur ? 'true' : 'false', onclick: function () { onPick(i); }, 'aria-label': e.block.name + (e.up ? ', goes up to ' + C.item.to : '') },
        h('span', { class: 'nm', text: short }), e.up ? h('span', { html: WS.ARROW }) : null));
    });
    return el;
  }
  function chartMap() {
    var arr = W.arrange(C.sheet, C.marks, C.item && Object.assign({}, C.item, { showFull: true }));
    var wrap = h('div', { class: 'mapwrap' }, mapStrip(arr, function (i) { ui.mapSel = ui.mapSel === i ? -1 : i; draw(); }, ui.mapSel));
    if (ui.mapSel >= 0 && ui.mapSel < arr.entries.length) {
      var i = ui.mapSel, map = arr.entries.map(function (e) { return e.up ? { n: e.n, up: true } : { n: e.n }; });
      var op = function (o) { var r = W.mapOp(map, i, o); ui.mapSel = r.cur; saveMap(r.map); };
      add(wrap, h('div', { class: 'ops' }, h('b', { text: arr.entries[i].block.name }),
        btn('', 'Play it again', function () { op('again'); }), btn('', 'Skip it', function () { op('skip'); }),
        btn('', 'Move left', function () { op('left'); }), btn('', 'Move right', function () { op('right'); }),
        C.item && C.item.to ? btn('', arr.entries[i].up ? 'Stay in ' + W.prettyChord(C.key) : 'Go up to ' + W.prettyChord(C.item.to) + ' here', function () { op('lift'); }) : null,
        btn('', 'Undo', undo)));
    }
    return wrap;
  }

  /* ---------- chart step ---------- */
  function perRow() { return 4; }
  function chartBlocks() {
    var shown = shownSheet(), rs = W.resolveBars(shown), list = h('div', { class: 'blocks' });
    W.blocks(C.sheet).forEach(function (b) {
      add(list, WS.blockEl(shown, rs, b, {
        perRow: perRow(),
        barOpts: function (bi) {
          return {
            sel: ui.sel && ui.sel.key === b.key && ui.sel.bar === bi ? ui.sel.at : null,
            onChord: function (at) { ui.sel = { key: b.key, bar: bi, at: at }; ui.hit = null; draw(); }
          };
        }
      }));
    });
    return list;
  }
  function selInfo() {
    if (!ui.sel) return null;
    var b = blockByKey(ui.sel.key);
    if (!b || b.from + ui.sel.bar > b.to) { ui.sel = null; return null; }
    var gi = b.from + ui.sel.bar, shown = shownSheet(), rb = W.resolveBars(shown)[gi];
    var ch = (rb.bar.ch || []).filter(function (c) { return c.at === ui.sel.at; })[0];
    return { b: b, gi: gi, rb: rb, sym: ch ? ch.c : null, beat: Math.floor(ui.sel.at / rb.bu) + 1 };
  }
  function blockEdit(fn) {
    var sel = ui.sel;
    edit(function (sh) { return W.editBlock(sh, sel.key, function (bars) { fn(bars, sh); }); });
  }
  function putChord(sym) {
    var info = selInfo(); if (!info) return;
    var sel = ui.sel;
    if (sym) { Synth.unlock(); if (!(ready() && ui.player.playing())) Synth.chord(Synth.chordMidis(sym, 48)); }
    blockEdit(function (bars, sh) { W.barOps.setChord(bars, sel.bar, sel.at, sym ? toStored(sym, sh, info.gi) : null); });
  }
  function padButton(p, on, tapFn, holdFn) {
    var t = null, held = false;
    var el = h('button', { type: 'button', class: 'pad' + (on ? ' on' : '') }, h('span', { class: 'n', text: p.label }), h('span', { class: 'c', text: p.name }));
    el.addEventListener('pointerdown', function () { held = false; clearTimeout(t); t = setTimeout(function () { held = true; holdFn(p); }, 500); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { el.addEventListener(n, function () { clearTimeout(t); }); });
    el.addEventListener('click', function () { if (!held) tapFn(p); });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    return el;
  }
  function variants(sym) {
    var s;
    function pick(x) { s.close(); putChord(x); }
    var parts0 = W.chordRoot(sym), flats = W.usesFlats(C.key);
    var bass = parts0 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (pc) {
      var name = W.bassName(parts0.rootName, parts0.qual, pc, flats);
      return btn('chip', '/' + W.prettyChord(name), function () { pick(parts0.rootName + parts0.qual + '/' + name); });
    }) : [];
    s = sheet([h('h3', { text: W.prettyChord(sym) }),
      h('div', { class: 'chipgrid' }, W.variantsOf(sym).map(function (x) { return btn('chip', W.prettyChord(x), function () { pick(x); }); })),
      h('div', { class: 'small', text: 'Another bass note' }), h('div', { class: 'chipgrid' }, bass),
      h('div', { class: 'row' }, btn('btn grow', 'N.C.', function () { pick('N.C.'); }), btn('btn grow', 'No chord here', function () { pick(null); }), btn('btn grow', 'Cancel', function () { s.close(); }))]);
  }
  function sectionSheet(key) {
    var b = key && blockByKey(key), s;
    var add_ = h('div', { class: 'chipgrid' }, NEW_SECTIONS.map(function (n) {
      return btn('chip', n, function () {
        s.close();
        edit(function (sh) {
          var k = W.addSection(sh, n, 4);
          appendToMaps(k);
        });
      });
    }));
    var body_ = [h('h3', { text: b ? b.name : 'Add a section' })];
    if (b) {
      var name = h('input', { type: 'text', value: b.name, 'aria-label': 'Section name' });
      body_.push(h('label', { class: 'fld' }, h('small', { text: 'Name' }), name),
        h('div', { class: 'row' }, btn('btn pri grow', 'Rename', function () {
          var nn = name.value.trim(); if (!nn) { toast('Type a name first.'); return; }
          s.close();
          var patch = W.renameMarks(WS.marksOf(C.song), b.name, nn);
          edit(function (sh) { return W.renameSection(sh, key, nn); });
          WS.setMarks(songId, patch); fresh();
        }), btn('btn bad grow', 'Remove section', function () {
          s.close();
          WS.confirmSheet('Remove ' + b.name + '?', 'Its bars are removed everywhere it plays. Undo brings them back.', 'Remove', function () { ui.sel = null; edit(function (sh) { return W.removeSection(sh, key); }); }, true);
        })), h('div', { class: 'small', text: 'Add another section at the end' }));
    }
    body_.push(add_, btn('btn block', 'Cancel', function () { s.close(); }));
    s = sheet(body_);
  }
  // a custom map does not know a new section, so it goes at the end of it
  function appendToMaps(k) {
    if (C.marks._map) WS.setMarks(songId, { _map: C.marks._map.concat([{ n: k }]) });
    if (C.item && C.item.map) WS.updateItem(v.setId, C.idx, songId, function (it) { it.map = it.map.concat([{ n: k }]); });
  }
  function padBar() {
    var info = selInfo(); if (!info) return null;
    var pads = W.padsFor(info.rb.key).slice(0, 9);
    var more = h('button', { type: 'button', class: 'pad', onclick: function () { variants(info.sym || pads[0].sym); } }, h('span', { class: 'n', text: '…' }), h('span', { class: 'c', text: 'More' }));
    var sel = ui.sel;
    return h('div', { class: 'padbar' },
      h('div', { class: 'ph' }, h('b', { text: info.b.name + ', bar ' + (sel.bar + 1) + ', beat ' + info.beat }), h('span', { text: 'Hold a pad for 7, 9, sus or another bass' }), btn('link', 'Close', function () { ui.sel = null; draw(); })),
      h('div', { class: 'pads' }, pads.map(function (p) {
        return padButton(p, info.sym === p.sym, function (x) { putChord(x.sym); }, function (x) { variants(x.sym); });
      }), more),
      h('div', { class: 'ops' },
        btn('', 'Add bar', function () { blockEdit(function (bars) { W.barOps.add(bars, sel.bar); }); }),
        btn('', 'Duplicate bar', function () { blockEdit(function (bars) { W.barOps.duplicate(bars, sel.bar); }); }),
        btn('', 'Split bar', function () {
          if (!info.sym) { toast('Put a chord here first.'); return; }
          var mid = null;
          blockEdit(function (bars) { mid = W.barOps.split(bars, sel.bar, sel.at, info.rb.units); });
          if (mid == null) toast('No room for another chord there.'); else { ui.sel = { key: sel.key, bar: sel.bar, at: mid }; draw(); }
        }),
        btn('', 'Remove chord', function () { putChord(null); }),
        btn('', 'Remove bar', function () { blockEdit(function (bars) { W.barOps.remove(bars, sel.bar); }); ui.sel = null; draw(); }),
        btn('', 'Bar length', barLenSheet),
        btn('', addLenLabel(info.rb.meter), function () {
          var len = W.shortLen(info.rb.meter), done = false;
          blockEdit(function (bars) { W.barOps.addLen(bars, sel.bar, len); done = true; });
          if (done) toast('Added a ' + len + ' bar after bar ' + (sel.bar + 1) + '.');
        }),
        btn('', 'Section…', function () { sectionSheet(sel.key); }),
        btn('', 'Undo', undo)));
  }
  function addLenLabel(meter) { var l = W.shortLen(meter); return 'Add ' + (W.parseTime(l).d === 4 ? W.parseTime(l).n + '-beat' : l) + ' bar'; }
  // only the selected bar changes length; the next one is back in the song's time
  function barLenSheet() {
    var info = selInfo(); if (!info) return;
    var sel = ui.sel, meter = info.rb.meter, sub = info.rb.sub, cur = info.rb.bar.len || null, s;
    function pick(len) {
      s.close();
      var lost = { chords: 0, hits: 0 };
      blockEdit(function (bars) {
        var bar = bars[sel.bar]; if (!bar) return;
        var r = W.setBarLen(bar, len, meter, sub);
        lost = { chords: Math.max(lost.chords, r.chords), hits: Math.max(lost.hits, r.hits) };
      });
      if (W.lostText(lost)) toast(W.lostText(lost), 6000);
    }
    function chip(len) { return btn('chip' + (cur === len ? ' on' : ''), W.lenLabel(len, meter), function () { pick(len === meter ? null : len); }, { 'aria-pressed': cur === len ? 'true' : 'false' }); }
    var list = W.lenChoices(meter);
    s = sheet([h('h3', { text: 'Length of bar ' + (sel.bar + 1) }),
      btn('btn block' + (cur ? '' : ' pri'), 'Same as the song (' + meter + ')', function () { pick(null); }),
      h('div', { class: 'chipgrid lens' }, list.main.map(chip)),
      list.other.length ? h('div', { class: 'small', text: 'Other' }) : null,
      list.other.length ? h('div', { class: 'chipgrid lens' }, list.other.map(chip)) : null,
      h('div', { class: 'small', text: 'It changes everywhere this part plays.' }),
      btn('btn block', 'Cancel', function () { s.close(); })]);
  }
  function confirmChart() {
    fresh();
    if (!C.chords) { toast('There are no chords yet.'); return; }
    setSt('chart', true);
    WS.setMarks(songId, { _ok: true, _src: C.src === 'book' ? 'book' : 'checked' });
    fresh(); ui.sel = null; draw(); toast('Marked as checked.');
  }
  function sourceCard() {
    var t, p;
    if (C.src === 'book') { t = 'Official book'; p = 'Chords are from the church book. Bar lines may be a guess. Tap any chord to change it.'; }
    else if (C.src === 'web') { t = 'Draft from the web'; p = 'Play it once and listen. Tap any chord to change it.'; }
    else if (C.src === 'checked') { t = 'Checked by you'; p = 'Tap any chord to change it.'; }
    else { t = 'Your chart'; p = 'Play it once and listen. Tap any chord to change it.'; }
    return h('section', { class: 'card2' }, h('h2', { text: t }), h('p', { text: p }), C.song.notes ? h('p', { class: 'notes', text: C.song.notes }) : null);
  }

  /* ---------- tap timing ---------- */
  function calMs() { var v = WS.lsGet('ws-tap-cal', null); return typeof v === 'number' ? v : null; }
  // seconds a tap lands after the click it answers: output delay plus this person's own
  function clickLag() { return Synth.delay() + (calMs() || 0) / 1000; }
  // In the video a tap and the section start are late by the same amount, so correct only if the start was corrected.
  function videoLag(name) { return (C.marks._cal || {})[name] ? clickLag() : 0; }
  // the lag to take off a new start or end mark: none until tap timing is set
  function markLag() { return calMs() == null ? 0 : clickLag(); }
  // the click runs on the audio clock; without sound the page clock stands in
  function clickNow() { return Synth.ctx() ? Synth.now() : performance.now() / 1000; }
  function heardAt(e, lag) { return W.tapAudioTime(clickNow(), performance.now(), e && e.timeStamp, lag); }
  function videoAt(e, lag) { return W.tapMediaTime(ui.player.time(), performance.now(), ui.player.playing() ? e && e.timeStamp : null, ui.player.rate, lag); }
  function flash(el) { if (!el) return; el.classList.add('lit'); setTimeout(function () { el.classList.remove('lit'); }, 160); }
  var calStop = null;
  // a steady click to tap along with; the middle difference is saved for this device
  function calSheet() {
    stopTap(); if (ui.hit) ui.hit.running = false;
    draw();
    var BEAT = 60 / 90, N = 10, SKIP = 2, run = null;
    var msg = h('p', { class: 'calmsg', 'aria-live': 'polite' });
    var count = h('div', { class: 'small' });
    var pad = h('button', { type: 'button', class: 'hitpad calpad', text: 'Tap' });
    var go = btn('btn pri grow', 'Start', start_);
    function saved() {
      var ms = calMs();
      return ms == null ? 'Not set yet. Press Start, then tap the pad on every click.' : said(ms);
    }
    function said(ms) { return 'Your taps land ' + Math.abs(ms) + ' ms ' + (ms < 0 ? 'before' : 'after') + ' the click. The app now corrects this on this device.'; }
    function stop() { if (run) clearInterval(run.timer); run = null; go.textContent = 'Start'; count.textContent = ''; }
    function start_() {
      stop(); Synth.unlock();
      var t0 = clickNow() + 0.6, clicks = [];
      for (var i = 0; i < N; i++) clicks.push(t0 + i * BEAT);
      run = { clicks: clicks, taps: [], next: 0, timer: setInterval(tick, 25) };
      go.textContent = 'Start again'; msg.textContent = 'Tap on every click.'; tick();
    }
    function tick() {
      if (!run) return;
      var now = clickNow();
      while (run.next < N && run.clicks[run.next] < now + 0.2) { Synth.click(run.next % 4 === 0, run.clicks[run.next]); run.next++; }
      var heard = run.clicks.filter(function (c) { return c <= now; }).length;
      count.textContent = 'Click ' + heard + ' of ' + N;
      if (now > run.clicks[N - 1] + BEAT) finish();
    }
    function finish() {
      var r = W.calResult(run.taps, run.clicks, SKIP);
      stop();
      if (r.error) { msg.textContent = r.error; return; }
      if (!WS.lsSet('ws-tap-cal', r.ms)) { msg.textContent = 'This device could not save it. Free some space and try again.'; return; }
      msg.textContent = said(r.ms);
    }
    function tap(e) { flash(pad); if (run) run.taps.push(heardAt(e, Synth.delay())); else msg.textContent = 'Press Start first.'; }
    pad.addEventListener('pointerdown', function (e) { e.preventDefault(); tap(e); });
    pad.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(e); } });
    var s = sheet([h('h3', { text: 'Set tap timing' }), msg, count, pad,
      h('div', { class: 'row' }, go, btn('btn grow', 'Reset', function () {
        stop(); try { localStorage.removeItem('ws-tap-cal'); } catch (e) { /* ignore */ }
        msg.textContent = 'Reset. No correction on this device now.';
      }), btn('btn grow', 'Done', function () { s.close(); })),
      h('div', { class: 'small', text: 'Do this again when you switch between speaker and headphones.' })]);
    msg.textContent = saved();
    s.onclose = function () { stop(); calStop = null; };
    calStop = function () { s.close(); };
  }

  /* ---------- band hits ---------- */
  function startHit() {
    var info = selInfo();
    if (!info) { toast('Tap a chord in the bar you want first.'); return; }
    ui.hit = { key: ui.sel.key, bar: ui.sel.bar, name: info.b.name, taps: [], fine: (C.sheet.sub || 8) >= 16, running: false, mode: null };
    ui.sel = null; draw();
  }
  // taps are kept as raw fractions of the bar, so the grid can change after tapping
  function hitGrid() {
    var info = blockByKey(ui.hit.key), gi = info.from + ui.hit.bar, rs = W.resolveBars(C.sheet), rb = rs[gi];
    var sub = ui.hit.fine ? 16 : 8, ti = W.barTi(rb.bar.len, rb.meter, sub), mt = W.timeInfo(rb.meter, sub);
    var us = W.unitSec(C.bpm || 80, mt.bu), before = 0;
    for (var i = info.from; i < gi; i++) before += rs[i].units * W.unitSec(C.bpm || 80, rs[i].mbu);
    return { block: info, gi: gi, ti: ti, meter: mt, sub: sub, us: us, before: before, bar: ti.units * us };
  }
  function hitStart() {
    var H = ui.hit, g = hitGrid();
    Synth.unlock();
    H.taps = []; H.running = true;
    var start = C.marks[H.name];
    if (ready() && typeof start === 'number') {
      var k = W.videoScale(sectionLen(g.block), start, (C.marks._end || {})[H.name]);
      H.mode = 'video'; H.from = start + g.before * k; H.len = g.bar * k;
      ui.player.seek(Math.max(0, H.from - g.meter.units * g.us)); ui.player.play();
    } else {
      // one bar of the song's time as count-in, then the bar itself
      H.mode = 'click'; H.from = clickNow() + 0.15 + g.meter.units * g.us; H.len = g.bar; H.beat = -g.meter.beats;
    }
    draw();
  }
  function hitTap(e) {
    var H = ui.hit, g = hitGrid();
    Synth.unlock();
    flash(main.querySelector('.hitpanel .hitpad'));
    if (!H.running) { toast('Press Start first.'); return; }
    var at = H.mode === 'video' ? videoAt(e, videoLag(H.name)) : heardAt(e, clickLag());
    var frac = (at - H.from) / H.len, pos = frac * g.ti.units;
    if (pos < -0.5 || pos > g.ti.units - 0.5) return;
    H.taps.push(frac);
    paintHit();
  }
  function paintHit() {
    var el = main.querySelector('.hitprev'); if (!el || !ui.hit) return;
    var g = hitGrid(), at = W.tapUnits(ui.hit.taps, g.ti.units);
    el.innerHTML = at.length ? WS.rhythmSvg(W.hitsToEvents(at, g.ti.units, g.ti.bu), g.ti.units, g.ti.bu) : '<span>Tapped hits show here.</span>';
    WS.$$('.hitpanel .nudge', main).forEach(function (b) { b.style.display = at.length ? '' : 'none'; });
  }
  function hitNudge(d) {
    var next = W.shiftTaps(ui.hit.taps, hitGrid().ti.units, d);
    if (!next) { toast(d < 0 ? 'A hit is already at the start of the bar.' : 'A hit is already at the end of the bar.'); return; }
    ui.hit.taps = next; paintHit();
  }
  function hitTick() {
    var H = ui.hit, g = hitGrid();
    if (H.mode === 'click') {
      var now = clickNow();
      while (H.beat < g.ti.beats) {
        var b = H.beat, t = H.from + b * (b < 0 ? g.meter.bu : g.ti.bu) * g.us;
        if (t > now + 0.2) break;
        if (t > now - 0.05) Synth.click(b === 0 || b === -g.meter.beats, t);
        H.beat++;
      }
      if (now > H.from + H.len + 0.15 + clickLag()) { H.running = false; draw(); }
    } else if (!ready() || ui.player.time() > H.from + H.len + (0.15 + videoLag(H.name)) * ui.player.rate) {
      H.running = false; if (ready()) ui.player.pause(); draw();
    }
  }
  function hitSave(clear) {
    var H = ui.hit, g = hitGrid();
    if (!clear && !H.taps.length) { toast('Tap at least one hit first.'); return; }
    var at = W.tapUnits(H.taps, g.ti.units);
    edit(function (sh) {
      if (!clear && H.fine && (sh.sub || 8) < 16) E.rescaleSub(sh, 16);
      var rb = W.resolveBars(sh)[g.gi];
      var ti = W.barTi(rb.bar.len, rb.meter, sh.sub || 8), f = (sh.sub || 8) / g.sub;
      return W.editBlock(sh, H.key, function (bars) {
        if (bars[H.bar]) bars[H.bar].ev = clear ? [] : W.hitsToEvents(at.map(function (u) { return Math.round(u * f); }), ti.units, ti.bu);
      });
    });
    ui.hit = null; draw();
  }
  function hitPanel() {
    var H = ui.hit;
    if (!blockByKey(H.key)) { ui.hit = null; return null; }
    var el = h('div', { class: 'padbar hitpanel' },
      h('div', { class: 'ph' }, h('b', { text: H.name + ', bar ' + (H.bar + 1) }), h('span', { text: H.running ? (H.mode === 'click' ? 'One bar of click, then tap.' : 'Tap when the bar plays.') : 'Press Start, then tap the rhythm on the big pad.' }), btn('link', 'Close', function () { ui.hit = null; draw(); })),
      h('div', { class: 'hitprev' }),
      h('button', { type: 'button', class: 'hitpad', text: 'Hit', onpointerdown: function (e) { e.preventDefault(); hitTap(e); } }),
      h('div', { class: 'ops' }, btn('', H.running ? 'Start again' : 'Start', hitStart), btn('', H.fine ? '16ths' : '8ths', function () { H.fine = !H.fine; if (H.running && H.mode === 'video' && ready()) ui.player.pause(); H.running = false; draw(); }),
        btn('', 'Save hits', function () { hitSave(false); }), btn('', 'Remove hits', function () { hitSave(true); }),
        btn('nudge', 'Earlier', function () { hitNudge(-1); }), btn('nudge', 'Later', function () { hitNudge(1); }),
        btn('', 'Set tap timing', calSheet)));
    el.querySelector('.hitpad').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hitTap(e); } });
    return el;
  }

  /* ---------- tap in ---------- */
  function draftKey() { return 'ws-tap-' + songId; }
  function loadDrafts() { return WS.lsGet(draftKey(), {}); }
  function saveDraft() {
    var T = ui.tap, d = loadDrafts();
    if (T.dirty) d[T.name] = { list: T.list, bars: T.bars, key: C.key, lens: T.lens };
    else delete d[T.name];
    if (Object.keys(d).length) WS.lsSet(draftKey(), d); else { try { localStorage.removeItem(draftKey()); } catch (e) { /* ignore */ } }
  }
  function tapTi() {
    var time = (C.sheet && C.sheet.time) || C.song.time || '4/4';
    if (C.sheet && ui.tap && ui.tap.key) { var b = blockByKey(ui.tap.key); if (b) time = W.resolveBars(C.sheet)[b.from].meter; }
    return W.timeInfo(time, 8);
  }
  // the bars on screen, with any odd ones
  function tapLay() { var T = ui.tap; return W.tapBars(T.lens, T.bars, tapTi().time, 8); }
  function blockLens(key) {
    var b = key && blockByKey(key); if (!b) return [];
    return C.sheet.bars.slice(b.from, b.to + 1).map(function (x) { return x.len || null; });
  }
  function tapChoices() {
    var bl = C.chords ? W.blocks(C.sheet) : [], out = bl.map(function (b) { return { name: b.name, key: b.key, kind: b.kind }; });
    ['Verse', 'Chorus', 'Bridge'].forEach(function (n) { if (!out.some(function (o) { return o.kind === n.toLowerCase(); })) out.push({ name: n, key: null, kind: n.toLowerCase() }); });
    Object.keys(loadDrafts()).forEach(function (n) { if (!out.some(function (o) { return o.name === n; })) out.push({ name: n, key: null, kind: W.sectionKind(n) }); });
    return out;
  }
  function pickSection(o) {
    stopTap();
    var T = ui.tap || (ui.tap = { upbeat: true, speed: 1, bpm: C.bpm || 80, hist: [], tempoTaps: [] });
    T.name = o.name; T.key = o.key; T.kind = o.kind; T.hist = []; T.sel = 0; T.half = false; T.dirty = false;
    var d = loadDrafts()[o.name];
    if (d) {
      var s = W.signedShift(d.key, C.key);
      T.list = d.list.map(function (x) { return { at: x.at, sym: s ? W.transposeChordSym(x.sym, s, W.usesFlats(C.key)) : x.sym, pass: 0 }; }); T.bars = d.bars; T.dirty = true;
      // drafts saved before odd bars have no lengths
      T.lens = d.lens || blockLens(o.key);
    } else {
      var b = o.key && blockByKey(o.key);
      var f = b ? 8 / (C.sheet.sub || 8) : 1;
      T.list = b ? W.blockTaps(C.sheet, o.key).map(function (x) { return { at: x.at * f, sym: fromStored(x.sym), pass: 0 }; }) : [];
      T.bars = b ? b.to - b.from + 1 : 8;
      T.lens = blockLens(o.key);
    }
  }
  function useClick() { return !ready(); }
  function us() {
    var T = ui.tap, u = W.unitSec(T.bpm, tapTi().bu), b = T.key && C.sheet && blockByKey(T.key);
    if (!b || !T.running || T.mode !== 'video') return u;
    // both ends of the section are marked: use the length the video really has
    var units = 0, rs = W.resolveBars(C.sheet);
    for (var i = b.from; i <= b.to; i++) units += rs[i].units * 8 / rs[i].sub;
    return units === total() ? u * W.videoScale(units * u, T.from, (C.marks._end || {})[T.name]) : u;
  }
  function total() { return tapLay().total; }
  function sectionStart() { var t = fresh().marks[ui.tap.name]; return typeof t === 'number' ? t : null; }
  function startTap() {
    var T = ui.tap;
    Synth.unlock();
    T.pass = 0; T.beat = -1;
    if (useClick()) {
      T.mode = 'click';
      var u = us() / T.speed;
      T.t0 = clickNow() + 0.15 + tapTi().units * u;
      T.sched = -tapTi().units;
    } else {
      T.mode = 'video';
      ui.player.setRate(T.speed);
      var st = sectionStart();
      T.from = st;
      if (st != null) ui.player.seek(Math.max(0, st - tapTi().units * us()));
      ui.player.play();
    }
    T.running = true;
    draw();
  }
  function stopTap() {
    var T = ui.tap; if (!T || !T.running) return;
    T.running = false;
    if (T.mode === 'video' && ready()) ui.player.pause();
  }
  function bar1() {
    var T = ui.tap;
    if (!ready()) return;
    if (!ui.player.playing()) { toast('Play the video, then tap Bar 1 when the ' + T.name + ' starts.'); return; }
    var patch = W.markPatch(C.marks, T.name, 'start', ui.player.time(), markLag(), ui.player.rate);
    WS.setMarks(songId, patch); fresh();
    T.from = patch[T.name]; T.mode = 'video'; T.running = true; T.pass = 0;
    draw();
  }
  function tapTempo() {
    var T = ui.tap, now = performance.now();
    if (T.tempoTaps.length && now - T.tempoTaps[T.tempoTaps.length - 1] > 2500) T.tempoTaps = [];
    T.tempoTaps.push(now);
    Synth.unlock(); Synth.click(true);
    if (T.tempoTaps.length >= 3) {
      var rate = ready() && ui.player.playing() ? ui.player.rate : 1;
      var bpm = Math.round(W.tapBpm(T.tempoTaps) / rate);
      if (bpm >= 40 && bpm <= 220) {
        T.bpm = bpm;
        fresh(); if (C.song.bpm !== String(bpm) && songId !== WS.demoId()) { C.song.bpm = String(bpm); WS.commitSong(C.song); fresh(); }
        paintTapBar(); drawHead();
      }
    }
  }
  // chords can sound while tapping only when they would not clash with the recording
  function mayPlay() { var T = ui.tap; return !(T.running && T.mode === 'video' && W.keyboardTranspose(recKey() || C.key, C.key) !== 0); }
  function padTap(p, e) {
    var T = ui.tap;
    Synth.unlock();
    if (mayPlay()) Synth.chord(Synth.chordMidis(p.sym, 48));
    var at = null, pass = 0;
    if (T.running && (T.mode === 'click' || T.from != null)) {
      var sec = T.mode === 'click' ? (heardAt(e, clickLag()) - T.t0) * T.speed : videoAt(e, videoLag(T.name)) - T.from;
      var lay = tapLay();
      var q = W.quantizeTap(sec, us(), lay.total, tapTi().bu, T.upbeat, lay.beats);
      if (!q) return;
      at = q.at; pass = T.mode === 'click' ? q.pass : T.pass + q.pass;
    } else if (T.running) { toast('Tap Bar 1 when the ' + T.name + ' starts.'); return; }
    else {
      // not playing: the chosen bar gets it (beat 1, or halfway when the bar is tapped twice), then on to the next bar
      var sb = tapLay().bars[T.sel];
      at = sb.start + (T.half ? Math.floor(sb.units / 2) : 0);
      if (T.sel < T.bars - 1) T.sel++;
      T.half = false;
    }
    tapRemember();
    T.list = W.tapPut(T.list, at, p.sym, pass); T.dirty = true; saveDraft();
    paintTapGrid(); paintTapBar();
  }
  function tapRemember() { var T = ui.tap; T.hist.push({ list: T.list, lens: T.lens.slice() }); if (T.hist.length > 80) T.hist.shift(); }
  function tapUndo() {
    var T = ui.tap; if (!T.hist.length) return;
    var u = T.hist.pop(); T.lens = u.lens.slice(0, T.bars);
    var len = total(); T.list = u.list.filter(function (x) { return x.at < len; });
    T.dirty = true; saveDraft(); paintTapGrid(); paintTapBar();
  }
  // make the chosen bar shorter or longer; chords after it move with it
  function tapBarLen(dir) {
    var T = ui.tap, meter = tapTi().time, i = T.sel, cur = T.lens[i] || null, next = W.lenStep(cur, meter, dir);
    if (next === cur) { toast(dir < 0 ? 'That is the shortest bar.' : 'That is the longest bar.'); return; }
    var r = W.tapResize(T.list, tapLay().bars, i, W.barTi(next, meter, 8).units);
    tapRemember();
    while (T.lens.length < T.bars) T.lens.push(null);
    T.lens[i] = next; T.list = r.list; T.half = false; T.dirty = true; saveDraft(); paintTapGrid(); paintTapBar();
    if (r.removed) toast(W.lostText({ chords: r.removed, hits: 0 }), 6000);
  }
  function commitTap() {
    var T = ui.tap;
    fresh();
    if (!T.list.length) { toast('Tap some chords first.'); return; }
    if (WS.sheetPending(songId)) { toast('Your charts have not loaded from the Sheet yet. Try again in a moment.'); return; }
    var existing = T.key && blockByKey(T.key);
    var had = existing && W.blockTaps(C.sheet, T.key).length;
    function save() {
      stopTap();
      var before = state(), created = !C.sheet;
      var sh = C.sheet ? E.clone(C.sheet) : W.emptySheet(C.song.key || C.key, C.song.time || '4/4', T.bpm);
      if (created && !C.song.key && songId !== WS.demoId()) { C.song.key = C.key; WS.commitSong(C.song); }
      if (!C.chords) sh.tempo = T.bpm;
      var f = (sh.sub || 8) / 8, semis = W.signedShift(C.key, sh.key), flats = W.usesFlats(sh.key);
      var len = total() * f;
      var list = T.list.map(function (x) { return { at: Math.round(x.at * f), sym: semis ? W.transposeChordSym(x.sym, semis, flats) : x.sym }; })
        .filter(function (x) { return x.at < len; });
      var lens = []; for (var i = 0; i < T.bars; i++) lens.push(T.lens[i] || null);
      var key = W.commitTaps(sh, T.key, T.name, list, T.bars, lens);
      WS.saveSheet(songId, sh);
      fresh();
      if (!existing && key) appendToMaps(key);
      var d = loadDrafts(); delete d[T.name];
      if (Object.keys(d).length) WS.lsSet(draftKey(), d); else { try { localStorage.removeItem(draftKey()); } catch (e) { /* ignore */ } }
      T.dirty = false; T.key = key; T.hist = [];
      record(before);
      draw(); toast(T.name + ' saved to the chart.');
    }
    if (had) WS.confirmSheet('Replace the chords of ' + T.name + '?', 'The ' + T.bars + ' bars on screen go into the chart. Undo brings the old ones back.', 'Replace', save);
    else save();
  }
  function paintTapGrid() {
    var T = ui.tap, el = main.querySelector('.tapgrid'); if (!el) return;
    var lay = tapLay();
    var blk = T.key && C.sheet && blockByKey(T.key), numKey = blk ? W.resolveBars(shownSheet())[blk.from].key : C.key;
    WS.clear(el);
    for (var b = 0; b < T.bars; b++) (function (b) {
      var tb = lay.bars[b], units = tb.units;
      var bar = h('button', { type: 'button', class: 'tbar' + (!T.running && T.sel === b ? ' sel' + (T.half ? ' half' : '') : ''), 'aria-label': 'Bar ' + (b + 1) + (tb.odd ? ', ' + tb.time : ''), onclick: function () { if (T.running) { if (b === 0 && T.mode === 'video' && T.from == null) bar1(); return; } T.half = T.sel === b ? !T.half : false; T.sel = b; paintTapGrid(); paintTapBar(); } });
      var inBar = T.list.filter(function (x) { return x.at >= tb.start && x.at < tb.start + units; });
      inBar.forEach(function (x) {
        var u = x.at - tb.start, ch = WS.chordEl(x.sym, numKey);
        ch.style.left = (4 + u / units * 84) + '%';
        if (inBar.length > 2) ch.classList.add('small');
        if (u % tb.bu === tb.bu - 1 && tb.bu > 1) ch.insertBefore(h('i', { class: 'push', text: '‹' }), ch.firstChild);
        add(bar, ch);
      });
      var beats = h('span', { class: 'beats', 'aria-hidden': 'true' });
      for (var q = 0; q < tb.beats; q++) add(beats, h('i'));
      add(bar, beats); if (tb.odd) add(bar, h('span', { class: 'odd', text: tb.time })); add(el, bar);
    })(b);
  }
  function paintTapBar() {
    var el = main.querySelector('.tapbar'); if (!el) return;
    var T = ui.tap;
    WS.clear(el);
    add(el, btn('tb start' + (T.running ? ' stop' : ''), T.running ? 'Stop' : 'Start', function () { if (T.running) { stopTap(); draw(); } else startTap(); }),
      ready() ? btn('tb accent', 'Bar 1', bar1) : null,
      btn('tb', 'Undo', tapUndo, T.hist.length ? {} : { 'aria-disabled': 'true' }),
      btn('tb save' + (T.dirty ? ' on' : ''), T.dirty ? 'Save' : 'Saved', commitTap, { 'aria-label': T.dirty ? 'Save to chart' : 'Saved' }),
      btn('tb tapmore', '⋯', function () { T.more = !T.more; paintTapBar(); }, { 'aria-label': 'Speed, bars and tempo', 'aria-expanded': T.more ? 'true' : 'false' }));
    var el2 = main.querySelector('.tapbar2'); WS.clear(el2);
    el2.classList.toggle('open', !!T.more);
    add(el2, btn('tb', 'Speed ' + Math.round(T.speed * 100) + '%', function () { var was = T.running; stopTap(); T.speed = T.speed === 1 ? 0.75 : 1; if (was) startTap(); else draw(); }),
      btn('tb', T.upbeat ? 'Upbeats on' : 'On the beat', function () { T.upbeat = !T.upbeat; paintTapBar(); }, { 'aria-pressed': T.upbeat ? 'true' : 'false' }),
      h('span', { class: 'bars-n' }, btn('tb', '−', function () { if (T.bars > 1) { var cut = tapLay().bars[T.bars - 1].start; if (T.list.some(function (x) { return x.at >= cut; })) { toast('The last bar has chords. Undo them or keep the bar.'); return; } T.bars--; T.lens = T.lens.slice(0, T.bars); if (T.sel >= T.bars) T.sel = T.bars - 1; T.dirty = true; saveDraft(); draw(); } }, { 'aria-label': 'One bar less' }),
        h('span', { text: T.bars + ' bars' }), btn('tb', '+', function () { T.lens = T.lens.slice(0, T.bars); T.bars++; T.dirty = true; saveDraft(); draw(); }, { 'aria-label': 'One bar more' })),
      h('span', { class: 'bars-n' }, h('span', { text: T.bpm + ' BPM' }), btn('tb', 'Tap tempo', tapTempo)),
      !T.running ? h('span', { class: 'bars-n barlen' }, btn('tb', '−', function () { tapBarLen(-1); }, { 'aria-label': 'Make bar ' + (T.sel + 1) + ' shorter' }),
        h('span', { text: 'Bar ' + (T.sel + 1) + ': ' + W.lenLabel(T.lens[T.sel], tapTi().time) }), btn('tb', '+', function () { tapBarLen(1); }, { 'aria-label': 'Make bar ' + (T.sel + 1) + ' longer' })) : null,
      btn('tb', 'Set tap timing', calSheet),
      !T.running && inSel().length ? btn('tb', 'Clear bar ' + (T.sel + 1), function () {
        var gone = inSel(); tapRemember(); T.list = T.list.filter(function (x) { return gone.indexOf(x) < 0; }); T.dirty = true; saveDraft(); paintTapGrid(); paintTapBar();
      }) : null);
  }
  function inSel() {
    var sb = tapLay().bars[ui.tap.sel];
    return sb ? ui.tap.list.filter(function (x) { return x.at >= sb.start && x.at < sb.start + sb.units; }) : [];
  }
  function tapMessage() {
    var T = ui.tap, el = main.querySelector('.tapmsg'); if (!el) return;
    var msg;
    if (T.running && T.mode === 'click') msg = T.count ? 'Count-in: ' + T.count : 'Tap the pad when the chord changes.';
    else if (T.running && T.from == null) msg = 'Listen. Tap Bar 1 when the ' + T.name + ' starts.';
    else if (T.running) msg = T.list.length ? 'It loops. Tap again to replace a chord.' : 'Tap the pad when the chord changes.';
    else if (useClick()) msg = 'No video here, so a click plays. Press Start.';
    else if (sectionStart() == null) msg = 'Press Start, then tap Bar 1 when the ' + T.name + ' starts.';
    else msg = 'Press Start. The ' + T.name + ' loops from ' + WS.fmtTime(sectionStart()) + '.';
    el.textContent = msg;
  }
  function tapView() {
    if (!ui.tap) {
      var ch = tapChoices(), drafts = loadDrafts();
      pickSection(ch.filter(function (o) { return drafts[o.name]; })[0] || (C.chords ? ch[0] : ch.filter(function (o) { return o.name === 'Verse'; })[0] || ch[0]));
    }
    var T = ui.tap;
    var pads = W.padsFor(C.key);
    return h('div', { class: 'tapview' },
      h('div', { class: 'tapsecs', role: 'group', 'aria-label': 'Section' }, tapChoices().map(function (o) {
        return btn('sec k-' + o.kind + (o.name === T.name ? ' on' : ''), o.name, function () { pickSection(o); draw(); }, { 'aria-pressed': o.name === T.name ? 'true' : 'false' });
      })),
      h('div', { class: 'tapmsg', 'aria-live': 'polite' }),
      h('div', { class: 'tapbar2' }), h('div', { class: 'tapgrid' }),
      h('div', { class: 'tapbar' }),
      h('div', { class: 'pads tap' }, pads.map(function (p, i) {
        var el = h('button', { type: 'button', class: 'pad' + (i < 4 ? ' ink' : '') }, h('span', { class: 'n', text: p.label }), h('span', { class: 'c', text: p.name }));
        el.addEventListener('pointerdown', function (e) { e.preventDefault(); flash(el); padTap(p, e); });
        el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); padTap(p, e); } });
        return el;
      })));
  }
  function tapTick() {
    var T = ui.tap, ti = tapTi(), u = us(), lay = tapLay(), len = lay.total, pos, k;
    if (T.mode === 'click') {
      var eu = u / T.speed, now = clickNow();
      pos = (now - T.t0) / eu;
      while (T.sched < pos + 0.6) {
        k = T.sched;
        // count-in is one bar of the song's time, then every bar has its own beats
        var bar = k < 0 ? { start: -ti.units, bu: ti.bu } : lay.bars[W.barAtUnit(lay.bars, k % len)];
        var off = k < 0 ? k + ti.units : (k % len) - bar.start;
        if (off % bar.bu === 0) Synth.click(off === 0, T.t0 + k * eu);
        if (k >= 0) {
          var m = k % len, ps = Math.floor(k / len), ev = T.list.filter(function (x) { return x.at === m; })[0];
          if (ev && ev.pass !== ps) Synth.chord(Synth.chordMidis(ev.sym, 48));
        }
        T.sched++;
      }
      var count = pos < 0 ? Math.ceil(-pos / ti.bu) : 0;
      if (count !== T.count) { T.count = count; tapMessage(); }
    } else {
      if (!ready()) { T.running = false; draw(); return; }
      if (T.from == null) return;
      pos = (ui.player.time() - T.from) / u;
      if (pos >= len && ui.player.playing()) { T.pass++; ui.player.seek(T.from); pos = 0; }
    }
    var beat = -1;
    if (pos >= 0) lay.beats.forEach(function (at, i) { if (pos % len >= at) beat = i; });
    if (beat !== T.beat) {
      T.beat = beat;
      var bars = WS.$$('.tbar', main);
      var first = 0;
      bars.forEach(function (b, bi) {
        var n = lay.bars[bi].beats, from = first;
        first += n;
        b.classList.toggle('cur', beat >= from && beat < from + n);
        WS.$$('.beats i', b).forEach(function (q, qi) { q.classList.toggle('on', beat === from + qi); });
      });
    }
  }

  /* ---------- loop step ---------- */
  function recKey() { return C.marks._rk || ((C.src === 'web' || C.src === 'book') ? C.song.key : ''); }
  function loopBlock() {
    var bl = W.blocks(C.sheet);
    var parts = (C.item && C.item.st && C.item.st.parts) || [];
    var b = bl.filter(function (x) { return x.key === ui.loopKey; })[0] || bl.filter(function (x) { return parts.indexOf(x.key) < 0; })[0] || bl[0];
    if (b) ui.loopKey = b.key;
    return b;
  }
  function sectionLen(b) {
    var rs = W.resolveBars(C.sheet), t = 0;
    if (!C.bpm) return 0;
    for (var i = b.from; i <= b.to; i++) t += rs[i].units * W.unitSec(C.bpm, rs[i].mbu);
    return t;
  }
  // {start, end} in seconds from the saved section times; either can be null
  function loopRange() {
    if (!C.sheet) return null;
    var b = loopBlock(); if (!b) return null;
    var start = C.marks[b.name], end = (C.marks._end || {})[b.name];
    if (typeof start !== 'number') return { b: b, start: null, end: null };
    if (!(end > start)) {
      var len = sectionLen(b), next = null;
      Object.keys(C.marks).forEach(function (k) { var t = C.marks[k]; if (k.charAt(0) !== '_' && typeof t === 'number' && t > start + 2 && (next == null || t < next)) next = t; });
      end = next != null && (!len || next - start <= len * 1.6) ? next : null;
    }
    return { b: b, start: start, end: end };
  }
  function markTime(which) {
    if (!ready()) { toast('This needs the video or the audio.'); return; }
    if (!ui.player.playing()) { toast('Play it, then tap right as the part ' + (which === 'start' ? 'starts.' : 'ends.')); return; }
    var b = loopBlock(), patch = W.markPatch(C.marks, b.name, which, ui.player.time(), markLag(), ui.player.rate);
    if (which === 'start') { var e0 = Object.assign({}, C.marks._end); delete e0[b.name]; patch._end = Object.keys(e0).length ? e0 : undefined; }
    else if (!(patch._end[b.name] > C.marks[b.name])) { toast('The end has to be after the start.'); return; }
    WS.setMarks(songId, patch); fresh(); ui.loops = 0; draw();
  }
  function gotPart() {
    fresh();
    if (!C.item) { toast('Progress is kept when you open the song from a set.'); return; }
    var bl = W.blocks(C.sheet), parts = ((C.item.st && C.item.st.parts) || []).slice(), k = loopBlock().key;
    if (parts.indexOf(k) < 0) parts.push(k);
    setSt('parts', parts);
    var left = bl.filter(function (b) { return parts.indexOf(b.key) < 0; });
    if (!left.length) { setSt('loop', true); toast('Every part is done.'); } else { ui.loopKey = left[0].key; ui.loops = 0; }
    draw();
  }
  function transposeCard() {
    var rk = recKey(), semis = rk ? W.keyboardTranspose(rk, C.key) : 0;
    var sel = WS.keySelect(rk, function (val) { WS.setMarks(songId, { _rk: val || undefined }); fresh(); draw(); }, true);
    sel.setAttribute('aria-label', 'Key of the recording');
    var txt = !rk ? 'Choose the key the video is in, to get your keyboard transpose.'
      : semis === 0 ? 'No transpose needed. The video is in ' + W.prettyChord(rk) + '.'
        : 'Set your keyboard\'s transpose to ' + (semis > 0 ? '+' : '−') + Math.abs(semis) + '. The video is in ' + W.prettyChord(rk) + ', and you play it in ' + W.prettyChord(C.key) + ' like on ' + (C.set ? WS.weekday(C.set) : 'the day') + '.';
    return h('section', { class: 'card2 transpose' }, rk && semis ? h('div', { class: 'n', text: (semis > 0 ? '+' : '−') + Math.abs(semis) }) : null,
      h('div', null, h('p', { text: txt }), h('label', { class: 'rk' }, h('span', { text: 'Video key' }), sel)));
  }
  function loopMain() {
    var shown = shownSheet(), rs = W.resolveBars(shown), b = loopBlock();
    var parts = (C.item && C.item.st && C.item.st.parts) || [];
    var r = loopRange(), pr = window.innerWidth >= 700 ? 4 : 3;
    var bars = h('div', { class: 'loopbars', style: { gridTemplateColumns: 'repeat(' + pr + ', minmax(0, 1fr))' } });
    for (var i = b.from; i <= b.to; i++) add(bars, WS.barEl(rs[i], {}));
    bars.style.setProperty('--rows', Math.ceil((b.to - b.from + 1) / pr)); // for the taller bars on iPad
    var marks = h('div', { class: 'ops' });
    if (ready()) {
      if (r.start == null) add(marks, btn('strong', 'Tap when this section starts', function () { markTime('start'); }));
      else {
        add(marks, h('span', { text: 'Loop ' + WS.fmtTime(r.start) + (r.end ? ' to ' + WS.fmtTime(r.end) : '') }));
        if (!r.end) add(marks, btn('strong', 'Tap when it ends', function () { markTime('end'); }));
        add(marks, btn('', 'Set start again', function () { markTime('start'); }), r.end ? btn('', 'Set end again', function () { markTime('end'); }) : null);
      }
    } else add(marks, h('span', { text: 'Looping needs the video or the audio.' }));
    return [transposeCard(),
      h('div', { class: 'secchips', role: 'group', 'aria-label': 'Section' }, W.blocks(C.sheet).map(function (x) {
        return btn('sec k-' + x.kind + (x.key === b.key ? ' on' : ''), x.name + (parts.indexOf(x.key) >= 0 ? ' ✓' : ''), function () { ui.loopKey = x.key; ui.loops = 0; if (ready()) ui.player.pause(); draw(); }, { 'aria-pressed': x.key === b.key ? 'true' : 'false' });
      })),
      h('div', { class: 'small', text: (C.sheet.time || '4/4') + (C.bpm ? ', ' + C.bpm + ' BPM' : '') }), bars, marks];
  }
  function loopSide() {
    return [h('div', { class: 'speed' }, h('div', null, h('div', { class: 'big', text: Math.round(rateNow() * 100) + '%' }),
      h('button', { type: 'button', class: 'link', 'aria-pressed': ui.ramp ? 'true' : 'false', text: ui.ramp ? '5% faster every round: on' : '5% faster every round: off', onclick: function () { ui.ramp = !ui.ramp; WS.lsSet('ws-pr-ramp', ui.ramp); drawPanels(); } })),
    h('div', { class: 'row' }, btn('sq', '−', function () { setSpeed(nextRate(-1)); }, { 'aria-label': 'Slower' }), btn('sq', '+', function () { setSpeed(nextRate(1)); }, { 'aria-label': 'Faster' }))),
    btn('big-btn', 'I\'ve got this part', gotPart),
    C.item && C.item.st && C.item.st.loop ? h('p', { class: 'small', text: 'Loop is done for this song.' }) : null];
  }
  function loopTick() {
    if (!ready() || !ui.player.playing()) return;
    var r = loopRange(); if (!r || r.start == null) return;
    var t = ui.player.time();
    if (r.end && t >= r.end - 0.05) {
      ui.loops++;
      if (ui.ramp && ui.speed < 1) { ui.speed = Math.min(1, Math.round((ui.speed + 0.05) * 100) / 100); ui.player.setRate(ui.speed); drawTransport(); drawSide(); }
      ui.player.seek(r.start); t = r.start;
    }
    var end = r.end || r.start + sectionLen(r.b), els = WS.$$('.loopbars .bar', main);
    // bars take their real share of the section, so an odd bar moves on sooner
    var rs = W.resolveBars(C.sheet).slice(r.b.from, r.b.to + 1), secs = rs.map(function (x) { return x.units / x.mbu; });
    var all = secs.reduce(function (a, x) { return a + x; }, 0), k = -1, acc = 0;
    var at = end > r.start ? (t - r.start) / (end - r.start) * all : -1;
    if (at >= 0 && at < all) for (k = 0; k < secs.length - 1; k++) { acc += secs[k]; if (at < acc - 1e-9) break; }
    els.forEach(function (el, i) { el.classList.toggle('cur', i === k); });
  }

  /* ---------- run step ---------- */
  function runMain() {
    var arr = W.arrange(C.sheet, C.marks, C.item);
    var low = shownSheet(C.key), high = C.item && C.item.to ? shownSheet(C.item.to) : null;
    var list = h('div', { class: 'blocks run' });
    arr.entries.forEach(function (e, i) {
      var sh = e.lifted && high ? high : low;
      var el = WS.blockEl(sh, W.resolveBars(sh), e.block, { perRow: perRow() });
      el.setAttribute('data-entry', i);
      if (e.up) add(list, h('div', { class: 'liftline', html: WS.ARROW + '<span>Up to ' + WS.esc(W.prettyChord(C.item.to)) + '</span>' }));
      add(list, el);
    });
    return [mapStrip(arr, function (i) {
      var els = WS.$$('.blk', main); if (els[i]) els[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      WS.$$('.map .chip-m', main).forEach(function (c, j) { c.classList.toggle('cur', i === j); });
    }, -1), list];
  }
  function runSide() {
    return [h('section', { class: 'card2' }, h('h2', { text: 'Run it once' }), h('p', { text: 'Play from the top and follow the chart in the order of the map. Tap Ready when it feels good.' })),
      ready() ? btn('soft-btn', 'Play from the top', function () { ui.player.seek(0); ui.speed = 1; ui.player.setRate(1); Synth.unlock(); ui.player.play(); drawTransport(); }) : null,
      btn('big-btn yellow', C.item && C.item.st && C.item.st.run ? 'Ready ✓' : 'Ready', function () {
        if (!C.item) { toast('Progress is kept when you open the song from a set.'); return; }
        setSt('run', true); draw(); toast('Marked ready.');
      })];
  }

  /* ---------- panels ---------- */
  function blank() {
    if (WS.sheetPending(songId)) {
      return h('section', { class: 'card2' }, h('h2', { text: 'Charts are still loading' }), h('p', { text: 'This device has not read your charts from the Sheet yet. Connect to the internet and load them.' }),
        btn('soft-btn', 'Load now', function () { WS.syncAll().then(function () { if (ui.dead) return; fresh(); draw(); if (WS.sheetPending(songId)) toast(WS.syncPill().txt); }); }));
    }
    return h('section', { class: 'card2' }, h('h2', { text: 'No chart yet' }), h('p', { text: 'Tap the chords in by ear while the song plays.' }),
      btn('big-btn yellow', 'Tap it in', function () { v.tap = true; draw(); }), btn('soft-btn', 'Type it on the full sheet', function () { WS.go({ k: 'song', id: songId, mode: 'transcribe' }); }));
  }
  function drawMain() {
    var top = main.scrollTop;
    WS.clear(main);
    if (WS.sheetPending(songId)) add(main, blank());
    else if (v.tap) { add(main, tapView()); paintTapGrid(); paintTapBar(); tapMessage(); }
    else if (!C.chords) add(main, blank());
    else if (v.step === 1) {
      add(main, chartMap(), chartBlocks(), btn('link addsec', 'Add a section', function () { sectionSheet(null); }));
      var bar = ui.hit ? hitPanel() : padBar();
      if (bar) add(main, bar);
      if (ui.hit) paintHit();
    } else if (v.step === 2) add(main, loopMain());
    else add(main, runMain());
    main.scrollTop = top;
  }
  function drawSide() {
    WS.clear(side);
    if (v.tap) { add(side, btn('soft-btn', 'Done tapping', function () { stopTap(); v.tap = false; ui.tap = null; draw(); })); return; }
    if (!C.chords || WS.sheetPending(songId)) return;
    if (v.step === 1) {
      var done = WS.chartDone(C);
      add(side, sourceCard(),
        h('section', { class: 'card2' }, h('h2', { text: 'Band hits' }), h('p', { text: 'Tap the rhythm while the song plays. It becomes notation on that bar only.' }), btn('soft-btn', 'Tap a hit', startHit)),
        h('div', { class: 'row' }, btn('soft-btn grow', 'Tap in a section', function () { v.tap = true; ui.tap = null; ui.sel = null; ui.hit = null; draw(); }), btn('soft-btn grow', 'Undo', undo)),
        btn('soft-btn', 'Full sheet', function () { WS.go({ k: 'song', id: songId, mode: 'transcribe', setId: v.setId, idx: v.idx }); }),
        btn('big-btn yellow', done ? 'Checked ✓' : 'Chords are right', confirmChart));
    } else if (v.step === 2) add(side, loopSide());
    else add(side, runSide());
  }
  function drawPanels() { drawMain(); drawSide(); WS.fitChords(main); }
  function draw() {
    if (ui.dead) return;
    fresh();
    if (!C.song) { WS.back(); return; }
    if (!C.chords && v.step !== 1 && !v.tap) v.step = 1;
    root.className = 'learn step-' + v.step + (v.tap ? ' tapping' : '') + (ui.sel || ui.hit ? ' selecting' : '');
    drawHead(); drawTransport(); drawPanels();
  }

  /* ---------- clock, events ---------- */
  var timer = setInterval(function () {
    if (ui.tap && ui.tap.running) tapTick();
    else if (ui.hit && ui.hit.running) hitTick();
    else if (v.step === 2 && !v.tap) loopTick();
  }, 40);
  function onData() {
    if (ui.dead) return;
    // never pull the chart out from under a running tap
    if ((ui.tap && ui.tap.running) || (ui.hit && ui.hit.running)) return;
    var ae = document.activeElement;
    if (ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName) && root.contains(ae)) return;
    fresh(); if (!C.song) return;
    // the chart arrived from the Sheet after this screen opened
    if (waiting && C.sheet) { waiting = false; if (WS.hasGuide(songId)) { WS.replaceTop(v); return; } }
    if (ui.playerSig) mountPlayer();
    var was = main.textContent + side.textContent;
    drawHead(); drawPanels();
    if (was !== main.textContent + side.textContent) WS.fitChords(main);
  }
  var off = WS.on('data', onData), off2 = WS.on('audio', onData), off3 = WS.on('resize', function () { drawPanels(); });
  WS.onLeave(function () {
    stopTap(); if (calStop) calStop(); ui.dead = true; clearInterval(timer); off(); off2(); off3();
    destroyPlayer();
  });

  draw();
  setTimeout(function () {
    if (ui.dead) return;
    A.init().then(function () { if (!ui.dead) mountPlayer(); });
    WS.fitChords(main);
  }, 0);
  root.__learn = ui;
  return root;
};
})();
