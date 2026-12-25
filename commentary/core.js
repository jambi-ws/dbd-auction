// 데바데 라이벌스2 해설 화면 - 방송 화면(index.html)과 조종 화면(control.html)이 같이 쓰는 코드
//
// 저장 구조  rooms/cmt_<키> : { step: 0~4, music: { off, vol }, obs: { <접속>: { air, play, err } } }
//   step 은 지금 보이는 단계, obs 는 OBS 에 띄운 방송 화면이 스스로 알리는 상태
(function () {
  // page: 배경이 되는 그림 번호, guests: 그 위에 겹쳐 보이는 그림 수(2번, 3번 순서)
  var STEPS = [
    { name: '시작 화면', page: 1, guests: 0 },
    { name: '달잠비 등장', page: 1, guests: 1 },
    { name: '채승준 등장', page: 1, guests: 2 },
    { name: '팀명', page: 4 },
    { name: '인터뷰', page: 5 }
  ];
  var DEFAULT_VOL = 50;

  function step(v) { v = Math.trunc(+v) || 0; return Math.max(0, Math.min(STEPS.length - 1, v)); }
  function vol(m) { var v = m && m.vol; return typeof v === 'number' ? Math.max(0, Math.min(100, v)) : DEFAULT_VOL; }
  function key() { var m = location.hash.match(/[#&]k=([0-9a-f]{30})(?:&|$)/); return m ? m[1] : null; }
  function load(src) {
    return new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { no(new Error('load ' + src)); };
      document.head.appendChild(s);
    });
  }
  function connect() {
    var base = 'https://www.gstatic.com/firebasejs/10.12.2/';
    return load(base + 'firebase-app-compat.js')
      .then(function () { return load(base + 'firebase-database-compat.js'); })
      .then(function () { firebase.initializeApp(window.FIREBASE_CONFIG); return firebase.database(); });
  }
  window.CM = { STEPS: STEPS, step: step, vol: vol, key: key, connect: connect };
})();
