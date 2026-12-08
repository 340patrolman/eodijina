/* 어디지나 좌·우 판정 엔진 — 화면(DOM)을 만지지 않는 순수 계산만 둔다. ADR-002 참조.
   좌표 {lat, lon} 도 단위, 거리 m, 각도 도(북=0, 시계 방향). */
(function (root) {
  'use strict';
  var R = 6371008.8; // 지구 평균 반지름(m)
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;

  function norm360(a) { a = a % 360; return a < 0 ? a + 360 : a; }
  // (-180, 180]
  function norm180(a) { a = norm360(a); return a > 180 ? a - 360 : a; }

  function distance(a, b) {
    var p1 = a.lat * D2R, p2 = b.lat * D2R;
    var dp = (b.lat - a.lat) * D2R, dl = (b.lon - a.lon) * D2R;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function bearing(a, b) {
    var p1 = a.lat * D2R, p2 = b.lat * D2R, dl = (b.lon - a.lon) * D2R;
    var y = Math.sin(dl) * Math.cos(p2);
    var x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return norm360(Math.atan2(y, x) * R2D);
  }

  function destination(a, brg, dist) {
    var d = dist / R, t = brg * D2R, p1 = a.lat * D2R, l1 = a.lon * D2R;
    var p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(t));
    var l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return { lat: p2 * R2D, lon: norm180(l2 * R2D) };
  }

  // 상대각 → 쪽. front: 앞·뒤로 칠 폭(±도)
  function side(rel, front) {
    if (front == null) front = 15;
    if (Math.abs(rel) <= front) return 'F';
    if (Math.abs(rel) >= 180 - front) return 'B';
    return rel > 0 ? 'R' : 'L';
  }

  // 구면 위 진행선 기준 옆 거리·앞 거리(m)
  function trackOffsets(pos, course, target) {
    var d = distance(pos, target);
    var rel = norm180(bearing(pos, target) - course);
    var xt = Math.asin(Math.sin(d / R) * Math.sin(rel * D2R)) * R;
    var c = Math.cos(xt / R);
    var at = Math.acos(Math.max(-1, Math.min(1, Math.cos(d / R) / (c || 1e-12)))) * R;
    if (Math.cos(rel * D2R) < 0) at = -at;
    return { dist: d, rel: rel, cross: xt, along: at };
  }

  // 기하 수평선 거리(km) — 3.57·√고도(m). 대기 굴절 무시.
  function horizonKm(altM) { return altM > 0 ? 3.57 * Math.sqrt(altM) : 0; }

  // 탈것·크기별 보이는 거리 한계(km) — 설계값(실측 아님). 비행기는 수평선으로 다시 자른다.
  var LIMIT = {
    car:   { big: 15, mid: 5, small: 1.5 },
    bus:   { big: 15, mid: 5, small: 1.5 },
    train: { big: 20, mid: 6, small: 2 },
    plane: { big: 400, mid: 40, small: 8 }
  };
  function visibleKm(mode, size, altM) {
    var t = LIMIT[mode] || LIMIT.car;
    var v = t[size] || t.mid;
    if (mode === 'plane') v = Math.min(v, horizonKm(altM || 0));
    return v;
  }

  // GPS 점들로 진행 방향 잡기. minMove(m) 이상 움직였을 때만 방향을 갱신한다.
  function CourseTracker(minMove) {
    this.minMove = minMove || 30;
    this.anchor = null; this.course = null; this.speed = 0; this.last = null;
  }
  CourseTracker.prototype.update = function (fix) {
    if (!this.anchor) { this.anchor = fix; this.last = fix; return this.state(); }
    var d = distance(this.anchor, fix);
    if (d >= this.minMove) {
      this.course = bearing(this.anchor, fix);
      var dt = (fix.t - this.anchor.t) / 1000;
      this.speed = dt > 0 ? d / dt : this.speed;
      this.anchor = fix;
    }
    this.last = fix;
    return this.state();
  };
  CourseTracker.prototype.state = function () {
    return { course: this.course, speed: this.speed, pos: this.last };
  };

  // 지금 자리·방향에서 보이는 대상을 좌·우·앞으로 나눈다.
  // poi: {id, name, lat, lon, size:'big'|'mid'|'small'}
  function classify(pos, course, speed, pois, opt) {
    opt = opt || {};
    var mode = opt.mode || 'car', alt = opt.altM || 0;
    var out = { L: [], R: [], F: [], B: [] };
    for (var i = 0; i < pois.length; i++) {
      var p = pois[i];
      var o = trackOffsets(pos, course, p);
      if (o.dist > visibleKm(mode, p.size, alt) * 1000) continue;
      var s = side(o.rel, opt.front);
      // upSide: 앞에 있는 대상이 지나갈 때 보일 쪽(옆 거리 부호) — 「3분 뒤 오른쪽」 알림용
      var item = { poi: p, side: s, upSide: o.cross >= 0 ? 'R' : 'L', dist: o.dist, rel: o.rel, along: o.along, cross: o.cross,
        eta: (o.along > 0 && speed > 0.5) ? o.along / speed : null };
      out[s].push(item);
    }
    ['L', 'R', 'F', 'B'].forEach(function (k) { out[k].sort(function (a, b) { return a.dist - b.dist; }); });
    return out;
  }

  // 경로(점 목록)를 따라가며 좌·우에 보일 대상 수를 센다 — 창가 추천용.
  function sideTally(route, pois, opt) {
    opt = opt || {};
    var seen = {}, n = { L: 0, R: 0 };
    for (var i = 0; i + 1 < route.length; i++) {
      var c = bearing(route[i], route[i + 1]);
      var r = classify(route[i], c, 0, pois, opt);
      ['L', 'R'].forEach(function (k) {
        r[k].forEach(function (it) { if (!seen[it.poi.id]) { seen[it.poi.id] = k; n[k]++; } });
      });
    }
    return { L: n.L, R: n.R, pick: n.L === n.R ? null : (n.L > n.R ? 'L' : 'R') };
  }

  root.Eodi = {
    distance: distance, bearing: bearing, destination: destination,
    norm180: norm180, side: side, trackOffsets: trackOffsets,
    horizonKm: horizonKm, visibleKm: visibleKm, CourseTracker: CourseTracker,
    classify: classify, sideTally: sideTally, LIMIT: LIMIT
  };
})(typeof window !== 'undefined' ? window : this);
