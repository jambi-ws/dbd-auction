// 맵 룰렛 방송 화면의 배경음악. music/roulette.mp3 를 반복 재생합니다.
// 곡을 바꾸려면 같은 이름의 mp3로 덮어쓰면 됩니다.
window.MRMusic = function () {
  var FADE = 1000;                         // 켜고 끌 때 소리가 커지고 작아지는 시간 (1000 = 1초)
  var obs = window.obsstudio, a = null, on = false, vol = 0, level = 0, retry = 0, seen = false, last = performance.now();
  // OBS 에서는 이 화면이 방송에 나가는 동안만 재생. 일반 브라우저에서는 소리가 겹치지 않게 화면을 클릭해야 재생
  var live = !!obs && document.visibilityState !== 'hidden';

  function rewind() { try { a.currentTime = 0; } catch (e) {} }
  function tick() {
    var now = performance.now(), step = (now - last) / FADE, play = on && live;
    last = now;
    if (!a) {
      if (!play) return;
      a = new Audio('music/roulette.mp3');
      a.loop = true; a.preload = 'auto'; a.volume = 0;
    }
    if (play && a.paused && now > retry) {
      retry = now + 3000;                  // 불러오지 못했으면 3초 뒤 다시 시도
      if (a.error) a.load();
      var p = a.play();
      if (p) p.catch(function () {});
    }
    if (!play && !level && a.paused) return;
    level = Math.max(0, Math.min(1, level + (play ? (a.paused ? 0 : step) : -step)));
    a.volume = level * vol;
    if (!play && !level) { a.pause(); rewind(); retry = 0; }   // 다음에는 처음부터
  }
  function setLive(v) {
    if (v && !seen && a) rewind();         // 처음 방송에 나갈 때도 곡의 처음부터
    seen = true; live = v; tick();
  }
  if (obs) {
    window.addEventListener('obsSourceActiveChanged', function (e) { setLive(!!(e.detail && e.detail.active)); });
    window.addEventListener('obsSourceVisibleChanged', function (e) { if (e.detail && e.detail.visible === false) setLive(false); });
  } else document.addEventListener('click', function () { live = true; tick(); });
  setInterval(tick, 50);

  // m: 관리자가 저장한 { off, vol }
  return function (m) { on = !(m && m.off); vol = MR.musicVol(m) / 100; tick(); };
};
