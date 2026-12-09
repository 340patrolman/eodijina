/* 어디지나 화면 — 계산은 engine.js(Eodi), 여기는 GPS·목록·선 지도·저장만. */
(function () {
  'use strict';
  var VERSION = 'v0.3.0';
  var E = window.Eodi;
  var $ = function (id) { return document.getElementById(id); };
  var K_MINE = 'eodi_mine', K_TRACK = 'eodi_track', K_MODE = 'eodi_mode';
  var TRACK_MAX = 20000;
  var PLANE_ALT_GUESS = 10000;

  var S = {
    mode: localStorage.getItem(K_MODE) || 'train',
    running: false, watchId: null, replayTimer: null, replayName: '',
    tracker: new E.CourseTracker(30), alt: null,
    rec: false, track: loadJSON(K_TRACK, []),
    mine: loadJSON(K_MINE, []), demo: [], trail: [],
    wake: null, lastR: null
  };

  function loadJSON(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v || d; } catch (e) { return d; } }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { setStatus('저장 공간이 모자랍니다'); } }
  function allPois() { return S.mine.concat(S.demo, window.EodiStory ? EodiStory.places : []); }

  function fmtDist(m) { return m >= 10000 ? Math.round(m / 1000) + ' km' : m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m'; }
  function fmtEta(s) { if (s == null) return ''; if (s < 60) return Math.round(s) + '초 뒤'; if (s < 3600) return Math.round(s / 60) + '분 뒤'; return (s / 3600).toFixed(1) + '시간 뒤'; }
  var DIRS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
  function dirName(c) { return DIRS[Math.round(c / 45) % 8]; }

  function setStatus(t, live) { var el = $('status'); el.textContent = t; el.className = 'status' + (live ? ' live' : ''); }

  // ── 위치 하나 들어옴(GPS 또는 다시 돌리기) ──
  function onFix(fix) {
    var st = S.tracker.update(fix);
    if (fix.alt != null) S.alt = fix.alt;
    S.trail.push({ lat: fix.lat, lon: fix.lon });
    if (S.trail.length > 400) S.trail.shift();
    if (S.rec && !fix.replay) {
      S.track.push({ lat: +fix.lat.toFixed(6), lon: +fix.lon.toFixed(6), t: fix.t, alt: fix.alt == null ? null : Math.round(fix.alt), acc: fix.acc == null ? null : Math.round(fix.acc) });
      if (S.track.length > TRACK_MAX) S.track.shift();
      if (S.track.length % 10 === 0) saveJSON(K_TRACK, S.track);
    }
    render(st, fix);
  }

  function altFor() { return S.mode === 'plane' ? (S.alt != null && S.alt > 100 ? S.alt : PLANE_ALT_GUESS) : 0; }

  function render(st, fix) {
    var head = (fix.replay ? '▶ 다시 돌리기 ' + S.replayName + ' · ' : '● GPS · ');
    if (st.course == null) {
      setStatus(head + '진행 방향을 잡는 중 — 조금 움직여야 합니다' + (fix.acc ? ' · 정확도 ' + Math.round(fix.acc) + ' m' : ''), true);
      drawMap(st, null); return;
    }
    var kmh = st.speed * 3.6;
    var extra = S.mode === 'plane' ? ' · 고도 ' + Math.round(altFor()).toLocaleString() + ' m' + (S.alt == null || S.alt <= 100 ? '(GPS 고도 없음 → 가정)' : '') : '';
    setStatus(head + dirName(st.course) + '쪽 ' + Math.round(st.course) + '° · ' + Math.round(kmh) + ' km/h' + (fix.acc ? ' · 정확도 ' + Math.round(fix.acc) + ' m' : '') + extra, true);
    var r = E.classify(st.pos, st.course, st.speed, allPois(), { mode: S.mode, altM: altFor() });
    S.lastR = r;
    if (!fix.replay && window.EodiJournal) ['L', 'R'].forEach(function (k) { r[k].forEach(function (it) { if (it.poi.story === true) EodiJournal.logPass(it.poi, k); }); });
    fillList('listL', r.L.slice(0, 8), false);
    fillList('listR', r.R.slice(0, 8), false);
    // 곧 지나감 = 아직 옆을 지나지 않은(앞 거리 > 0) 보이는 대상 전부, 가까운 시간 순
    var soon = r.F.concat(r.L, r.R).filter(function (x) { return x.along > 0 && x.eta != null; }).sort(function (a, b) { return (a.eta == null ? 1e12 : a.eta) - (b.eta == null ? 1e12 : b.eta); });
    fillList('listF', soon.slice(0, 3), true);
    drawMap(st, r);
  }

  function fillList(id, items, soon) {
    var ol = $(id); ol.textContent = '';
    if (!items.length) { var e = document.createElement('li'); e.className = 'empty'; e.textContent = soon ? '앞쪽에 곧 지나갈 것 없음' : '보이는 거리 안에 없음'; ol.appendChild(e); return; }
    items.forEach(function (it) {
      var li = document.createElement('li');
      var nm = document.createElement('span'); nm.className = 'nm';
      if (soon) { var tg = document.createElement('span'); tg.className = it.upSide === 'L' ? 'tagL' : 'tagR'; tg.textContent = it.upSide === 'L' ? '◀ 왼쪽 ' : '오른쪽 ▶ '; nm.appendChild(tg); }
      nm.appendChild(document.createTextNode(it.poi.name));
      var sub = document.createElement('span'); sub.className = 'sub';
      sub.textContent = soon ? fmtEta(it.eta) + ' · 앞 ' + fmtDist(it.along) + ' · 옆 ' + fmtDist(Math.abs(it.cross)) : fmtDist(it.dist) + (it.poi.kind ? ' · ' + it.poi.kind : '');
      li.appendChild(nm);
      if (it.poi.story === true && window.EodiStory) {
        var hk = document.createElement('span'); hk.className = 'hook'; hk.textContent = EodiStory.arc(it.poi); li.appendChild(hk);
        sub.appendChild(document.createTextNode(' '));
        sub.appendChild(EodiStory.chips(it.poi));
      }
      li.appendChild(sub);
      li.addEventListener('click', function () { showDetail(it); });
      ol.appendChild(li);
    });
  }

  function showDetail(it) {
    var p = it.poi, side = it.side === 'F' ? it.upSide : it.side;
    var ctx = { side: side, distText: fmtDist(it.dist) + (it.eta != null && it.along > 0 ? ' · ' + fmtEta(it.eta) + ' 옆을 지남' : '') };
    if (p.story === true) { EodiStory.openPlace(p, ctx); return; }
    EodiStory.openPlace({ id: p.id, name: p.name, kind: (p.kind || '') + (p.mine ? ' · 내 점' : '') + (p.demo ? ' · 시험용 가짜 점' : ''),
      storyText: p.story || '아직 이야기가 없습니다.', now: p.more || '', src: p.src || '' }, ctx);
  }

  // ── 선 지도: 진행 방향이 위 ──
  function drawMap(st, r) {
    var cv = $('map'), dpr = window.devicePixelRatio || 1, size = cv.clientWidth || 300;
    if (cv.width !== Math.round(size * dpr)) { cv.width = Math.round(size * dpr); cv.height = Math.round(size * dpr); }
    var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, size, size);
    var cx = size / 2, cy = size * 0.62;
    var radM = E.visibleKm(S.mode, 'mid', altFor()) * 1000 || 5000;
    var sc = (size * 0.55) / radM;
    var css = getComputedStyle(document.documentElement);
    var cL = css.getPropertyValue('--L').trim(), cR = css.getPropertyValue('--R').trim(), cLine = css.getPropertyValue('--line').trim(), cDim = css.getPropertyValue('--dim').trim(), cText = css.getPropertyValue('--text').trim(), cAcc = css.getPropertyValue('--accent').trim(), cHis = css.getPropertyValue('--history').trim();   /* v0.2.0 낮·밤 둘 다 변수에서 */
    g.strokeStyle = cLine; g.lineWidth = 1;
    [0.5, 1].forEach(function (f) { g.beginPath(); g.arc(cx, cy, radM * f * sc, 0, Math.PI * 2); g.stroke(); });
    g.fillStyle = cDim; g.font = '12px system-ui'; g.fillText(fmtDist(radM), cx + 4, cy - radM * sc + 14);
    g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, size); g.stroke();
    if (!st || !st.pos) return;
    var course = st.course || 0;
    function xy(p) {
      var d = E.distance(st.pos, p), b = (E.bearing(st.pos, p) - course) * Math.PI / 180;
      return [cx + Math.sin(b) * d * sc, cy - Math.cos(b) * d * sc];
    }
    if (S.trail.length > 1) {
      g.strokeStyle = cDim; g.lineWidth = 2; g.beginPath();
      S.trail.forEach(function (p, i) { var q = xy(p); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
      g.stroke();
    }
    if (r) {
      ['L', 'R', 'F', 'B'].forEach(function (k) {
        r[k].forEach(function (it) {
          var q = xy(it.poi); var col = (k === 'L' || (k !== 'R' && it.upSide === 'L')) ? cL : cR;
          g.fillStyle = col; g.beginPath(); g.arc(q[0], q[1], it.poi.size === 'big' ? 7 : 5, 0, Math.PI * 2); g.fill();
          if (it.poi.story === true) { g.strokeStyle = cHis; g.lineWidth = 2; g.beginPath(); g.arc(q[0], q[1], (it.poi.size === 'big' ? 7 : 5) + 4, 0, Math.PI * 2); g.stroke(); }
          g.fillStyle = cText; g.font = '13px system-ui'; g.fillText(it.poi.name, q[0] + 9, q[1] + 4);
        });
      });
    }
    g.fillStyle = cAcc; g.beginPath(); g.moveTo(cx, cy - 12); g.lineTo(cx - 8, cy + 9); g.lineTo(cx, cy + 4); g.lineTo(cx + 8, cy + 9); g.closePath(); g.fill();
  }

  // ── 시작·멈춤 ──
  function start() {
    if (!('geolocation' in navigator)) { setStatus('이 브라우저는 위치를 받을 수 없습니다'); return; }
    stopReplay();
    S.tracker = new E.CourseTracker(S.mode === 'plane' ? 200 : 30); S.trail = [];
    S.watchId = navigator.geolocation.watchPosition(function (p) {
      onFix({ lat: p.coords.latitude, lon: p.coords.longitude, t: p.timestamp, alt: p.coords.altitude, acc: p.coords.accuracy });
    }, function (err) {
      setStatus('위치 오류: ' + (err.code === 1 ? '위치 권한이 꺼져 있습니다' : err.code === 3 ? '시간 초과 — 창가로 폰을 옮겨 보세요' : '위치를 못 받음'));
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    S.running = true; $('go').textContent = '멈춤'; $('go').classList.add('on');
    setStatus('GPS 를 기다리는 중 — 비행기·기차에서는 창가가 잘 잡힙니다', true);
    keepAwake(true);
  }
  function stop() {
    if (S.watchId != null) navigator.geolocation.clearWatch(S.watchId);
    S.watchId = null; stopReplay(); S.running = false;
    $('go').textContent = '시작'; $('go').classList.remove('on');
    if (S.rec) saveJSON(K_TRACK, S.track);
    setStatus('멈춤'); keepAwake(false);
  }
  function keepAwake(on) {
    if (!('wakeLock' in navigator)) return;
    if (on) navigator.wakeLock.request('screen').then(function (w) { S.wake = w; }).catch(function () {});
    else if (S.wake) { S.wake.release(); S.wake = null; }
  }

  // ── 다시 돌리기(기록한 궤적) — 10배속 ──
  function replay(points, name, speedup) {
    stop(); if (!points || points.length < 2) { setStatus('궤적 점이 모자랍니다'); return; }
    S.tracker = new E.CourseTracker(S.mode === 'plane' ? 200 : 30); S.trail = []; S.replayName = name || '';
    var i = 0; speedup = speedup || 10;
    S.running = true; $('go').textContent = '멈춤'; $('go').classList.add('on');
    function step() {
      var p = points[i];
      onFix({ lat: p.lat, lon: p.lon, t: p.t, alt: p.alt, acc: p.acc, replay: true });
      i++;
      if (i >= points.length) { S.replayTimer = null; setStatus('다시 돌리기 끝 · ' + points.length + '점'); S.running = false; $('go').textContent = '시작'; $('go').classList.remove('on'); return; }
      var wait = Math.max(30, Math.min(2000, (points[i].t - p.t) / speedup));
      S.replayTimer = setTimeout(step, wait);
    }
    step();
  }
  function stopReplay() { if (S.replayTimer) { clearTimeout(S.replayTimer); S.replayTimer = null; } }

  // ── 시험 주행: 북쪽으로 곧게 가는 가짜 궤적 + 양옆 가짜 점(실제 장소 아님) ──
  function demo() {
    var o = { lat: 36.0, lon: 128.0 }, pts = [], t = Date.now();
    var v = { car: 25, bus: 20, train: 70, plane: 250 }[S.mode] || 25;
    var limit = E.visibleKm(S.mode, 'mid', S.mode === 'plane' ? PLANE_ALT_GUESS : 0) * 1000;
    for (var k = 0; k <= 120; k++) { var q = E.destination(o, 10 + k * 0.1, v * 5 * k); pts.push({ lat: q.lat, lon: q.lon, t: t + k * 5000, alt: S.mode === 'plane' ? PLANE_ALT_GUESS : null }); }
    var total = v * 5 * 120;
    S.demo = [];
    ['가', '나', '다', '라', '마', '바'].forEach(function (c, n) {
      var along = total * (0.15 + n * 0.14), sideB = n % 2 ? 280 : 100;
      var base = E.destination(o, 12, along), q = E.destination(base, sideB, limit * 0.45);
      S.demo.push({ id: 'demo' + n, name: '시험 점 ' + c, lat: q.lat, lon: q.lon, size: 'mid', kind: '시험', demo: true,
        story: '시험용 가짜 점입니다. 실제 장소가 아닙니다.', more: '좌·우 목록과 「곧 지나감」이 제대로 바뀌는지 보는 용도입니다.' });
    });
    replay(pts, '(시험)');
  }

  // ── 규슈 이야기 길: 실제 이야기 장소 옆을 지나는 가상 궤적(직선 이음 · 실제 노선 아님) ──
  function demoKyushu() {
    var way = [{ lat: 33.66, lon: 130.40 }, { lat: 33.50, lon: 130.36 }, { lat: 33.20, lon: 129.95 }, { lat: 33.30, lon: 129.86 }];
    var v = { car: 25, bus: 20, train: 70, plane: 250 }[S.mode] || 25, step = v * 5, pts = [], t = Date.now();
    for (var w = 0; w + 1 < way.length; w++) {
      var a = way[w], b = way[w + 1], d = E.distance(a, b), c = E.bearing(a, b), n = Math.max(1, Math.round(d / step));
      for (var k = 0; k < n; k++) { var q = E.destination(a, c, d * k / n); pts.push({ lat: q.lat, lon: q.lon, t: t, alt: S.mode === 'plane' ? PLANE_ALT_GUESS : null }); t += 5000; }
    }
    pts.push({ lat: way[3].lat, lon: way[3].lon, t: t, alt: S.mode === 'plane' ? PLANE_ALT_GUESS : null });
    S.demo = [];
    EodiStory.load().then(function () { replay(pts, '(규슈 이야기 길 · 가상)', 25); });
  }

  // ── 내 점 ──
  function addMine(lat, lon, name) {
    S.mine.push({ id: 'mine' + Date.now(), name: name || '내 점 ' + (S.mine.length + 1), lat: lat, lon: lon, size: 'mid', kind: '내 점', mine: true });
    saveJSON(K_MINE, S.mine); counts();
  }
  function counts() { $('counts').textContent = '내 점 ' + S.mine.length + '개 · 저장된 궤적 ' + S.track.length + '점' + (S.rec ? ' · 기록 중' : ''); }

  // ── 이어 붙이기 ──
  $('ver').textContent = VERSION;
  $('mode').value = S.mode;
  $('mode').addEventListener('change', function () { S.mode = this.value; localStorage.setItem(K_MODE, S.mode); if (S.running && !S.replayTimer) { stop(); start(); } });
  $('go').addEventListener('click', function () { S.running ? stop() : start(); });
  $('addHere').addEventListener('click', function () {
    var p = S.tracker.last;
    if (p) { addMine(p.lat, p.lon, prompt('점 이름', '') || ''); return; }
    navigator.geolocation.getCurrentPosition(function (q) { addMine(q.coords.latitude, q.coords.longitude, prompt('점 이름', '') || ''); },
      function () { setStatus('위치를 못 받아 점을 못 넣었습니다'); }, { enableHighAccuracy: true, timeout: 20000 });
  });
  $('addText').addEventListener('click', function () {
    var t = prompt('위도, 경도, 이름 (예: 36.1, 128.2, 우리 동네 산)', '');
    if (!t) return;
    var m = t.split(','); var lat = parseFloat(m[0]), lon = parseFloat(m[1]);
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) { alert('위도·경도를 읽지 못했습니다'); return; }
    addMine(lat, lon, m.slice(2).join(',').trim());
  });
  $('recBtn').addEventListener('click', function () {
    S.rec = !S.rec; this.textContent = S.rec ? '⏹ 궤적 기록 끄기' : '⏺ 궤적 기록 켜기';
    if (S.rec && !confirm('새로 기록할까요? (취소 = 이어서 기록)')) { /* 이어서 */ } else if (S.rec) { S.track = []; }
    saveJSON(K_TRACK, S.track); counts();
  });
  $('saveTrack').addEventListener('click', function () {
    if (!S.track.length) { alert('저장된 궤적이 없습니다'); return; }
    var blob = new Blob([JSON.stringify({ app: 'eodijina', version: VERSION, mode: S.mode, points: S.track })], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'eodijina-track-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  });
  $('loadTrack').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (txt) {
      var j = JSON.parse(txt); var pts = Array.isArray(j) ? j : j.points;
      if (j.mode) { S.mode = j.mode; $('mode').value = j.mode; }
      replay(pts, f.name);
    }).catch(function () { alert('궤적 파일을 읽지 못했습니다'); });
    this.value = '';
  });
  $('demo').addEventListener('click', demo);
  $('demoKyushu').addEventListener('click', demoKyushu);
  $('clearMine').addEventListener('click', function () { if (confirm('내 점 ' + S.mine.length + '개를 지울까요? 되돌릴 수 없습니다.')) { S.mine = []; saveJSON(K_MINE, S.mine); counts(); } });
  window.addEventListener('resize', function () { drawMap(S.tracker.state(), null); });

  // ── v0.2.0 낮·밤 · 설정(앱 주소 QR) ──
  var APP_URL = 'https://340patrolman.github.io/eodijina/';   // 공개 배포 주소 고정(시험 서버에서 열어도 QR 은 이 주소)
  function themeUi() {
    var t = window.EodiTheme ? EodiTheme.get() : 'dark', b = $('themeBtn'), to = t === 'light' ? '밤 화면으로' : '낮 화면으로';
    b.textContent = t === 'light' ? '🌙' : '☀️'; b.setAttribute('aria-label', to); b.title = to;
    [].forEach.call(document.querySelectorAll('[data-theme-set]'), function (x) { x.classList.toggle('on', x.getAttribute('data-theme-set') === t); x.setAttribute('aria-pressed', String(x.getAttribute('data-theme-set') === t)); });
  }
  $('themeBtn').addEventListener('click', function () { if (window.EodiTheme) EodiTheme.toggle(); });
  [].forEach.call(document.querySelectorAll('[data-theme-set]'), function (x) { x.addEventListener('click', function () { if (window.EodiTheme) EodiTheme.set(x.getAttribute('data-theme-set')); }); });
  document.addEventListener('eodi-theme', function () { themeUi(); drawMap(S.tracker.state(), null); });
  themeUi();
  $('setBtn').addEventListener('click', function () {
    $('appUrl').textContent = APP_URL; $('setVer').textContent = '어디지나 ' + VERSION;
    if (!(window.EodiQR && EodiQR.draw($('qr'), APP_URL, 232))) $('appUrl').textContent = APP_URL + ' (QR 을 그리지 못했습니다)';
    $('shareUrl').hidden = !navigator.share; themeUi(); instUi(); $('settings').showModal();
    EodiJournal.counts().then(function (c) { $('setRec').textContent = '사진 ' + c.shots + '장 · 지나간 이야기 ' + c.passes + '곳 — 이 기기에만 있습니다.'; });
  });
  // ── 앱으로 설치(안드로이드·PC = 설치 창 · 아이폰 = 홈 화면에 추가 안내) ──
  var INST = { evt: null };
  function osKind() {
    var u = navigator.userAgent || '', iosLike = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1);
    if (iosLike) return 'ios'; if (/Android/.test(u)) return 'android'; if (/Macintosh/.test(u)) return 'mac'; return 'pc';
  }
  function installed() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function instUi() {
    var os = osKind();
    [].forEach.call(document.querySelectorAll('#instHow .ip'), function (x) { x.classList.toggle('here', x.getAttribute('data-os') === os); });
    $('instBtn').hidden = !INST.evt || installed();
    $('instState').textContent = installed() ? '✔ 이미 앱으로 설치되어 열려 있습니다.'
      : INST.evt ? '아래 단추 하나로 이 기기에 설치됩니다.'
      : os === 'ios' ? '아이폰·아이패드는 사파리에서 「홈 화면에 추가」로 설치합니다.'
      : '이 브라우저는 설치 단추를 주지 않았습니다. 아래 방법대로 하시거나, 크롬·엣지로 열어 주세요.';
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); INST.evt = e; instUi(); });
  window.addEventListener('appinstalled', function () { INST.evt = null; instUi(); });
  $('instBtn').addEventListener('click', function () {
    if (!INST.evt) return; INST.evt.prompt();
    INST.evt.userChoice.then(function () { INST.evt = null; instUi(); });
  });
  $('copyUrl').addEventListener('click', function () {
    var done = function () { $('copyUrl').textContent = '✔ 복사했습니다'; setTimeout(function () { $('copyUrl').textContent = '📋 주소 복사'; }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(APP_URL).then(done, function () { prompt('주소를 길게 눌러 복사하세요', APP_URL); });
    else prompt('주소를 길게 눌러 복사하세요', APP_URL);
  });
  $('shareUrl').addEventListener('click', function () { if (navigator.share) navigator.share({ title: '어디지나', text: '이동 중 왼쪽·오른쪽 창밖 안내', url: APP_URL }).catch(function () {}); });

  $('clearJournal').addEventListener('click', function () {
    EodiJournal.counts().then(function (c) {
      if (!confirm('사진 ' + c.shots + '장과 지나간 기록 ' + c.passes + '곳을 모두 지울까요? 되돌릴 수 없습니다.')) return;
      EodiJournal.clearAll().then(function () { $('setRec').textContent = '모두 지웠습니다.'; });
    });
  });
  function nearOf(k) { return S.lastR ? S.lastR[k].map(function (x) { return x.poi; }) : []; }
  EodiJournal.init({
    ctx: function () {
      var st = S.tracker.state(), sim = !!S.replayTimer, fresh = st.pos && (sim || Date.now() - st.pos.t < 120000);
      var near = { L: nearOf('L'), R: nearOf('R') };
      if (S.lastR) S.lastR.F.forEach(function (x) { near[x.upSide].push(x.poi); });
      return { pos: fresh ? { lat: st.pos.lat, lon: st.pos.lon } : null, course: st.course, mode: S.mode, sim: sim, near: near };
    },
    onChange: function () { EodiJournal.renderStrip($('strip'), $('jCount')); }
  });
  EodiJournal.renderStrip($('strip'), $('jCount'));
  EodiStory.load().then(function () { EodiStory.renderBrowse($('browse')); EodiJournal.renderStrip($('strip'), $('jCount')); });
  counts(); drawMap(null, null);
  fillList('listL', [], false); fillList('listR', [], false); fillList('listF', [], true);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
