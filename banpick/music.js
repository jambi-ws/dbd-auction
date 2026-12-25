// 벤픽 방송 화면의 라운드별 음악. music/round1.mp3, round2.mp3, round3.mp3 를 반복 재생합니다.
// 곡을 바꾸려면 같은 이름의 mp3로 덮어쓰면 됩니다.
window.BPMusic = function () {
  var GAIN = { 1: .84, 2: 1, 3: 1 };       // 곡마다 다른 원래 소리 크기를 비슷하게 맞춤 (0~1)
  var FADE = 1000;                         // 켜고 끄고 바꿀 때 소리가 커지고 작아지는 시간 (1000 = 1초)
  var obs = window.obsstudio, tracks = {}, want = 0, on = false, vol = 0, seen = false, last = performance.now();
  // OBS 에서는 이 화면이 방송에 나가는 동안만 재생. 일반 브라우저에서는 소리가 겹치지 않게 화면을 클릭해야 재생
  var live = !!obs && document.visibilityState !== 'hidden';

  function track(r) {
    if (!tracks[r]) {
      var a = new Audio('music/round' + r + '.mp3');
      a.loop = true; a.preload = 'auto'; a.volume = 0;
      tracks[r] = { a: a, level: 0, retry: 0 };
    }
    return tracks[r];
  }
  function rewind(a) { try { a.currentTime = 0; } catch (e) {} }
  function tick() {
    var now = performance.now(), step = (now - last) / FADE;
    last = now;
    if (want && on && live) track(want);
    Object.keys(tracks).forEach(function (r) {
      var t = tracks[r], play = on && live && +r === want;
      if (play && t.a.paused && now > t.retry) {
        t.retry = now + 3000;              // 불러오지 못했으면 3초 뒤 다시 시도
        if (t.a.error) t.a.load();
        var p = t.a.play();
        if (p) p.catch(function () {});
      }
      if (!play && !t.level && t.a.paused) return;
      t.level = Math.max(0, Math.min(1, t.level + (play ? (t.a.paused ? 0 : step) : -step)));
      t.a.volume = t.level * GAIN[r] * vol;
      if (!play && !t.level) { t.a.pause(); rewind(t.a); t.retry = 0; }   // 다음에는 처음부터
    });
  }
  function setLive(v) {
    if (v && !seen && tracks[want]) rewind(tracks[want].a);   // 처음 방송에 나갈 때도 곡의 처음부터
    seen = true; live = v; tick();
  }
  if (obs) {
    window.addEventListener('obsSourceActiveChanged', function (e) { setLive(!!(e.detail && e.detail.active)); });
    window.addEventListener('obsSourceVisibleChanged', function (e) { if (e.detail && e.detail.visible === false) setLive(false); });
  } else document.addEventListener('click', function () { live = true; tick(); });
  setInterval(tick, 50);

  // round: 지금 경기의 라운드, m: 관리자가 저장한 { off, vol }
  return function (round, m) {
    m = m || {};
    want = round; on = !m.off; vol = BP.musicVol(m) / 100;
    tick();
  };
};
