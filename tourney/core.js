// 데바데 라이벌스2 대회 점수표 - 점수 계산과 저장
//
// 저장 구조
//   rooms/tsa_<조작용 키>  : { pub, team }     관리자 화면만 아는 주소
//   rooms/tsp_<점수 키>    : { games: { R1M1..R3M4: { gen, esc, hook, kill } }, scores: { t0..t3: { add } }, champ: 'auto' | 't0'..'t3', reveal: 우승 공개를 누른 시각,
//                                off: { total, champ, score } }
//     off 에 true 로 적힌 것만 꺼짐: total 트로피의 점수, champ 우승 노래, score 점수표 노래
//     games 의 숫자는 점수가 아니라 개수. add 는 추가 점수(감점은 음수)
//   rooms/tmi_<팀 정보 키> : { teams: { t0..t3: { name, members: { m0..m3: { name, img } } } }, matches: { R1M1..R3M4: { k, s } } }
//     matches(대진)는 벤픽 관리자가 쓰고 여기서는 읽기만 함. k = 살인마 팀, s = 생존자 팀
//     팀 정보는 벤픽 방송 화면(banpick)도 읽어 갑니다. 형식을 바꾸면 그쪽도 같이 바꿔야 합니다.
//     t0~t3 순서는 banpick/data.js 의 팀 순서와 같습니다.
(function (root) {
  var TEAMS = ['t0', 't1', 't2', 't3'], MEMBERS = ['m0', 'm1', 'm2', 'm3'];
  var DEFAULT_NAMES = {
    t0: '친해지길 바래',
    t1: '엄지공주와 난쟁이들',
    t2: '우냐야하',
    t3: '가끔씩 툭하고 한국어로 부끄러워하는 옆자리의 규리 군(양)'
  };
  // 대진을 따로 정하지 않았을 때 쓰는 기본 대진. banpick/data.js 와 같음 [경기, 살인마 팀, 생존자 팀]
  var DEFAULT_MATCHES = [
    ['R1M1', 't0', 't1'], ['R1M2', 't1', 't0'], ['R1M3', 't2', 't3'], ['R1M4', 't3', 't2'],
    ['R2M1', 't1', 't3'], ['R2M2', 't3', 't1'], ['R2M3', 't2', 't0'], ['R2M4', 't0', 't2'],
    ['R3M1', 't2', 't1'], ['R3M2', 't1', 't2'], ['R3M3', 't0', 't3'], ['R3M4', 't3', 't0']
  ];
  // 점수 규칙: pt = 1개당 점수, max = 한 경기 최대 개수, side = 점수를 얻는 쪽(s 생존자, k 살인마)
  var FIELDS = [
    { id: 'gen', name: '발전기', unit: '개', pt: 2, max: 5, side: 's' },
    { id: 'esc', name: '탈출', unit: '명', pt: 2, max: 4, side: 's' },
    { id: 'hook', name: '갈고리', unit: '회', pt: 1, max: 12, side: 'k' },
    { id: 'kill', name: '처치', unit: '명', pt: 1, max: 4, side: 'k' }
  ];
  var SURVIVORS = 4, ALL_KILL_BONUS = 2;   // 한 경기에서 4명을 모두 처치하면 처치 점수에 더함
  var MAX = 999;

  function matches(m) {
    return DEFAULT_MATCHES.map(function (d) {
      var v = (m && m[d[0]]) || {};
      return { id: d[0], k: TEAMS.indexOf(v.k) >= 0 ? v.k : d[1], s: TEAMS.indexOf(v.s) >= 0 ? v.s : d[2] };
    });
  }
  function field(f) { return FIELDS.filter(function (x) { return x.id === f; })[0]; }
  function count(g, f) { return Math.max(0, Math.min(field(f).max, Math.trunc(+(g && g[f])) || 0)); }
  function points(g, f) {
    var n = count(g, f);
    return n * field(f).pt + (f === 'kill' && n === SURVIVORS ? ALL_KILL_BONUS : 0);
  }
  function sidePoints(g, side) { return FIELDS.reduce(function (n, f) { return n + (f.side === side ? points(g, f.id) : 0); }, 0); }
  // 더 올릴 수 없으면 이유, 올릴 수 있으면 ''
  function blocked(g, f) {
    if (count(g, f) >= field(f).max) return '최대';
    if ((f === 'esc' || f === 'kill') && count(g, 'esc') + count(g, 'kill') >= SURVIVORS) return '탈출+처치 4명';
    return '';
  }

  // data = { score: 점수 방, matches: 대진 }
  function game(data, id) { return (data.score && data.score.games && data.score.games[id]) || {}; }
  function clampAdd(v) { return Math.max(-MAX, Math.min(MAX, Math.trunc(+v) || 0)); }
  function add(data, t) { var s = data.score && data.score.scores; return clampAdd(s && s[t] && s[t].add); }
  // 한 팀의 칸 점수: 그 팀이 해당 역할로 뛴 모든 경기의 합
  function val(data, t, f) {
    var side = field(f).side;
    return matches(data.matches).reduce(function (n, m) { return n + (m[side] === t ? points(game(data, m.id), f) : 0); }, 0);
  }
  function total(data, t) { return FIELDS.reduce(function (n, f) { return n + val(data, t, f.id); }, add(data, t)); }

  // 점수가 가장 높은 팀들. 아직 점수가 하나도 없으면 빈 목록
  function leaders(data) {
    var any = TEAMS.some(function (t) { return add(data, t) || FIELDS.some(function (f) { return val(data, t, f.id); }); });
    if (!any) return [];
    var top = Math.max.apply(null, TEAMS.map(function (t) { return total(data, t); }));
    return TEAMS.filter(function (t) { return total(data, t) === top; });
  }
  // 우승 화면에 나올 팀. 직접 고른 팀이 있으면 그 팀, 아니면 단독 1위. 동점이거나 점수가 없으면 null
  function champion(data) {
    if (data.score && TEAMS.indexOf(data.score.champ) >= 0) return data.score.champ;
    var l = leaders(data);
    return l.length === 1 ? l[0] : null;
  }

  function name(v, t) { return (v && String(v).trim()) || (t.slice(1) * 1 + 1) + '팀'; }
  function image(v) { return typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(v) ? v : ''; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function secret() {
    var a = new Uint8Array(15);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function hashParam(n) {
    var m = location.hash.match(new RegExp('[#&]' + n + '=([0-9a-f]{30})(?:&|$)'));
    return m ? m[1] : null;
  }
  // 글자가 칸을 넘치면 들어갈 때까지 글자 크기를 줄임
  function fit(el, max, min) {
    var box = el.parentNode, s = max;
    el.style.fontSize = s + 'px';
    while (s > min && (el.scrollWidth > box.clientWidth || el.offsetHeight > box.clientHeight)) el.style.fontSize = --s + 'px';
  }
  // 일반 브라우저로 열었을 때 창 크기에 맞춤. OBS 1920x1080 에서는 1배
  function scaleStage() {
    var stage = document.getElementById('stage');
    // OBS 는 소스 크기가 1920x1080 이라 맞출 필요가 없음. 창 크기를 0 으로 알려 주는 경우 화면이 사라지지 않게 원래 크기로 둠
    var obs = window.obsstudio || / OBS\//.test(navigator.userAgent);
    function run() {
      var s = obs || !innerWidth || !innerHeight ? 1 : Math.min(innerWidth / 1920, innerHeight / 1080);
      stage.style.transform = s === 1 ? '' : 'translate(' + (innerWidth - 1920 * s) / 2 + 'px,' + (innerHeight - 1080 * s) / 2 + 'px) scale(' + s + ')';
    }
    run(); addEventListener('resize', run);
  }
  function isOn(score, k) { return !(score && score.off && score.off[k]); }

  // 방송에 나가는 동안만 소리를 내기 위해, 이 소스가 지금 방송 중인지 알려 줌. OBS가 아니면 항상 켜진 것으로 봄
  function onAir(cb) {
    var active, last;
    function check() {
      var on = !window.obsstudio || (active === undefined ? !document.hidden : active);
      if (on !== last) { last = on; cb(on); }
    }
    addEventListener('obsSourceActiveChanged', function (e) { active = !!(e.detail && e.detail.active); check(); });
    document.addEventListener('visibilitychange', check);
    check();
  }

  // 노래 재생기. 파일을 미리 통째로 받아 두어 바로 재생되게 함
  function music(src, vol, loop) {
    var a = new Audio(), want = false, timer = 0;
    a.loop = !!loop; a.preload = 'auto';
    var ready = fetch(src).then(function (r) { if (!r.ok) throw 0; return r.blob(); })
      .then(function (b) { a.src = URL.createObjectURL(b); }).catch(function () { a.src = src; });
    function fade(to, ms, done) {
      clearInterval(timer);
      var from = a.volume, t0 = performance.now();
      timer = setInterval(function () {
        var k = Math.min(1, (performance.now() - t0) / ms);
        a.volume = from + (to - from) * k;
        if (k === 1) { clearInterval(timer); if (done) done(); }
      }, 40);
    }
    function go() { var p = a.play(); if (p) p.catch(function () {}); }
    // 일반 브라우저는 화면을 한 번 눌러야 소리를 허용함. OBS 에서는 바로 나옴
    addEventListener('pointerdown', function () { if (want && a.paused && !a.ended) go(); });
    return {
      ready: ready,
      play: function (at, ms) {
        want = true;
        ready.then(function () {
          if (!want) return;
          clearInterval(timer);
          a.currentTime = at; a.volume = ms ? 0 : vol;
          go();
          if (ms) fade(vol, ms);
        });
      },
      stop: function (ms) { want = false; if (ms && !a.paused) fade(0, ms, function () { a.pause(); }); else { clearInterval(timer); a.pause(); } },
      time: function () { return a.paused ? null : a.currentTime; }
    };
  }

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

  root.TN = { TEAMS: TEAMS, MEMBERS: MEMBERS, DEFAULT_NAMES: DEFAULT_NAMES, FIELDS: FIELDS, matches: matches, game: game, count: count, points: points,
    sidePoints: sidePoints, blocked: blocked, clampAdd: clampAdd, add: add, val: val, total: total,
    leaders: leaders, champion: champion, name: name, image: image, esc: esc, secret: secret, hashParam: hashParam, fit: fit,
    scaleStage: scaleStage, isOn: isOn, onAir: onAir, music: music, connect: connect };
})(typeof window === 'undefined' ? globalThis : window);
