"""어디지나 장소 자료(data/places.json) 점검. 끝 코드 0 = 통과.
사용: py -3.12 -X utf8 tools/check_places.py
- 꼴: 필수 칸 · 좌표 범위 · 크기 등급 · 출처 1개 이상(https) · 연표 칸
- 이야기 줄: 가리키는 장소가 있고, 장소의 chain 과 서로 맞는다
- 정답 대조: 서로 거리(구면, 정의식) — 좌표를 잘못 옮기면 걸린다
"""
import json, math, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
NEED = ['id', 'name', 'local', 'kind', 'region', 'lat', 'lon', 'size', 'hook', 'terrain', 'timeline', 'now', 'src']


def dist_km(a, b):
    r = 6371.0088
    p1, p2 = math.radians(a['lat']), math.radians(b['lat'])
    dp, dl = p2 - p1, math.radians(b['lon'] - a['lon'])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def main():
    d = json.loads((ROOT / 'data' / 'places.json').read_text(encoding='utf-8'))
    bad, n = [], 0
    def ok(cond, msg):
        nonlocal n
        n += 1
        if not cond:
            bad.append(msg)
    P = {p['id']: p for p in d['places']}
    ok(len(P) == len(d['places']), '장소 id 겹침')
    for p in d['places']:
        for k in NEED:
            ok(k in p and p[k] not in (None, '', []), f"{p.get('id')}: {k} 없음")
        ok(-90 <= p['lat'] <= 90 and -180 <= p['lon'] <= 180, f"{p['id']}: 좌표 범위")
        ok(p['size'] in ('big', 'mid', 'small'), f"{p['id']}: 크기 등급")
        ok(all(s.get('t') and s.get('u', '').startswith('https://') for s in p['src']), f"{p['id']}: 출처 꼴")
        ok(all(t.get('y') and t.get('t') for t in p['timeline']), f"{p['id']}: 연표 칸")
        for s in ('<', '>'):
            ok(s not in json.dumps(p, ensure_ascii=False), f"{p['id']}: 꺾쇠 기호(화면 글에 태그 금지)")
    for c in d['chains']:
        ok(len(c['places']) >= 2, f"{c['id']}: 이야기 줄은 두 곳 이상")
        for pid in c['places']:
            ok(pid in P, f"{c['id']}: 없는 장소 {pid}")
            ok(P.get(pid, {}).get('chain') == c['id'], f"{pid}: chain 이 {c['id']} 와 다름")
    # 정답 대조 — 정의식(구면 거리)으로 다시 잰 값. 범위는 넉넉히(좌표 자릿수 실수만 잡는다).
    pairs = [('arita-izumiyama', 'imari-port', 9, 12.5),          # 아리타 돌산 → 이마리항 약 10 km
             ('imari-okawachiyama', 'imari-port', 4.5, 7),         # JNTO: 이마리역에서 약 6 km
             ('fuk-airport', 'imari-port', 55, 70)]                # 후쿠오카 공항 → 이마리항(직선 · 지도에서 대략 60 km 대)
    for a, b, lo, hi in pairs:
        km = dist_km(P[a], P[b])
        ok(lo <= km <= hi, f"{a}→{b} {km:.1f} km (기대 {lo}~{hi})")
    print(f"RESULT {n - len(bad)}/{n}")
    for b in bad:
        print('FAIL', b)
    return 0 if not bad else 1


if __name__ == '__main__':
    sys.exit(main())
