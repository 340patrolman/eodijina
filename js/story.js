/* 어디지나 이야기 — 장소 자료(data/places.json)를 읽고, 장소 카드(지형 · 시간의 겹 · 지금 · 내 기록)와 이야기 줄을 그린다.
   글은 모두 textContent 로만 넣는다(자료에 태그가 섞여도 그대로 글자로 보임). */
(function () {
  'use strict';
  var S = { places: [], byId: {}, chains: [], chainById: {}, ready: null };

  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function load() {
    if (S.ready) return S.ready;
    S.ready = fetch('data/places.json').then(function (r) { return r.json(); }).then(function (d) {
      S.places = (d.places || []).map(function (p) { p.story = true; return p; });
      S.places.forEach(function (p) { S.byId[p.id] = p; });
      S.chains = d.chains || [];
      S.chains.forEach(function (c) { S.chainById[c.id] = c; });
      return S.places;
    }).catch(function () { S.places = []; return S.places; });
    return S.ready;
  }

  // 목록에 붙일 작은 표 — 이 장소에 어떤 겹이 있는지
  function chips(p, mineCount) {
    var w = h('span', 'chips');
    if (p.terrain) w.appendChild(h('span', 'chip t', '지형'));
    if (p.timeline && p.timeline.length) w.appendChild(h('span', 'chip h', '역사'));
    if (mineCount) w.appendChild(h('span', 'chip m', '내 기록 ' + mineCount));
    return w;
  }

  // 연표를 한 줄로 줄인 것: 「1944 육군 비행장 → 1945 미군 → 1972 민간」 대신 hook 를 쓰고, 없으면 연도만 잇는다
  function arc(p) {
    if (p.hook) return p.hook;
    return (p.timeline || []).map(function (t) { return t.y; }).join(' → ');
  }

  // ── 장소 카드 ──
  // ctx: {side:'L'|'R'|..., dist:m, distText:'..'} — 지나가는 중에 열었을 때만
  function openPlace(p, ctx) {
    var d = document.getElementById('place');
    d.textContent = '';
    ctx = ctx || {};
    if (p.kind) d.appendChild(h('div', 'ph-kind', p.kind + (p.region ? ' · ' + p.region : '')));
    var nm = h('h3', 'ph-name', p.name); nm.id = 'pName'; d.appendChild(nm);
    if (p.local) d.appendChild(h('div', 'ph-local', p.local));
    if (ctx.side === 'L' || ctx.side === 'R' || ctx.distText) {
      var pill = h('span', 'ph-pill ' + (ctx.side || ''), (ctx.side === 'L' ? '◀ 왼쪽 창' : ctx.side === 'R' ? '오른쪽 창 ▶' : '') + (ctx.distText ? (ctx.side === 'L' || ctx.side === 'R' ? ' · ' : '') + ctx.distText : ''));
      d.appendChild(pill);
    }
    if (p.hook) d.appendChild(h('p', 'ph-hook', p.hook));
    else if (p.storyText) d.appendChild(h('p', 'ph-hook', p.storyText));

    if (p.terrain) layer(d, 't', '지형 — 왜 이렇게 생겼나', p.terrain);
    if (p.timeline && p.timeline.length) {
      var L = layer(d, 'h', '시간의 겹 — 이 자리에 쌓인 일');
      var ol = h('ol', 'tl');
      p.timeline.forEach(function (t) { var li = h('li'); li.appendChild(h('span', 'y', t.y)); li.appendChild(h('span', 'tx', t.t)); ol.appendChild(li); });
      L.appendChild(ol);
    }
    if (p.now) layer(d, 'n', '지금 — 창밖에 있는 것', p.now);

    var c = p.chain && S.chainById[p.chain];
    if (c) {
      var bar = h('div', 'chainbar');
      bar.appendChild(h('div', 'cn', '이야기 줄 · ' + c.title));
      bar.appendChild(h('div', 'note', c.sub || ''));
      var ol2 = h('ol');
      c.places.forEach(function (id, i) {
        var q = S.byId[id]; if (!q) return;
        if (i) ol2.appendChild(h('li', 'arr', '→'));
        var li = h('li', q.id === p.id ? 'here' : '', q.name);
        if (q.id !== p.id) li.addEventListener('click', function () { openPlace(q); });
        ol2.appendChild(li);
      });
      bar.appendChild(ol2);
      d.appendChild(bar);
    }

    // 내 기록 — 이 장소에 붙인 사진
    var M = layer(d, 'm', '내 기록');
    var grid = h('div', 'mine-grid'); M.appendChild(grid);
    var empty = h('p', 'note', '아직 이 장소에서 남긴 사진이 없습니다.'); M.appendChild(empty);
    if (window.EodiJournal) {
      EodiJournal.forPlace(p.id).then(function (list) {
        if (!list.length) return;
        empty.remove();
        list.forEach(function (s) {
          var img = h('img'); img.alt = s.note || p.name; img.src = EodiJournal.thumbUrl(s);
          img.addEventListener('click', function () { d.close(); EodiJournal.view(s); });
          grid.appendChild(img);
        });
      });
      var row = h('div', 'row');
      ['L', 'R'].forEach(function (sd) {
        var b = h('button', 'btn', sd === 'L' ? '📷 왼쪽 창에서 찍기' : '오른쪽 창에서 찍기 📷'); b.type = 'button';
        b.addEventListener('click', function () { d.close(); EodiJournal.shoot(sd, p.id); });
        row.appendChild(b);
      });
      M.appendChild(row);
    }

    if (p.check) d.appendChild(h('div', 'check', '확인 메모 · ' + p.check));
    if (p.src && p.src.length) {
      d.appendChild(h('h4', null, '출처'));
      var ul = h('ul', 'srcs');
      p.src.forEach(function (s) {
        var li = h('li'); var a = h('a', null, s.t); a.href = s.u; a.target = '_blank'; a.rel = 'noopener noreferrer';
        li.appendChild(a); ul.appendChild(li);
      });
      d.appendChild(ul);
      d.appendChild(h('p', 'note', '글은 출처를 읽고 새로 쓴 것입니다. 좌표는 Wikidata(CC0).'));
    } else if (p.src) {
      d.appendChild(h('p', 'note', '출처: ' + p.src));
    }
    var f = h('form'); f.method = 'dialog'; var cb = h('button', 'btn', '닫기'); f.appendChild(cb);
    var row2 = h('div', 'row end'); row2.appendChild(f); d.appendChild(row2);
    if (!d.open) d.showModal();
    d.scrollTop = 0;
  }

  function layer(parent, cls, title, text) {
    var w = h('section', 'layer ' + cls);
    w.appendChild(h('div', 'lt', title));
    if (text) w.appendChild(h('p', null, text));
    parent.appendChild(w);
    return w;
  }

  // ── 이야기 둘러보기 ──
  function renderBrowse(el) {
    el.textContent = '';
    var inChain = {};
    S.chains.forEach(function (c) {
      var box = h('div', 'chain');
      box.appendChild(h('div', 'cs', '이야기 줄 · ' + c.places.length + '곳'));
      box.appendChild(h('div', 'ct', c.title));
      if (c.sub) box.appendChild(h('div', 'note', c.sub));
      if (c.intro) box.appendChild(h('p', 'ci', c.intro));
      var ol = h('ol', 'steps');
      c.places.forEach(function (id) {
        var p = S.byId[id]; if (!p) return; inChain[id] = 1;
        var li = h('li'); li.appendChild(h('span', 'nm', p.name)); li.appendChild(h('span', 'hook', p.hook || ''));
        li.addEventListener('click', function () { openPlace(p); });
        ol.appendChild(li);
      });
      box.appendChild(ol);
      el.appendChild(box);
    });
    var solo = S.places.filter(function (p) { return !inChain[p.id]; });
    if (solo.length) {
      el.appendChild(h('h2', null, '한 곳 이야기'));
      var w = h('div', 'solo');
      solo.forEach(function (p) {
        var b = h('button', 'btn'); b.type = 'button';
        b.appendChild(h('span', 'nm', p.name));
        b.appendChild(h('span', 'note', ' · ' + (p.kind || '')));
        b.addEventListener('click', function () { openPlace(p); });
        w.appendChild(b);
      });
      el.appendChild(w);
    }
    if (!S.places.length) el.appendChild(h('p', 'note', '이야기 자료를 읽지 못했습니다.'));
  }

  window.EodiStory = {
    load: load, openPlace: openPlace, renderBrowse: renderBrowse, chips: chips, arc: arc,
    get places() { return S.places; }, byId: function (id) { return S.byId[id]; }
  };
})();
