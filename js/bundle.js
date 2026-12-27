/* Add songs from a .worship file: charts and recordings in one file, no Sheet or Drive needed. */
(function () {
'use strict';
var WS = window.WS, W = window.WCore;
var h = WS.h, S = WS.S;

function hash(s) { var n = 5381; for (var i = 0; i < s.length; i++) n = (n * 33 ^ s.charCodeAt(i)) >>> 0; return n.toString(36) + '.' + s.length; }
function why(e) { return (e && e.message) || 'It could not be saved on this device.'; }

// The library row for a song of the file: same id, else a clearly matching title.
function findSong(f) {
  return WS.songById(f.id) || W.matchSong(f.title, WS.live(S.songs).filter(function (s) { return !/conflict copy/i.test(s.title); }));
}

function addChart(f) {
  var found = findSong(f), song = found ? Object.assign({}, found) : WS.newSongRow({ id: f.id, title: f.title, artist: f.artist || '' });
  var json = JSON.stringify(f.sheet), sig = hash(json), had = S.sheets[song.id], changed = false;
  var seen = S.meta.imp = S.meta.imp || {}, newChart = false;
  // the same chart imported here before is left alone, so later edits to it survive
  if (!had || (seen[song.id] !== sig && JSON.stringify(had.j) !== json)) { WS.saveSheet(song.id, JSON.parse(json), { imported: true }); changed = newChart = true; }
  seen[song.id] = sig;
  ['key', 'bpm', 'time'].forEach(function (k) { if (f[k]) song[k] = String(f[k]); });
  if (!song.artist && f.artist) song.artist = f.artist;
  if (/^Web draft/i.test(song.notes || '')) song.notes = 'Chart made from the recording.';
  var marks = WS.marksOf(song);
  // a new chart is not checked until AJ has listened to it, unless the file says it is ready
  if (f.ready) { marks._src = 'checked'; marks._ok = true; }
  else if (newChart) { marks._src = 'rec'; delete marks._ok; }
  delete marks._map;
  song.marks = JSON.stringify(marks);
  if (!found || Object.keys(song).some(function (k) { return String(song[k]) !== String(found[k]); })) { WS.commitSong(song); changed = true; }
  if (f.ready && markReady(song.id)) changed = true;
  return { id: song.id, title: song.title, isNew: !found, changed: changed };
}

// every service from today on shows the song as ready; keys and notes of the set stay as they are
function markReady(songId) {
  var today = W.todayISO(), any = false;
  WS.live(S.sets).forEach(function (set) {
    if (!set.date || set.date < today) return;
    var items = WS.itemsOf(set), changed = false;
    items.forEach(function (it) {
      if (it.t !== 'song' || it.song !== songId) return;
      var st = it.st || {};
      if (st.chart && st.loop && st.run) return;
      it.st = Object.assign({}, st, { chart: true, loop: true, run: true });
      changed = true;
    });
    if (changed) { WS.commitSet(set, items); any = true; }
  });
  return any;
}

// 'added' | 'here' (this very file is already saved) | 'kept' (a Drive recording is on the device)
function addAudio(songId, a, blob) {
  var A = WS.Audio, id = 'dev:' + songId;
  return A.init().then(function () {
    var song = WS.songById(songId);
    if (song.audio && !A.isLocal(song.audio) && A.has(song.audio)) return 'kept';
    var m = A.meta[id], here = m && m.done && m.size === a.len && m.name === a.name;
    return (here ? Promise.resolve('here') : A.addLocal(id, new File([blob], a.name, { type: a.mime || 'audio/mp4' })).then(function () { return 'added'; })).then(function (res) {
      var now = Object.assign({}, WS.songById(songId)); // a sync may have replaced the row meanwhile
      if (now.audio !== id || now.audioName !== a.name || now.grid) {
        var marks = WS.marksOf(now);
        delete marks._rk; // that was the key of the recording it replaces
        now.marks = JSON.stringify(marks); now.audio = id; now.audioName = a.name; now.grid = '';
        WS.commitSong(now);
      }
      return res;
    });
  });
}

// Read the Sheet first when we can, so the file is added on top of what is really there. Never waits long.
function freshen() {
  if (!S.conn || WS.HASH.share || navigator.onLine === false) return Promise.resolve();
  return Promise.race([WS.syncAll(), new Promise(function (ok) { setTimeout(ok, 8000); })]);
}

WS.importBundle = function (file, onProgress) {
  var say = onProgress || function () {};
  say('Opening the file…');
  return file.arrayBuffer().catch(function () { throw { message: 'The file could not be opened. Pick it again.' }; }).then(function (buf) {
    var b = W.parseBundle(buf);
    return freshen().then(function () {
      say('Adding the charts…');
      var list = b.header.songs.map(function (f) {
        var r;
        try { r = addChart(f); } catch (e) { console.error(e); r = { title: f.title, failed: why(e) }; }
        r.file = f;
        return r;
      });
      WS.emit('data');
      var withAudio = list.filter(function (r) { return !r.failed && r.file.audio; });
      return withAudio.reduce(function (p, r, i) {
        return p.then(function () {
          say('Saving recording ' + (i + 1) + ' of ' + withAudio.length + '…');
          var a = r.file.audio;
          return addAudio(r.id, a, file.slice(b.audioStart + a.off, b.audioStart + a.off + a.len))
            .then(function (res) { r.audio = res; }, function (e) { r.audioError = why(e); });
        });
      }, Promise.resolve()).then(function () { WS.emit('data'); return list; });
    });
  });
};

function line(r) {
  if (r.failed) return r.title + ': not added. ' + r.failed;
  var t;
  if (r.audioError) t = 'chart ' + (r.changed ? 'added' : 'already here') + ', recording not saved. ' + r.audioError;
  else if (r.audio === 'added') t = r.changed ? 'chart and recording added' : 'recording added';
  else if (r.audio === 'kept') t = (r.changed ? 'chart added' : 'chart already here') + ', kept the recording already on this device';
  else t = r.changed ? 'chart added' : 'already up to date';
  return r.title + ': ' + t;
}

var busy = false;
function run(file) {
  busy = true;
  var msg = h('p', { class: 'note', role: 'status' }), out = h('div', { class: 'bundle-out' });
  var done = h('button', { type: 'button', class: 'btn pri block', text: 'Done', onclick: function () { s.close(); WS.setTab('sets'); } });
  done.style.display = 'none'; // .btn sets display, so the hidden attribute is not enough
  var s = WS.sheet([h('h3', { text: 'Add songs from a file' }), msg, out, done]);
  function finish() {
    busy = false; done.style.display = '';
    if (!s.bg.parentNode) document.body.appendChild(s.bg); // closed while working: still show the result
  }
  WS.importBundle(file, function (t) { msg.textContent = t; }).then(function (list) {
    msg.textContent = 'Finished.';
    list.forEach(function (r) { out.appendChild(h('p', { text: line(r) })); });
    finish();
  }).catch(function (e) {
    console.warn(e);
    msg.textContent = why(e);
    finish();
  });
}

WS.pickBundle = function () {
  if (busy) { WS.toast('Songs are still being added.'); return; }
  var old = document.getElementById('bundle-file');
  if (old) old.remove();
  // no accept filter: iPad greys out file types it does not know
  var input = h('input', { type: 'file', id: 'bundle-file' });
  input.style.display = 'none';
  input.addEventListener('change', function () { var f = input.files && input.files[0]; input.remove(); if (f) run(f); });
  document.body.appendChild(input);
  input.click();
};
})();
