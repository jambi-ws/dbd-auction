// 데바데 내전 점수판 - 점수 규칙과 저장
//
// 저장 구조
//   rooms/sca_<조작용 키> : { pub }            조작 화면만 아는 주소
//   rooms/scp_<표시용 키> : { title, names: {a, b}, cur: 'g001', games: { g001: {k: 'a'|'b', gen, esc, hook, kill} } }
//     k = 그 경기의 살인마 팀. 상대 팀이 생존자 팀
(function (root) {
  // 1개(1명, 1회)당 점수와 한 경기 최대치. 점수를 바꾸려면 pt 숫자만 고치면 됨
  var RULE = {
    gen:  { name: '발전기', unit: '개', pt: 2, max: 5,  side: 's' },
    esc:  { name: '탈출',   unit: '명', pt: 2, max: 4,  side: 's' },
    hook: { name: '갈고리', unit: '회', pt: 1, max: 12, side: 'k' },
    kill: { name: '처치',   unit: '명', pt: 1, max: 4,  side: 'k' }
  };
  var SIDE = { k: { name: '살인마', items: ['hook', 'kill'] }, s: { name: '생존자', items: ['gen', 'esc'] } };
  var SURVIVORS = 4;

  function other(t) { return t === 'a' ? 'b' : 'a'; }
  function sideOf(g, t) { return g.k === t ? 'k' : 's'; }
  function num(g, f) { return Math.max(0, Math.min(RULE[f].max, Math.floor(+g[f]) || 0)); }
  function points(g, t) {
    return SIDE[sideOf(g, t)].items.reduce(function (n, f) { return n + num(g, f) * RULE[f].pt; }, 0);
  }
  function ids(room) { return Object.keys((room && room.games) || {}).sort(); }
  function total(room, t) { return ids(room).reduce(function (n, id) { return n + points(room.games[id], t); }, 0); }
  function name(room, t) { return (room.names && room.names[t]) || (t === 'a' ? '1팀' : '2팀'); }
  function current(room) { var l = ids(room); return l.indexOf(room.cur) >= 0 ? room.cur : l[l.length - 1]; }

  // 더 올릴 수 없으면 이유, 올릴 수 있으면 ''
  function blocked(g, f) {
    if (num(g, f) >= RULE[f].max) return '최대';
    if ((f === 'esc' || f === 'kill') && num(g, 'esc') + num(g, 'kill') >= SURVIVORS) return '탈출+처치 4명';
    return '';
  }

  function isEmpty(g) { return !points(g, 'a') && !points(g, 'b'); }

  function fresh() { return { title: '데바데 내전', names: { a: '1팀', b: '2팀' }, cur: 'g001', games: { g001: { k: 'a' } } }; }

  // 방 상태를 바꾸는 동작들. 서버의 최신 값에 적용되므로 두 사람이 같이 눌러도 점수가 사라지지 않음
  var ACTIONS = {
    add: function (r, id, f, d) {
      var g = r.games && r.games[id];
      if (!g || (d > 0 && blocked(g, f))) return;
      g[f] = Math.max(0, num(g, f) + d);
    },
    swap: function (r, id) { var g = r.games && r.games[id]; if (g) g.k = other(g.k); },
    select: function (r, id) { if (r.games && r.games[id]) r.cur = id; },
    // 두 번 눌리거나 두 사람이 같이 눌러도 빈 경기가 여러 개 생기지 않음
    next: function (r) {
      var l = ids(r), last = l[l.length - 1];
      if (isEmpty(r.games[last])) { r.cur = last; return; }
      var id = 'g' + ('00' + (+last.slice(1) + 1)).slice(-3);
      r.games[id] = { k: other(r.games[last].k) };
      r.cur = id;
    },
    remove: function (r, id) {
      if (ids(r).length < 2 || !r.games[id]) return;
      delete r.games[id];
      r.cur = current(r);
    },
    name: function (r, t, v) { r.names = r.names || {}; r.names[t] = v || (t === 'a' ? '1팀' : '2팀'); },
    title: function (r, v) { r.title = v || '데바데 내전'; },
    reset: function (r) { r.games = { g001: { k: 'a' } }; r.cur = 'g001'; }
  };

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
  // 이름이 길면 칸 너비에 맞게 줄임
  function fit(sel) {
    document.querySelectorAll(sel).forEach(function (n) {
      n.style.transform = '';
      var w = n.parentNode.clientWidth;
      if (n.offsetWidth > w) n.style.transform = 'scale(' + w / n.offsetWidth + ')';
    });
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

  root.SC = { RULE: RULE, SIDE: SIDE, ACTIONS: ACTIONS, sideOf: sideOf, num: num, points: points, ids: ids, total: total, name: name,
    current: current, blocked: blocked, isEmpty: isEmpty, fresh: fresh, esc: esc, secret: secret, hashParam: hashParam, fit: fit, connect: connect };
})(typeof window === 'undefined' ? globalThis : window);
