// 데바데 라이벌스2 벤픽 - 공통 규칙과 저장
//
// 저장 구조 (팀마다 추측할 수 없는 별도 주소를 써서 서로 볼 수 없음)
//   rooms/bpa_<관리자 비밀키> : { teams: [팀별 비밀키 4개], pub, themeMode, createdAt }
//   rooms/bpt_<팀 비밀키>     : { meta: {team, themeMode, bracket, lock: {r1, r2, r3}}, bans: {그룹: [코드]}, updatedAt }
//   rooms/bpp_<pub>            : { teams, bracket, current: 'R1M1', matches: { R1M1: {at, open: {sk, st, kt, kp}, k: {theme, perk}, s: {theme, killer}} } }
//     teams 는 점수표 관리자가 팀 이름과 프사를 적어 두는 방(rooms/tmi_<키>)의 키. 읽기만 함
//     방송 화면(overlay.html)은 bpp 만 읽음. 공개 버튼을 누른 부분만 복사해 넣고, 다른 키는 절대 넣지 않음
//     맵 룰렛(map/)도 bpp 의 matches/*/k|s/theme 과 bracket 을 읽으므로 모양을 바꾸지 말 것
(function () {
  var SIZE = { theme: 1, killer: 2, perk: 2 };
  // 방송에서 따로 공개하는 네 부분: [팀, 종류]. s = 생존자 팀, k = 살인마 팀
  var PARTS = { sk: ['s', 'killer'], st: ['s', 'theme'], kt: ['k', 'theme'], kp: ['k', 'perk'] };
  var TYPE_NAME = { theme: '테마', killer: '살인마', perk: '생존자 퍽' };
  var SHEET = { theme: [6, 4], killer: [8, 6], perk: [15, 12] };
  var LISTS = { theme: BP.THEMES, killer: BP.KILLERS, perk: BP.PERKS };

  var INDEX = {};
  Object.keys(LISTS).forEach(function (t) {
    INDEX[t] = {};
    LISTS[t].forEach(function (it, i) { INDEX[t][it[0]] = { id: it[0], name: it[1], alias: it[2], i: i }; });
  });

  // 대진표. bracket: 관리자가 바꾼 대진 { R1M1: {k, s} }. 없거나 잘못된 경기는 data.js 의 기본 대진
  function matchesOf(bracket) {
    function ok(v) { return typeof v === 'number' && v >= 0 && v < BP.TEAMS.length; }
    return BP.MATCHES.map(function (m) {
      var b = bracket && bracket[m.id];
      return b && ok(b.k) && ok(b.s) && b.k !== b.s ? { id: m.id, round: m.round, k: b.k, s: b.s } : m;
    });
  }

  // 한 팀이 채워야 하는 벤 칸 목록. meta: { team, themeMode, bracket }
  //   themeMode 'round' = 같은 상대와의 경기들에 테마 1개, 'match' = 경기마다 1개.
  function groups(meta) {
    var out = [], team = meta.team, byMatch = meta.themeMode === 'match';
    [1, 2, 3].forEach(function (r) {
      var ms = matchesOf(meta.bracket).filter(function (m) { return m.round === r && (m.k === team || m.s === team); });
      function theme(key, list) {
        out.push({ key: key, type: 'theme', round: r, match: byMatch ? list[0] : null, ms: list, label: list.map(function (m) { return m.id; }).join('·') });
      }
      if (!byMatch) {
        var foes = [];
        ms.forEach(function (m) { var f = m.k === team ? m.s : m.k; if (foes.indexOf(f) < 0) foes.push(f); });
        foes.forEach(function (f, n) {
          theme('theme_R' + r + (n ? '_' + (n + 1) : ''), ms.filter(function (m) { return m.k === f || m.s === f; }));
        });
      }
      ms.forEach(function (m) {
        if (byMatch) theme('theme_' + m.id, [m]);
        var t = m.s === team ? 'killer' : 'perk';
        out.push({ key: t + '_' + m.id, type: t, round: r, match: m, ms: [m], label: m.id });
      });
    });
    out.forEach(function (g) { g.size = SIZE[g.type]; });
    return out;
  }

  function picks(bans, key) {
    var v = bans && bans[key];
    if (!v) return [];
    return (Array.isArray(v) ? v : Object.keys(v).map(function (k) { return v[k]; })).filter(Boolean);
  }

  // 같은 종류의 다른 칸에서 이미 쓴 벤: { 코드: 'R1M1' }
  function usedElsewhere(bans, gs, g) {
    var u = {};
    gs.forEach(function (o) {
      if (o.type === g.type && o.key !== g.key) picks(bans, o.key).slice(0, o.size).forEach(function (id) { u[id] = o.label; });
    });
    return u;
  }

  // 벤 하나를 넣거나 빼기. 저장 직전의 서버 값으로 검사하므로 두 기기에서 동시에 눌러도 중복되지 않음
  function applyToggle(room, key, id, now) {
    if (!room || !room.meta) return { err: '벤픽방을 찾을 수 없어요.' };
    var gs = groups(room.meta);
    var g = gs.filter(function (x) { return x.key === key; })[0];
    if (!g || !INDEX[g.type][id]) return { err: '설정이 바뀌었어요. 새로고침해 주세요.' };
    if (room.meta.lock && room.meta.lock['r' + g.round]) return { err: g.round + '라운드는 마감되어 바꿀 수 없어요.' };
    var list = picks(room.bans, key).slice(0, g.size), at = list.indexOf(id);
    if (at >= 0) list.splice(at, 1);
    else {
      var used = usedElsewhere(room.bans, gs, g)[id];
      if (used) return { err: '이미 ' + used + '에서 벤했어요.' };
      if (g.size === 1) list = [id];
      else if (list.length >= g.size) return { err: g.size + '개를 모두 골랐어요. 바꾸려면 고른 것을 눌러 먼저 빼 주세요.' };
      else list.push(id);
    }
    room.bans = room.bans || {};
    room.bans[key] = list.length ? list : null;
    room.updatedAt = now;
    return { room: room };
  }

  function progress(bans, gs) {
    var n = 0, all = 0;
    gs.forEach(function (g) { all += g.size; n += Math.min(g.size, picks(bans, g.key).length); });
    return { n: n, all: all };
  }

  // 한 경기에서 두 팀이 벤한 것: { k: {theme, perk}, s: {theme, killer} }. rooms: 팀 순서대로의 bpt 값
  function matchBans(m, rooms) {
    var out = {};
    ['k', 's'].forEach(function (side) {
      var room = rooms[m[side]] || {}, o = out[side] = side === 'k' ? { theme: [], perk: [] } : { theme: [], killer: [] };
      groups(room.meta || { team: m[side] }).forEach(function (g) {
        if (g.ms.some(function (x) { return x.id === m.id; })) o[g.type] = picks(room.bans, g.key).slice(0, g.size);
      });
    });
    return out;
  }
  // 한 경기의 그 부분을 공개할 때 함께 공개되는 곳 [{ m, part }].
  // 테마 벤은 같은 상대와의 두 경기에 함께 적용되므로, 공수를 바꾼 짝 경기에서도 그 팀 자리에 함께 공개됨
  function partTargets(m, part, rooms) {
    if (PARTS[part][1] !== 'theme') return [{ m: m, part: part }];
    var team = m[PARTS[part][0]], room = rooms[team] || {};
    var g = groups(room.meta || { team: team }).filter(function (g) { return g.type === 'theme' && g.ms.some(function (x) { return x.id === m.id; }); })[0];
    return (g ? g.ms : [m]).map(function (x) { return { m: x, part: x.s === team ? 'st' : 'kt' }; });
  }
  // 공개된 경기 값 v 에서 그 부분이 공개됐는지. open 이 없는 값은 한 번에 공개하던 옛 방식이라 모두 공개로 봄
  function partOpen(v, part) { return !!(v && v.at && (!v.open || v.open[part])); }

  function sprite(type, id) {
    var it = INDEX[type][id], c = SHEET[type][0], r = SHEET[type][1];
    if (!it) return '';
    return '<span class="spr ' + type + '" style="background-position:' +
      (it.i % c) / (c - 1) * 100 + '% ' + Math.floor(it.i / c) / (r - 1) * 100 + '%"></span>';
  }

  // 검색: 띄어쓰기 무시, 초성 검색 지원
  var CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  function norm(s) { return String(s).toLowerCase().replace(/[\s:'’\-!()]/g, ''); }
  function cho(s) {
    return norm(s).replace(/[가-힣]/g, function (ch) { return CHO[Math.floor((ch.charCodeAt(0) - 44032) / 588)]; });
  }
  function matches(it, q) {
    q = norm(q);
    if (!q) return true;
    if (/^[ㄱ-ㅎ]+$/.test(q)) return cho(it[1]).indexOf(q) >= 0;
    return norm(it[1]).indexOf(q) >= 0 || norm(it[2]).indexOf(q) >= 0;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }
  function secret() {
    var a = new Uint8Array(15);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function isKey(v) { return /^[0-9a-f]{30}$/.test(v || ''); }
  function hashParam(name) {
    var m = location.hash.match(new RegExp('[#&]' + name + '=([0-9a-f]{30})(?:&|$)'));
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
      .then(function () {
        firebase.initializeApp(window.FIREBASE_CONFIG);
        return firebase.database();
      });
  }

  Object.assign(BP, {
    LISTS: LISTS, INDEX: INDEX, TYPE_NAME: TYPE_NAME,
    musicVol: function (m) { return m && typeof m.vol === 'number' ? Math.max(0, Math.min(100, m.vol)) : 50; },
    groups: groups, matchesOf: matchesOf, PARTS: PARTS, partOpen: partOpen, partTargets: partTargets, picks: picks, usedElsewhere: usedElsewhere, applyToggle: applyToggle, progress: progress, matchBans: matchBans,
    sprite: sprite, matches: matches, esc: esc, secret: secret, hashParam: hashParam, isKey: isKey, connect: connect
  });
})();
