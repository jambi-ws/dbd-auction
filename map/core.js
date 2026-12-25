// 데바데 라이벌스2 맵 룰렛 - 규칙과 저장
//
// 저장 구조
//   rooms/mpa_<관리자 키> : { pub, bp }     bp = 연결한 벤픽 방송 화면의 공개용 키 (없을 수 있음)
//   rooms/mpp_<공개용 키> : { cur: 'R1M1', bans: { B_0_1: { t0: 테마, t1: 테마 } }, bracket: { R1M1: { k, s } },
//                             off: { 맵: true }, music: { off, vol }, results: { R1M1: 맵 }, spin: { n, id } }
// 규칙 (룰북 Draft Mod): 두 팀이 벤한 테마의 맵은 같은 상대와의 두 경기 모두에서 빠지고,
//   첫 경기에 나온 맵은 같은 상대와의 두 번째 경기에서 빠짐. 나머지 맵은 모두 같은 확률
(function () {
  var SPIN_MS = 9000;   // 룰렛이 도는 시간 (1000 = 1초)
  var HOLD_MS = 700;    // 멈춘 뒤 관리자 화면에 결과가 나오기까지
  var COLS = 8, ROWS = 8;
  var MAPS = [], MAP = {}, THEME = {};
  MR.THEMES.forEach(function (t) {
    THEME[t[0]] = { id: t[0], name: t[1], count: t[2].length };
    t[2].forEach(function (n, i) {
      var m = { id: t[0] + '_' + (i + 1), name: n, theme: t[0], themeName: t[1], i: MAPS.length };
      MAPS.push(m); MAP[m.id] = m;
    });
  });

  function ok(t) { return t === 0 || t === 1 || t === 2 || t === 3; }
  function valid(v) { return !!v && ok(v.k) && ok(v.s) && v.k !== v.s; }
  function base(id) { return MR.MATCHES.filter(function (m) { return m.id === id; })[0]; }
  // 관리자가 정한 대진이 있으면 그것을, 없으면 data.js 의 대진을 씀
  function match(r, id) {
    var m = base(id), v = r.bracket && r.bracket[id];
    return m && valid(v) ? { id: id, round: m.round, k: v.k, s: v.s } : m;
  }
  function matches(r) { return MR.MATCHES.map(function (m) { return match(r, m.id); }); }
  function current(r) { return match(r, r.cur) || match(r, MR.MATCHES[0].id); }
  function pairKey(m) { return 'B_' + Math.min(m.k, m.s) + '_' + Math.max(m.k, m.s); }
  // 같은 두 팀이 붙는 다른 경기들
  function partners(r, m) { return matches(r).filter(function (x) { return x.id !== m.id && pairKey(x) === pairKey(m); }); }
  function bansOf(r, m) {
    var b = (r.bans && r.bans[pairKey(m)]) || {};
    return { k: THEME[b['t' + m.k]] ? b['t' + m.k] : '', s: THEME[b['t' + m.s]] ? b['t' + m.s] : '' };
  }
  function result(r, m) { return (r.results && MAP[r.results[m.id]]) || null; }
  // 추첨에서 빠지는 이유. 추첨 대상이면 ''
  function why(r, m, map) {
    var b = bansOf(r, m);
    if (map.theme === b.k || map.theme === b.s) return 'ban';
    if (partners(r, m).some(function (x) { var u = result(r, x); return u && u.id === map.id; })) return 'used';
    if (r.off && r.off[map.id]) return 'off';
    return '';
  }
  function pool(r, m) { return MAPS.filter(function (x) { return !why(r, m, x); }); }

  // 0 이상 n 미만의 정수를 모두 같은 확률로 뽑음
  function rand(n) {
    var a = new Uint32Array(1), lim = Math.floor(4294967296 / n) * n;
    do { crypto.getRandomValues(a); } while (a[0] >= lim);
    return a[0] % n;
  }
  function spinNo(r) { return (r && r.spin && r.spin.n) || 0; }
  // 배경음악 소리 크기 0~100. 정한 적이 없으면 50
  function musicVol(m) { var v = m && m.vol; return typeof v === 'number' && v >= 0 && v <= 100 ? v : 50; }
  function fresh() { return { cur: MR.MATCHES[0].id, spin: { n: 0 } }; }

  // 방 상태를 바꾸는 동작들. 서버의 최신 값에 적용됨
  var ACTIONS = {
    select: function (r, id) { if (base(id)) r.cur = id; },
    // 여러 경기의 대진을 한 번에 바꿈: { R1M1: { k, s } }
    bracket: function (r, all) {
      r.bracket = r.bracket || {};
      Object.keys(all).forEach(function (id) { if (base(id) && valid(all[id])) r.bracket[id] = { k: all[id].k, s: all[id].s }; });
    },
    bans: function (r, id, k, s) {
      var m = match(r, id), b = {};
      b['t' + m.k] = THEME[k] ? k : null; b['t' + m.s] = THEME[s] ? s : null;
      r.bans = r.bans || {}; r.bans[pairKey(m)] = b;
    },
    off: function (r, id, v) { r.off = r.off || {}; r.off[id] = v ? true : null; },
    allOn: function (r) { r.off = null; },
    // n = 버튼을 누른 사람이 보고 있던 추첨 번호. 두 사람이 동시에 눌러도 한 번만 추첨됨
    spin: function (r, id, n) {
      var m = match(r, id), l = pool(r, m);
      if (!l.length || spinNo(r) !== n || r.cur !== id) return;
      r.results = r.results || {};
      r.results[id] = l[rand(l.length)].id;
      r.spin = { n: n + 1, id: id };
    },
    musicOff: function (r, v) { r.music = r.music || {}; r.music.off = v ? true : null; },
    musicVol: function (r, d) { r.music = r.music || {}; r.music.vol = Math.max(0, Math.min(100, musicVol(r.music) + d)); },
    clear: function (r, id) { if (r.results) r.results[id] = null; },
    reset: function (r) {
      var n = spinNo(r), br = r.bracket || null, mu = r.music || null;   // 대진과 음악 설정은 남김
      Object.keys(r).forEach(function (k) { delete r[k]; });
      Object.assign(r, fresh()); r.spin = { n: n }; r.bracket = br; r.music = mu;
    }
  };

  function sprite(map) {
    return '<span class="spr" style="background-position:' + (map.i % COLS) / (COLS - 1) * 100 + '% ' + Math.floor(map.i / COLS) / (ROWS - 1) * 100 + '%"></span>';
  }
  function tile(map) { return sprite(map) + '<span class="tx"><small>' + esc(map.themeName) + '</small><b>' + esc(map.name).replace(/ ([IV]+)$/, '&nbsp;$1') + '</b></span>'; }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function secret() {
    var a = new Uint8Array(15);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function param(text, n) {
    var m = String(text).match(new RegExp('[#&]' + n + '=([0-9a-f]{30})(?:&|$)'));
    return m ? m[1] : null;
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

  Object.assign(MR, { SPIN_MS: SPIN_MS, HOLD_MS: HOLD_MS, MAPS: MAPS, MAP: MAP, THEME: THEME, ACTIONS: ACTIONS, match: match, matches: matches, valid: valid, current: current,
    partners: partners, bansOf: bansOf, result: result, why: why, pool: pool, rand: rand, spinNo: spinNo, musicVol: musicVol, fresh: fresh, tile: tile, sprite: sprite, esc: esc,
    secret: secret, param: param, connect: connect });
})();
