/* 어디지나 내 기록 — 왼쪽·오른쪽 창으로 찍은 사진 + 한 줄 이야기, 지나간 이야기 장소. 전부 이 기기 안에만.
   사진: 긴 변 1600px 로 줄여 다시 저장(EXIF 위치 정보가 빠진다) · IndexedDB 'eodijina'/'shots'.
   지나감: localStorage 'eodi_pass' (같은 장소는 6시간에 한 번만). ADR-005. */
(function () {
  'use strict';
  var DBN = 'eodijina', ST = 'shots', K_PASS = 'eodi_pass';
  var S = { db: null, shots: null, urls: {}, pend: null, cur: null, ctx: null, onChange: null };
  var $ = function (id) { return document.getElementById(id); };
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // ── IndexedDB ──
  function db() {
    if (!S.db) S.db = new Promise(function (res, rej) {
      var r = indexedDB.open(DBN, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(ST, { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return S.db;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(ST, mode), st = t.objectStore(ST), out = fn(st);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  function all() {
    if (S.shots) return Promise.resolve(S.shots);
    return tx('readonly', function (st) { return st.getAll(); }).then(function (r) {
      S.shots = (r || []).sort(function (a, b) { return a.t - b.t; }); return S.shots;
    }).catch(function () { S.shots = []; return S.shots; });
  }
  function changed() { if (S.onChange) S.onChange(); }

  // ── 지나감 ──
  function passes() { try { return JSON.parse(localStorage.getItem(K_PASS)) || []; } catch (e) { return []; } }
  function logPass(poi, side) {
    if (!poi || !poi.story || (side !== 'L' && side !== 'R')) return;
    var list = passes(), now = Date.now();
    for (var i = list.length - 1; i >= 0; i--) if (list[i].id === poi.id && now - list[i].t < 6 * 3600e3) return;
    list.push({ id: poi.id, name: poi.name, side: side, t: now });
    if (list.length > 500) list = list.slice(-500);
    try { localStorage.setItem(K_PASS, JSON.stringify(list)); } catch (e) {}
    changed();
  }

  // ── 사진 줄이기(다시 그려 저장 → EXIF 빠짐) ──
  function shrink(file, max, q) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, hh = img.naturalHeight, s = Math.min(1, max / Math.max(w, hh));
        var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(hh * s));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? res(b) : rej(new Error('blob')); }, 'image/jpeg', q);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }

  function urlOf(s, kind) {
    var k = s.id + kind;
    if (!S.urls[k]) S.urls[k] = URL.createObjectURL(kind === 't' ? s.thumb : s.img);
    return S.urls[k];
  }
  function dropUrls(id) { ['t', 'i'].forEach(function (k) { if (S.urls[id + k]) { URL.revokeObjectURL(S.urls[id + k]); delete S.urls[id + k]; } }); }

  // ── 찍기 ──
  function shoot(side, poiId) {
    var c = S.ctx ? S.ctx() : {};
    S.pend = { side: side, poiId: poiId || null, pos: c.pos || null, course: c.course, mode: c.mode, sim: !!c.sim, near: c.near || { L: [], R: [] }, t: Date.now() };
    if (!S.pend.pos && navigator.geolocation && !S.pend.sim) {
      var p = S.pend;
      navigator.geolocation.getCurrentPosition(function (q) { if (S.pend === p && !p.pos) { p.pos = { lat: q.coords.latitude, lon: q.coords.longitude }; meta(); } }, function () {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    }
    var inp = $('camIn'); inp.value = ''; inp.click();
  }

  function fillPlaces() {
    var p = S.pend, sel = $('shPlace'); sel.textContent = '';
    var seen = {}, opts = [];
    function add(poi, label) { if (!poi || seen[poi.id]) return; seen[poi.id] = 1; opts.push([poi.id, label + poi.name]); }
    if (p.poiId && window.EodiStory) add(EodiStory.byId(p.poiId), '');
    (p.near[p.side] || []).forEach(function (x) { add(x, p.side === 'L' ? '◀ ' : '▶ '); });
    var other = p.side === 'L' ? 'R' : 'L';
    (p.near[other] || []).forEach(function (x) { add(x, other === 'L' ? '◀ ' : '▶ '); });
    opts.push(['', '장소 없이 — 창밖 풍경']);
    opts.forEach(function (o) { var op = h('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
    sel.selectedIndex = 0;
  }
  function sideUi() {
    [].forEach.call(document.querySelectorAll('#shotDlg [data-side]'), function (b) {
      var on = b.getAttribute('data-side') === S.pend.side; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
  }
  function meta() {
    var p = S.pend; if (!p) return;
    $('shMeta').textContent = new Date(p.t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) +
      (p.pos ? ' · 위치 함께 남김(이 기기에만)' : ' · 위치 없음') + (p.sim ? ' · 가상 주행 중' : '');
  }

  function onFile(file) {
    if (!file || !S.pend) return;
    $('shMeta').textContent = '사진을 줄이는 중…';
    Promise.all([shrink(file, 1600, 0.85), shrink(file, 360, 0.8)]).then(function (b) {
      S.pend.img = b[0]; S.pend.thumb = b[1];
      if (S.pend.prev) URL.revokeObjectURL(S.pend.prev);
      S.pend.prev = URL.createObjectURL(b[0]);
      $('shImg').src = S.pend.prev;
      $('shNote').value = '';
      fillPlaces(); sideUi(); meta();
      if (!$('shotDlg').open) $('shotDlg').showModal();
    }).catch(function () { alert('사진을 읽지 못했습니다'); S.pend = null; });
  }

  function save() {
    var p = S.pend; if (!p || !p.img) return;
    var pid = $('shPlace').value, poi = pid && window.EodiStory ? EodiStory.byId(pid) : null;
    if (!poi && pid) (p.near.L || []).concat(p.near.R || []).forEach(function (x) { if (x.id === pid) poi = x; });
    var rec = {
      id: 'shot' + p.t + Math.random().toString(36).slice(2, 6), t: p.t, side: p.side, mode: p.mode || '', sim: p.sim,
      lat: p.pos ? +p.pos.lat.toFixed(5) : null, lon: p.pos ? +p.pos.lon.toFixed(5) : null, course: p.course == null ? null : Math.round(p.course),
      poiId: poi ? poi.id : null, poiName: poi ? poi.name : '', note: $('shNote').value.trim(), img: p.img, thumb: p.thumb
    };
    tx('readwrite', function (st) { st.put(rec); }).then(function () {
      if (S.shots) S.shots.push(rec);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      close(); changed();
    }).catch(function () { alert('저장 공간이 모자라 남기지 못했습니다'); });
  }
  function close() {
    if (S.pend && S.pend.prev) URL.revokeObjectURL(S.pend.prev);
    S.pend = null; $('shImg').removeAttribute('src');
    if ($('shotDlg').open) $('shotDlg').close();
  }

  // ── 보기 ──
  var MODE = { car: '🚗', bus: '🚌', train: '🚄', plane: '✈️' };
  function when(t, long) {
    return new Date(t).toLocaleString('ko-KR', long ? { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
  }
  function view(s) {
    S.cur = s;
    $('vImg').src = urlOf(s, 'i'); $('vImg').alt = s.note || s.poiName || '내 사진';
    $('vTitle').textContent = (s.side === 'L' ? '◀ ' : '') + (s.poiName || '창밖 풍경') + (s.side === 'R' ? ' ▶' : '');
    $('vNote').textContent = s.note || '';
    $('vMeta').textContent = when(s.t, true) + ' · ' + (s.side === 'L' ? '왼쪽 창' : '오른쪽 창') + (MODE[s.mode] ? ' · ' + MODE[s.mode] : '') + (s.sim ? ' · 가상 주행' : '');
    $('vPlace').hidden = !(s.poiId && window.EodiStory && EodiStory.byId(s.poiId));
    $('vShare').hidden = !(navigator.canShare && window.File);
    $('viewer').showModal();
  }

  function forPlace(id) { return all().then(function (l) { return l.filter(function (s) { return s.poiId === id; }); }); }

  // ── 내 여정 띠 ──
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function renderStrip(el, countEl) {
    return all().then(function (shots) {
      var ps = passes();
      var items = shots.map(function (s) { return { k: 's', t: s.t, side: s.side, s: s }; })
        .concat(ps.map(function (p) { return { k: 'p', t: p.t, side: p.side, p: p }; }))
        .sort(function (a, b) { return a.t - b.t; });
      if (countEl) countEl.textContent = '사진 ' + shots.length + ' · 지나간 이야기 ' + ps.length;
      el.textContent = '';
      if (!items.length) {
        el.appendChild(h('div', 'emptyj', '아직 비어 있습니다. 창밖이 마음에 들면 위의 「📷 왼쪽 찍기 / 오른쪽 찍기」를 누르세요. 이야기가 있는 장소를 지나가면 여기에 저절로 쌓입니다.'));
        return;
      }
      var groups = {}, order = [];
      items.forEach(function (it) { var k = dayKey(it.t); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(it); });
      order.reverse().slice(0, 30).forEach(function (k) {
        var g = groups[k];
        el.appendChild(h('div', 'day', new Date(g[0].t).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })));
        var ol = h('ol');
        g.forEach(function (it) {
          var li = h('li', it.side === 'L' ? 'L' : 'R');
          li.appendChild(h('span', 'when', when(it.t) + (it.k === 's' && MODE[it.s.mode] ? ' ' + MODE[it.s.mode] : '')));
          if (it.k === 's') {
            var s = it.s, img = h('img'); img.alt = s.note || s.poiName || '내 사진'; img.loading = 'lazy'; img.src = urlOf(s, 't');
            li.appendChild(h('span', 'pl', s.poiName || '창밖 풍경'));
            li.appendChild(img);
            if (s.note) li.appendChild(h('span', 'ln', s.note));
            li.addEventListener('click', function () { view(s); });
          } else {
            var poi = window.EodiStory && EodiStory.byId(it.p.id);
            li.appendChild(h('span', 'pl', it.p.name));
            li.appendChild(h('span', 'ln', poi && poi.hook ? poi.hook.split(/\.\s/)[0] : '지나감'));
            li.addEventListener('click', function () { if (poi) EodiStory.openPlace(poi, { side: it.side }); });
          }
          ol.appendChild(li);
        });
        el.appendChild(ol);
      });
    });
  }

  function counts() { return all().then(function (l) { return { shots: l.length, passes: passes().length }; }); }
  function clearAll() {
    return tx('readwrite', function (st) { st.clear(); }).then(function () {
      (S.shots || []).forEach(function (s) { dropUrls(s.id); });
      S.shots = []; try { localStorage.removeItem(K_PASS); } catch (e) {}
      changed();
    });
  }

  function init(opt) {
    S.ctx = opt.ctx; S.onChange = opt.onChange;
    $('camIn').addEventListener('change', function () { onFile(this.files && this.files[0]); });
    [].forEach.call(document.querySelectorAll('[data-shoot]'), function (b) { b.addEventListener('click', function () { shoot(b.getAttribute('data-shoot')); }); });
    [].forEach.call(document.querySelectorAll('#shotDlg [data-side]'), function (b) {
      b.addEventListener('click', function () { if (!S.pend) return; S.pend.side = b.getAttribute('data-side'); sideUi(); fillPlaces(); });
    });
    $('shSave').addEventListener('click', save);
    $('shCancel').addEventListener('click', close);
    $('shotDlg').addEventListener('cancel', function () { close(); });
    $('vDel').addEventListener('click', function () {
      var s = S.cur; if (!s || !confirm('이 사진과 한 줄 이야기를 지울까요? 되돌릴 수 없습니다.')) return;
      tx('readwrite', function (st) { st.delete(s.id); }).then(function () {
        dropUrls(s.id); if (S.shots) S.shots = S.shots.filter(function (x) { return x.id !== s.id; });
        $('viewer').close(); changed();
      });
    });
    $('vShare').addEventListener('click', function () {
      var s = S.cur; if (!s) return;
      var f = new File([s.img], 'eodijina-' + new Date(s.t).toISOString().slice(0, 16).replace(/[:T]/g, '') + '.jpg', { type: 'image/jpeg' });
      var data = { files: [f], title: s.poiName || '어디지나', text: s.note || '' };
      if (navigator.canShare && navigator.canShare(data)) navigator.share(data).catch(function () {});
      else alert('이 기기에서는 사진 보내기를 지원하지 않습니다');
    });
    $('vPlace').addEventListener('click', function () {
      var s = S.cur, p = s && window.EodiStory && EodiStory.byId(s.poiId);
      if (p) { $('viewer').close(); EodiStory.openPlace(p, { side: s.side }); }
    });
  }

  window.EodiJournal = {
    init: init, shoot: shoot, logPass: logPass, renderStrip: renderStrip, forPlace: forPlace,
    thumbUrl: function (s) { return urlOf(s, 't'); }, view: view, counts: counts, clearAll: clearAll
  };
})();
