/* Worship players for the Learn screen: the YouTube IFrame player and the downloaded audio file, same interface.
   The YouTube script is loaded only here, only when a video is shown, and is never cached by the service worker. */
(function () {
'use strict';
var WS = window.WS, W = window.WCore;
var h = WS.h;
var apiP = null;

function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (apiP) return apiP;
  apiP = new Promise(function (res, rej) {
    if (navigator.onLine === false) { rej(new Error('offline')); return; }
    var tag = document.createElement('script'), timer = setTimeout(fail, 12000);
    function fail() { clearTimeout(timer); tag.remove(); rej(new Error('load')); }
    window.onYouTubeIframeAPIReady = function () { clearTimeout(timer); res(); };
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = fail;
    document.head.appendChild(tag);
  });
  apiP.catch(function () { apiP = null; });
  return apiP;
}

var ERRORS = {
  101: 'This video can\'t play inside the app. Open it in YouTube.',
  150: 'This video can\'t play inside the app. Open it in YouTube.',
  100: 'This video was removed or is private. Open it in YouTube to check, or paste another link.',
  2: 'This link does not point to a video. Paste the link again.',
  5: 'The player could not play this video here. Open it in YouTube.'
};

/* on(ev): 'ready', 'state', 'error' (with p.error) */
WS.videoPlayer = function (host, videoId, on) {
  var yt = null, timer = null, dead = false, lastT = 0, lastAt = 0, shown = 0;
  // hold: after a seek or while buffering the clock stands still until the video really moves again
  var hold = null;
  var p = { kind: 'video', ready: false, error: '', rate: 1 };
  var slot = h('div');
  host.appendChild(slot);
  function fail(msg) { p.error = msg; p.ready = false; on('error'); }
  function state() { return yt && yt.getPlayerState ? yt.getPlayerState() : -1; }
  function holdClock(target) { hold = { target: target, ref: null, since: performance.now() }; }
  function poll() {
    if (!yt || !yt.getCurrentTime) return;
    var t = yt.getCurrentTime() || 0, now = performance.now();
    if (state() === 3 && !hold) holdClock(null);
    if (hold) {
      // just after a seek the player can still report the old place
      if (hold.target != null && Math.abs(t - hold.target) > 1.5 && now - hold.since < 3000) return;
      if (hold.ref == null || state() !== 1 || t <= hold.ref) { hold.ref = t; lastT = t; lastAt = now; return; }
      hold = null;
    }
    if (t !== lastT) { lastT = t; lastAt = now; }
  }
  loadApi().then(function () {
    if (dead) return;
    yt = new window.YT.Player(slot, {
      videoId: videoId, width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, controls: 1 },
      events: {
        onReady: function () { if (dead) return; p.ready = true; timer = setInterval(poll, 50); on('ready'); },
        onStateChange: function () { if (dead) return; var s = state(); if (s === 3 || s === 1) { if (!hold) holdClock(null); else hold.ref = null; } poll(); lastAt = performance.now(); on('state'); },
        onError: function (e) { if (dead) return; fail(ERRORS[e && e.data] || 'The video could not play (YouTube error ' + (e && e.data) + ').'); }
      }
    });
  }).catch(function (e) {
    if (dead) return;
    fail(e && e.message === 'offline' ? 'No internet, so the video can\'t load. The chart and the click still work.' : 'YouTube could not load. Check the internet and try again. The chart and the click still work.');
  });
  p.playing = function () { return !!(p.ready && yt.getPlayerState && (yt.getPlayerState() === 1 || yt.getPlayerState() === 3)); };
  p.play = function () { if (p.ready) yt.playVideo(); };
  p.pause = function () { if (p.ready) yt.pauseVideo(); };
  // media seconds, interpolated between the player's coarse updates
  p.time = function () {
    if (!p.ready) return 0;
    poll();
    if (state() !== 1 || hold || !lastAt) return (shown = lastT);
    var est = lastT + Math.min(0.5, (performance.now() - lastAt) / 1000) * p.rate;
    // a new coarse value can be a little behind the guess: wait for it instead of stepping back
    if (shown > est && shown - est < 0.35) return shown;
    return (shown = est);
  };
  p.duration = function () { return p.ready && yt.getDuration ? yt.getDuration() || 0 : 0; };
  p.seek = function (t) { if (!p.ready) return; t = Math.max(0, t); yt.seekTo(t, true); holdClock(t); lastT = shown = t; lastAt = performance.now(); };
  p.rates = function () { var r = p.ready && yt.getAvailablePlaybackRates && yt.getAvailablePlaybackRates(); return r && r.length ? r : [1]; };
  p.setRate = function (target) { p.rate = W.snapRate(p.rates(), target); if (p.ready) yt.setPlaybackRate(p.rate); return p.rate; };
  p.destroy = function () {
    dead = true; clearInterval(timer);
    if (yt && yt.destroy) { try { yt.destroy(); } catch (e) { /* already gone */ } }
    yt = null; p.ready = false; WS.clear(host);
  };
  return p;
};

WS.audioPlayer = function (host, url, on) {
  var el = new Audio(url);
  var p = { kind: 'audio', ready: false, error: '', rate: 1 };
  el.preload = 'auto'; el.controls = true; el.setAttribute('playsinline', '');
  try { el.preservesPitch = true; el.webkitPreservesPitch = true; } catch (e) { /* ignore */ }
  el.addEventListener('loadedmetadata', function () { p.ready = true; el.playbackRate = p.rate; on('ready'); });
  el.addEventListener('play', function () { on('state'); });
  el.addEventListener('pause', function () { on('state'); });
  el.addEventListener('error', function () { if (!el.getAttribute('src')) return; p.error = 'This audio could not be played. Download it again.'; on('error'); });
  host.appendChild(el);
  p.playing = function () { return !el.paused; };
  p.play = function () { var r = el.play(); if (r && r.catch) r.catch(function () { WS.toast('The audio could not start. Tap play again.'); }); };
  p.pause = function () { el.pause(); };
  p.time = function () { return el.currentTime || 0; };
  p.duration = function () { return el.duration || 0; };
  p.seek = function (t) { el.currentTime = Math.max(0, t); };
  p.rates = function () { return [0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1]; };
  p.setRate = function (target) { p.rate = W.snapRate(p.rates(), target); el.playbackRate = p.rate; return p.rate; };
  p.destroy = function () { el.pause(); el.removeAttribute('src'); try { el.load(); } catch (e) { /* ignore */ } WS.clear(host); };
  return p;
};
})();
