/* 데바데 라이벌스2 경매 시스템 - 공통 로직
 * 이 파일은 수정하지 않아도 됩니다. */
(function () {
  'use strict';

  // ------------------------------------------------------------------
  // 주소(#room=...&team=...) 읽기
  // ------------------------------------------------------------------
  function readHash() {
    var out = {};
    (location.hash || '').replace(/^#/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = i < 0 ? kv : kv.slice(0, i);
      var v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
      out[k] = v;
    });
    return out;
  }
  var params = readHash();
  var DEMO = !window.FIREBASE_CONFIG;
  var ROOM = params.room || (DEMO ? 'demo' : '');

  function randId(n) {
    var s = 'abcdefghjkmnpqrstuvwxyz23456789', r = '';
    var a = new Uint32Array(n || 8);
    (window.crypto || window.msCrypto).getRandomValues(a);
    for (var i = 0; i < a.length; i++) r += s[a[i] % s.length];
    return r;
  }

  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

  // ------------------------------------------------------------------
  // 저장소: 체험 모드(localStorage) / 실전 모드(Firebase)
  // ------------------------------------------------------------------
  var DB = {};
  var listeners = {}; // key -> [cb]
  var offset = 0;     // 서버 시간 보정

  function emit(key, val) {
    (listeners[key] || []).forEach(function (cb) { try { cb(clone(val)); } catch (e) { console.error(e); } });
  }

  if (DEMO) {
    var LS = 'dbdauction:' + ROOM + ':';
    var lsGet = function (key) {
      try { var s = localStorage.getItem(LS + key); return s ? JSON.parse(s) : null; } catch (e) { return null; }
    };
    var lsSet = function (key, val) {
      try {
        if (val == null) localStorage.removeItem(LS + key);
        else localStorage.setItem(LS + key, JSON.stringify(val));
      } catch (e) {
        alert('저장 공간이 부족합니다. 사진 용량을 줄여 주세요.\n' + e);
      }
    };
    window.addEventListener('storage', function (e) {
      if (!e.key || e.key.indexOf(LS) !== 0) return;
      var key = e.key.slice(LS.length);
      emit(key, lsGet(key));
    });
    DB.ready = Promise.resolve();
    DB.now = function () { return Date.now(); };
    DB.on = function (key, cb) {
      (listeners[key] = listeners[key] || []).push(cb);
      setTimeout(function () { cb(lsGet(key)); }, 0);
    };
    DB.get = function (key) { return Promise.resolve(lsGet(key)); };
    // path 예: 'data/players/p01/name'
    DB.set = function (path, val) {
      var parts = path.split('/');
      var key = parts.shift();
      var root;
      if (!parts.length) root = clone(val);
      else {
        root = lsGet(key) || {};
        var o = root;
        for (var i = 0; i < parts.length - 1; i++) {
          if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
          o = o[parts[i]];
        }
        if (val == null) delete o[parts[parts.length - 1]];
        else o[parts[parts.length - 1]] = clone(val);
      }
      lsSet(key, root);
      emit(key, root);
      return Promise.resolve();
    };
    DB.tx = function (key, fn) {
      var cur = lsGet(key);
      var next = fn(clone(cur));
      if (next === undefined) return Promise.resolve({ committed: false, value: cur });
      lsSet(key, next);
      emit(key, next);
      return Promise.resolve({ committed: true, value: next });
    };
  } else {
    DB.ready = new Promise(function (resolve, reject) {
      var base = 'https://www.gstatic.com/firebasejs/10.12.2/';
      function load(src) {
        return new Promise(function (res, rej) {
          var s = document.createElement('script');
          s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Firebase 불러오기 실패: ' + src)); };
          document.head.appendChild(s);
        });
      }
      load(base + 'firebase-app-compat.js')
        .then(function () { return load(base + 'firebase-database-compat.js'); })
        .then(function () {
          firebase.initializeApp(window.FIREBASE_CONFIG);
          DB._db = firebase.database();
          DB._db.ref('.info/serverTimeOffset').on('value', function (s) { offset = s.val() || 0; });
          resolve();
        }).catch(reject);
    });
    var ref = function (path) { return DB._db.ref('rooms/' + ROOM + '/' + path); };
    DB.now = function () { return Date.now() + offset; };
    DB.on = function (key, cb) {
      DB.ready.then(function () {
        ref(key).on('value', function (s) { cb(s.val()); });
      });
    };
    DB.get = function (key) {
      return DB.ready.then(function () { return ref(key).once('value'); }).then(function (s) { return s.val(); });
    };
    DB.set = function (path, val) {
      return DB.ready.then(function () { return ref(path).set(val == null ? null : val); });
    };
    DB.tx = function (key, fn) {
      return DB.ready.then(function () {
        return ref(key).transaction(function (cur) {
          return fn(cur);
        }, null, false);
      }).then(function (r) { return { committed: r.committed, value: r.snapshot.val() }; });
    };
  }

  // ------------------------------------------------------------------
  // 기본 데이터
  // ------------------------------------------------------------------
  var TEAM_IDS = ['t0', 't1', 't2', 't3'];
  var TEAM_COLORS = { t0: '#e07b00', t1: '#e0408a', t2: '#7a45f0', t3: '#1a8bd1' };

  function defaultData() {
    var caps = ['계춘회', '금사향', '둥그레', '양아지'];
    var teams = {};
    TEAM_IDS.forEach(function (t, i) {
      teams[t] = { name: caps[i], captain: caps[i], photo: '', code: randId(6) };
    });
    var players = {}, order = [];
    for (var i = 1; i <= 12; i++) {
      var id = 'p' + (i < 10 ? '0' : '') + i;
      players[id] = { name: '선수 ' + i, photo: '', killers: ['', '', ''], intro: '자기소개를 입력해 주세요.' };
      order.push(id);
    }
    return {
      settings: { startPoints: 1000, timerSec: 15, waitSec: 15, minStep: 5, minBid: 5, perTeam: 3 },
      teams: teams,
      players: players,
      order: order,
      adminCode: randId(8)
    };
  }

  function normData(d) {
    d = d || {};
    var def = defaultData();
    d.settings = Object.assign({}, def.settings, d.settings || {});
    d.teams = d.teams || {};
    TEAM_IDS.forEach(function (t) { d.teams[t] = Object.assign({ name: '', captain: '', photo: '', code: '' }, d.teams[t] || {}); });
    d.players = d.players || {};
    Object.keys(d.players).forEach(function (id) {
      var p = d.players[id] || {};
      var k = p.killers || [];
      p.killers = [k[0] || '', k[1] || '', k[2] || ''];
      p.name = p.name || ''; p.photo = p.photo || ''; p.intro = p.intro || '';
      d.players[id] = p;
    });
    var order = toArr(d.order).filter(function (id) { return d.players[id]; });
    Object.keys(d.players).forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
    d.order = order;
    return d;
  }

  function toArr(x) {
    if (!x) return [];
    if (Array.isArray(x)) return x.filter(function (v) { return v != null; });
    return Object.keys(x).sort(function (a, b) { return +a - +b; }).map(function (k) { return x[k]; });
  }

  function freshLive(data) {
    var pts = {}, ros = {};
    TEAM_IDS.forEach(function (t) { pts[t] = data.settings.startPoints; ros[t] = []; });
    return {
      phase: 'idle', cur: '', high: null, log: [], endsAt: 0, remain: 0,
      status: {}, rosters: ros, points: pts, last: null, hist: [], unsoldSeq: [], teamOrder: TEAM_IDS.slice(), teamShuffleAt: 0, teamSwap: null, v: 0
    };
  }

  function normLive(l, data) {
    if (!l) return freshLive(data);
    l.phase = l.phase || 'idle';
    l.cur = l.cur || '';
    l.high = l.high || null;
    l.log = toArr(l.log);
    l.endsAt = l.endsAt || 0;
    l.remain = l.remain || 0;
    l.status = l.status || {};
    l.rosters = l.rosters || {};
    l.points = l.points || {};
    TEAM_IDS.forEach(function (t) {
      l.rosters[t] = toArr(l.rosters[t]);
      if (l.points[t] == null) l.points[t] = data.settings.startPoints;
    });
    l.hist = toArr(l.hist);
    l.unsoldSeq = toArr(l.unsoldSeq);
    l.shuffleAt = l.shuffleAt || 0;
    var to = toArr(l.teamOrder).filter(function (t) { return TEAM_IDS.indexOf(t) >= 0; });
    l.teamOrder = (to.length === TEAM_IDS.length && TEAM_IDS.every(function (t) { return to.indexOf(t) >= 0; })) ? to : TEAM_IDS.slice();
    l.teamShuffleAt = l.teamShuffleAt || 0;
    l.teamSwap = l.teamSwap || null;
    if (l.revealCount == null) l.revealCount = l.shuffleAt ? 999 : 0;
    l.v = l.v || 0;
    return l;
  }

  // ------------------------------------------------------------------
  // 경매 규칙 (모든 변경은 트랜잭션으로 → 동시에 입찰해도 안전)
  // ------------------------------------------------------------------
  function snapshot(l) {
    var c = clone(l); delete c.hist;
    l.hist.push(JSON.stringify(c));
    if (l.hist.length > 30) l.hist = l.hist.slice(-30);
  }

  function pendingIds(data, l) {
    return data.order.filter(function (id) { return !l.status[id] && id !== l.cur; });
  }

  function teamFull(data, l, t) { return l.rosters[t].length >= data.settings.perTeam; }

  var Auction = {
    // 다음 선수 경매 시작 (pid 지정 시 그 선수)
    start: function (data, pid) {
      var err = null;
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (l.phase === 'open' || l.phase === 'paused') { err = '현재 경매가 진행 중입니다. 먼저 낙찰/유찰 처리하세요.'; return; }
        var id = pid;
        if (!id) id = pendingIds(data, l)[0];
        if (!id) {
          // 한 바퀴를 다 돌면, 유찰된 선수를 유찰된 순서대로 다시 경매
          var seq = l.unsoldSeq.filter(function (x) { return l.status[x] === 'unsold' && data.players[x]; });
          data.order.forEach(function (x) { if (l.status[x] === 'unsold' && seq.indexOf(x) < 0) seq.push(x); });
          id = seq[0];
        }
        if (!id) {
          var uns = data.order.filter(function (x) { return l.status[x] === 'unsold'; });
          err = uns.length ? '남은 순서가 없습니다. 유찰된 선수 ' + uns.length + '명을 재경매하려면 "유찰자 재경매"를 누르세요.' : '모든 선수의 경매가 끝났습니다!';
          return;
        }
        if (!data.players[id]) { err = '선수를 찾을 수 없습니다.'; return; }
        snapshot(l);
        if (l.status[id]) delete l.status[id];
        l.unsoldSeq = l.unsoldSeq.filter(function (x) { return x !== id; });
        l.cur = id; l.high = null; l.log = [];
        l.phase = 'open';
        l.endsAt = data.settings.waitSec > 0 ? DB.now() + data.settings.waitSec * 1000 : 0;
        l.remain = 0; l.last = null; l.v++;
        return l;
      }).then(function (r) { return { ok: r.committed, err: err }; });
    },

    bid: function (data, team, amount) {
      var err = null;
      amount = Math.floor(Number(amount));
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        var s = data.settings;
        if (l.phase === 'paused') { err = '일시정지 중입니다.'; return; }
        if (l.phase !== 'open' || !l.cur) { err = '지금은 입찰할 수 없습니다.'; return; }
        if (l.endsAt && DB.now() > l.endsAt) { err = '시간이 종료되었습니다.'; return; }
        if (!(amount > 0)) { err = '포인트를 숫자로 입력하세요.'; return; }
        if (teamFull(data, l, team)) { err = '팀원이 이미 가득 찼습니다.'; return; }
        if (l.high && l.high.team === team) { err = '이미 최고 입찰자입니다.'; return; }
        var min = l.high ? l.high.amount + s.minStep : s.minBid;
        if (amount < min) { err = '최소 ' + min + 'p 이상 입찰해야 합니다.'; return; }
        if (amount > l.points[team]) { err = '보유 포인트(' + l.points[team] + 'p)보다 많이 걸 수 없습니다.'; return; }
        snapshot(l);
        l.high = { team: team, amount: amount };
        l.log.push({ team: team, amount: amount, at: DB.now() });
        if (l.log.length > 50) l.log = l.log.slice(-50);
        l.endsAt = DB.now() + s.timerSec * 1000;
        l.v++;
        return l;
      }).then(function (r) { return { ok: r.committed && !err, err: err }; });
    },

    // 시간 종료 시 자동 처리 (여러 화면이 동시에 불러도 한 번만 처리됨)
    finalizeIfExpired: function (data) {
      return DB.tx('live', function (l) {
        if (!l) return;
        l = normLive(l, data);
        if (l.phase !== 'open' || !l.endsAt || DB.now() < l.endsAt) return;
        snapshot(l);
        settle(data, l);
        return l;
      });
    },

    // 관리자: 지금 바로 마감 (최고 입찰자 낙찰, 없으면 유찰)
    closeNow: function (data) {
      var err = null;
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (!(l.phase === 'open' || l.phase === 'paused')) { err = '진행 중인 경매가 없습니다.'; return; }
        snapshot(l); settle(data, l); return l;
      }).then(function (r) { return { ok: r.committed, err: err }; });
    },

    // 관리자: 강제 유찰
    pass: function (data) {
      var err = null;
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (!(l.phase === 'open' || l.phase === 'paused')) { err = '진행 중인 경매가 없습니다.'; return; }
        snapshot(l);
        l.high = null; settle(data, l); return l;
      }).then(function (r) { return { ok: r.committed, err: err }; });
    },

    togglePause: function (data) {
      var err = null;
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (l.phase === 'open') {
          snapshot(l);
          l.remain = l.endsAt ? Math.max(0, l.endsAt - DB.now()) : 0;
          l.phase = 'paused'; l.v++;
          return l;
        }
        if (l.phase === 'paused') {
          snapshot(l);
          l.endsAt = l.remain ? DB.now() + l.remain : 0;
          l.phase = 'open'; l.v++;
          return l;
        }
        err = '진행 중인 경매가 없습니다.';
      }).then(function (r) { return { ok: r.committed, err: err }; });
    },

    undo: function (data) {
      var err = null;
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (!l.hist.length) { err = '되돌릴 기록이 없습니다.'; return; }
        var prev = JSON.parse(l.hist.pop());
        var hist = l.hist;
        prev = normLive(prev, data);
        prev.hist = hist;
        // 되돌린 뒤 진행 중이던 경매는 '일시정지'로 복원 (재개 버튼으로 다시 시작)
        if (prev.phase === 'open') {
          prev.remain = prev.high ? data.settings.timerSec * 1000 : data.settings.waitSec * 1000;
          prev.phase = 'paused';
        }
        prev.v = (l.v || 0) + 1;
        return prev;
      }).then(function (r) { return { ok: r.committed, err: err }; });
    },

    reauction: function (data) {
      var err = null;
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        var ids = Object.keys(l.status).filter(function (id) { return l.status[id] === 'unsold'; });
        if (!ids.length) { err = '유찰된 선수가 없습니다.'; return; }
        snapshot(l);
        ids.forEach(function (id) { delete l.status[id]; });
        l.unsoldSeq = [];
        l.v++;
        return l;
      }).then(function (r) { return { ok: r.committed, err: err }; });
    },

    // 관리자: 팀에서 선수 빼기 (포인트 환불, 다시 대기 상태로)
    removeFromTeam: function (data, team, pid) {
      return DB.tx('live', function (l) {
        l = normLive(l, data);
        var r = l.rosters[team], idx = -1;
        r.forEach(function (x, i) { if (x.id === pid) idx = i; });
        if (idx < 0) return;
        snapshot(l);
        l.points[team] += r[idx].price;
        r.splice(idx, 1);
        delete l.status[pid];
        l.v++;
        return l;
      });
    },

    // 관리자: 직접 팀에 넣기
    assign: function (data, team, pid, price) {
      var err = null;
      price = Math.max(0, Math.floor(Number(price) || 0));
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (l.status[pid] === 'sold') { err = '이미 낙찰된 선수입니다.'; return; }
        if (teamFull(data, l, team)) { err = '팀원이 가득 찼습니다.'; return; }
        if (price > l.points[team]) { err = '포인트가 부족합니다.'; return; }
        snapshot(l);
        l.rosters[team].push({ id: pid, price: price });
        l.points[team] -= price;
        l.status[pid] = 'sold';
        l.unsoldSeq = l.unsoldSeq.filter(function (x) { return x !== pid; });
        if (l.cur === pid) { l.phase = 'result'; l.high = { team: team, amount: price }; l.last = { type: 'sold', id: pid, team: team, price: price, at: DB.now() }; }
        l.v++;
        return l;
      }).then(function (r) { return { ok: r.committed, err: err }; });
    },

    // 순서 섞기 완료 표시 (방송 화면에서 프로필이 하나씩 등장)
    markShuffled: function (data) {
      return DB.tx('live', function (l) {
        l = normLive(l, data);
        l.shuffleAt = DB.now(); l.revealCount = 0; l.v++;
        return l;
      });
    },

    // 경매 순서 한 명 공개 (all=true 이면 전부 공개)
    revealNext: function (data, all) {
      var err = null;
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (!l.shuffleAt) { err = '먼저 "순서 섞기"를 눌러 주세요.'; return; }
        if (l.revealCount >= data.order.length) { err = '모든 순서를 공개했습니다.'; return; }
        l.revealCount = all ? data.order.length : l.revealCount + 1;
        l.v++;
        return l;
      }).then(function (r) { return { ok: r.committed, err: err, value: r.value }; });
    },

    // 팀장 순서 섞기 (방송 화면 왼쪽 팀 칸의 위→아래 순서)
    // 경매가 끝난 뒤에만 가능
    shuffleTeams: function (data) {
      var err = null;
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (!isFinished(data, l)) { err = '팀장 순서 섞기는 경매가 모두 끝난 뒤에 할 수 있어요.'; return; }
        var o = TEAM_IDS.slice();
        for (var i = o.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = o[i]; o[i] = o[j]; o[j] = x; }
        l.teamOrder = o; l.teamShuffleAt = DB.now(); l.teamSwap = null; l.v++;
        return l;
      }).then(function (r) { return { ok: r.committed && !err, err: err }; });
    },

    // 포인트가 가장 많이 남은 팀장이 원하는 자리(pos: 0~3)를 골라 그 팀과 순서를 바꿈 (1번만)
    swapTop: function (data, team, pos) {
      var err = null;
      pos = Number(pos);
      return DB.tx('live', function (l) {
        err = null;
        l = normLive(l, data);
        if (!isFinished(data, l)) { err = '경매가 끝난 뒤에 할 수 있어요.'; return; }
        if (!l.teamShuffleAt) { err = '먼저 팀장 순서 섞기를 해 주세요.'; return; }
        if (l.teamSwap) { err = '순서 선택은 이미 사용했어요.'; return; }
        if (topTeams(l).indexOf(team) < 0) { err = '포인트가 가장 많이 남은 팀장만 고를 수 있어요.'; return; }
        if (!(pos >= 0 && pos < TEAM_IDS.length)) { err = '자리를 골라 주세요.'; return; }
        var from = l.teamOrder.indexOf(team), other = l.teamOrder[pos];
        l.teamOrder[from] = other; l.teamOrder[pos] = team;
        l.teamSwap = { team: team, other: other, from: from, to: pos, at: DB.now() };
        l.v++;
        return l;
      }).then(function (r) { return { ok: r.committed && !err, err: err }; });
    },

    resetAll: function (data) {
      return DB.tx('live', function () { return freshLive(data); });
    }
  };

  // 경매가 모두 끝났는지 (모든 팀이 다 찼거나, 남은 선수가 없음)
  function isFinished(data, l) {
    if (!data || !l || l.phase === 'open' || l.phase === 'paused') return false;
    var full = TEAM_IDS.every(function (t) { return (l.rosters[t] || []).length >= data.settings.perTeam; });
    var none = data.order.length > 0 && data.order.every(function (id) { return l.status[id] === 'sold'; });
    return full || none;
  }
  // 남은 포인트가 가장 많은 팀 (동점이면 여러 팀)
  function topTeams(l) {
    var mx = Math.max.apply(null, TEAM_IDS.map(function (t) { return l.points[t]; }));
    return TEAM_IDS.filter(function (t) { return l.points[t] === mx; });
  }
  Auction.isFinished = isFinished; Auction.topTeams = topTeams;

  function settle(data, l) {
    var pid = l.cur;
    if (l.high && !teamFull(data, l, l.high.team) && l.points[l.high.team] >= l.high.amount) {
      l.rosters[l.high.team].push({ id: pid, price: l.high.amount });
      l.points[l.high.team] -= l.high.amount;
      l.status[pid] = 'sold';
      l.last = { type: 'sold', id: pid, team: l.high.team, price: l.high.amount, at: DB.now() };
    } else {
      l.status[pid] = 'unsold';
      l.unsoldSeq = (l.unsoldSeq || []).filter(function (x) { return x !== pid; }).concat([pid]);
      l.last = { type: 'unsold', id: pid, at: DB.now() };
    }
    l.phase = 'result';
    l.endsAt = 0; l.remain = 0;
    l.v++;
  }

  // ------------------------------------------------------------------
  // 공용 헬퍼
  // ------------------------------------------------------------------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function remainingMs(l) {
    if (!l) return 0;
    if (l.phase === 'paused') return l.remain || 0;
    if (l.phase !== 'open' || !l.endsAt) return 0;
    return Math.max(0, l.endsAt - DB.now());
  }

  function fmtTime(ms) {
    var s = ms / 1000;
    var whole = Math.floor(s), cs = Math.floor((s - whole) * 100);
    return (whole < 10 ? '0' : '') + whole + ':' + (cs < 10 ? '0' : '') + cs;
  }

  // 이미지 파일 → 작은 사진 데이터 (업로드 없이 바로 저장)
  function fileToDataURL(file, maxSize) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onerror = reject;
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('이미지를 읽을 수 없습니다.')); };
        img.onload = function () {
          var w = img.width, h = img.height;
          // 정사각형으로 가운데 자르기
          var side = Math.min(w, h);
          var sx = (w - side) / 2, sy = (h - side) / 2;
          var out = Math.min(maxSize, side);
          var c = document.createElement('canvas');
          c.width = out; c.height = out;
          var ctx = c.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
          var url = c.toDataURL('image/webp', 0.86);
          if (url.indexOf('data:image/webp') !== 0) url = c.toDataURL('image/png');
          resolve(url);
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  function baseURL() {
    return location.href.replace(/#.*$/, '').replace(/[^\/]*$/, '');
  }

  function links(data) {
    var b = baseURL(), r = 'room=' + encodeURIComponent(ROOM);
    var out = {
      admin: b + 'admin.html#' + r + '&admin=' + data.adminCode,
      overlay: b + 'overlay.html#' + r,
      order: b + 'overlay.html#' + r + '&view=order',
      captains: {}
    };
    TEAM_IDS.forEach(function (t) {
      out.captains[t] = b + 'captain.html#' + r + '&team=' + t + '&code=' + data.teams[t].code;
    });
    return out;
  }

  window.App = {
    DEMO: DEMO, ROOM: ROOM, params: params, DB: DB, Auction: Auction,
    TEAM_IDS: TEAM_IDS, TEAM_COLORS: TEAM_COLORS,
    defaultData: defaultData, normData: normData, normLive: normLive, freshLive: freshLive,
    pendingIds: pendingIds, esc: esc, remainingMs: remainingMs, fmtTime: fmtTime,
    fileToDataURL: fileToDataURL, randId: randId, links: links, toArr: toArr, clone: clone,
    setRoom: function (r) { ROOM = r; App.ROOM = r; }
  };
})();
