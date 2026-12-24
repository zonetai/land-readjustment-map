# 臺北市建照套繪圖＋使用執照摘要＋建造執照摘要＋門牌坐標 → 建物年份圖資
# 用法：python3 -I build_tp_building.py <套繪圖.shp> <use.json> <use115.json> <build.json> <門牌.csv> <輸出資料夾>
#   use.json 等由 parse.py 從 XML 轉出（不含起造人、設計人、承造人姓名）
import sys, json, re, csv, unicodedata, collections, os
import shapefile
from pyproj import Transformer

shp, f_use, f_115, f_bld, f_addr, out = sys.argv[1:7]
os.makedirs(out, exist_ok=True)
T = Transformer.from_crs('EPSG:3826', 'EPSG:4326', always_xy=True)
rep = collections.OrderedDict()

def roc(s):
    """民國 yyyMMdd → 'yyy-MM'（不合理的回空字串）"""
    return f'{int(s[:3])}-{s[3:5]}' if re.fullmatch(r'\d{7}', s or '') and 1 <= int(s[3:5]) <= 12 and 40 <= int(s[:3]) <= 116 else ''
def months(s): y, m = s.split('-'); return int(y) * 12 + int(m)
def num(s):
    m = re.match(r'\d+', s or ''); return int(m[0]) if m else 0
def short(no):
    """090建字第0001號 → 90建字第1號 的比對鍵：(年, 字別, 號)"""
    m = re.match(r'(\d+)(\D+?)字第(\d+)號', no or ''); return (int(m[1]), m[2], int(m[3])) if m else None
def struct(s): return re.sub(r'\((非)?供公眾使用建築物\)', '', s or '').strip()

# ── 門牌 ──
NUM = '零一二三四五六七八九'
def cn(n): # 1～99
    n = int(n)
    return NUM[n] if n < 10 else ('' if n < 20 else NUM[n // 10]) + '十' + (NUM[n % 10] if n % 10 else '')
def norm(a):
    a = unicodedata.normalize('NFKC', a).replace(' ', '').replace('臺', '台').replace('－', '-')
    a = re.sub(r'(\d+)段', lambda m: cn(m[1]) + '段' if int(m[1]) < 100 else m[0], a)
    a = re.sub(r'(\d+)之(\d+)號', r'\1-\2號', a)
    return a
DIST = {'63000010': '松山區', '63000020': '信義區', '63000030': '大安區', '63000040': '中山區', '63000050': '中正區', '63000060': '大同區',
        '63000070': '萬華區', '63000080': '文山區', '63000090': '南港區', '63000100': '內湖區', '63000110': '士林區', '63000120': '北投區'}
pts = {}; nodist = collections.defaultdict(set); n_addr = 0; dcount = collections.Counter()
with open(f_addr, encoding='utf-8-sig', newline='') as fh:
    for r in csv.reader(fh):
        if len(r) < 11 or not r[0].isdigit(): continue
        try: x, y = float(r[9]), float(r[10])
        except ValueError: continue
        n_addr += 1; dcount[r[1]] += 1
        s = norm(r[4] + r[5] + r[6] + r[7] + r[8]); m = re.match(r'.*?\d(?:-\d+)?號', s)
        if not m: continue
        d = DIST.get(r[1], '')
        if (d, m[0]) not in pts: pts[(d, m[0])] = (x, y); nodist[m[0]].add((d, x, y))
rep['門牌筆數'] = n_addr; rep['門牌各區'] = {DIST.get(k, k): v for k, v in dcount.items()}
def geocode(addrs):
    for a in addrs:
        m = re.match(r'(?:台北市)?(?:(..區))?(.*?\d(?:-\d+)?號)', norm(a))
        if not m: continue
        p = pts.get((m[1] or '', m[2]))
        if p: return p
        c = nodist.get(m[2], ())
        if len(c) == 1: _, x, y = next(iter(c)); return (x, y)
    return None
def street(addrs):
    """只留到「號」，去掉樓層；同一張執照有多個門牌時附總數"""
    seen = []
    for a in addrs:
        m = re.match(r'(.*?號)', a.replace('臺北市', '').strip())
        if m and m[1] not in seen: seen.append(m[1])
    return seen

# ── 執照 ──
use = json.load(open(f_use)) + json.load(open(f_115)); bld = json.load(open(f_bld))
issued = {short(b['執照號碼']): roc(b['發照日期']) for b in bld}
bld_by = {short(b['執照號碼'])[::2]: b for b in bld}
def code(permit_ym, permit_year):
    """適用的耐震規範版本：以建造執照核發時間推估（法規修正日 88-12-29、94-07-01、100-07-01）"""
    if permit_ym:
        m = months(permit_ym)
        return 'D' if m >= months('100-07') else 'C' if m >= months('94-07') else 'B'
    if not permit_year: return ''
    if permit_year <= 88: return 'A'
    if permit_year < 94: return 'B'
    if 94 < permit_year < 100: return 'C'
    return 'D' if permit_year > 100 else ''
recs = []
for u in use:
    k = short(u['原核發執照']); done, iss = roc(u['竣工日期']), roc(u['發照日期'])
    note = ''
    if done and iss and months(done) > months(iss) + 1: note = '竣工日期晚於使用執照日期，原始資料如此'
    st = street(u['地址'])
    pym = issued.get(k, '') if k else ''
    main = k is not None and '建' in k[1] and '補' not in k[1] and u['建造類別'] == '新建'
    recs.append(dict(use=u['執照號碼'], permit=u['原核發執照'], k=k, kind=u['建造類別'], use_ym=iss, done=done, permit_ym=pym,
        fl=num(u['地上層數']), bf=num(u['地下層數']), hh=num(u['戶數']), h=u['建物高度'], st=struct(u['構造種類']), zone=u['使用分區'],
        addr=st[0] if st else '', naddr=len(st), addrs=u['地址'], land=u['地段號'], note=note, main=main, code=code(pym, k[0]) if main else ''))
rep['使用執照筆數'] = len(recs)
by = collections.defaultdict(list)
for r in recs:
    if r['k'] and '建' in r['k'][1] and '補' not in r['k'][1]: by[r['k'][::2]].append(r)

# ── 套繪圖 ──
def simp(ring, tol=0.3):
    """Douglas-Peucker，單位公尺"""
    if len(ring) < 5: return ring
    keep = [False] * len(ring); keep[0] = keep[-1] = True; h = len(ring) // 2; keep[h] = True; st = [(0, h), (h, len(ring) - 1)]
    while st:
        a, b = st.pop(); (x1, y1), (x2, y2) = ring[a], ring[b]; L = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** .5; best, bi = tol, 0
        for i in range(a + 1, b):
            px, py = ring[i]; d = abs((x2 - x1) * (y1 - py) - (x1 - px) * (y2 - y1)) / L if L else ((px - x1) ** 2 + (py - y1) ** 2) ** .5
            if d > best: best, bi = d, i
        if bi: keep[bi] = True; st += [(a, bi), (bi, b)]
    r = [p for p, q in zip(ring, keep) if q]
    return r if len(r) >= 4 else ring
def ll(p): x, y = T.transform(p[0], p[1]); return [round(x, 6), round(y, 6)]
rd = shapefile.Reader(shp, encoding='utf-8'); polys = []; used = set(); C = collections.Counter(); dist_err = []; far = []
for sr in rd.iterShapeRecords():
    if not sr.shape.points: C['沒有圖形'] += 1; continue
    o = sr.record.as_dict(); g = sr.shape.__geo_interface__
    raw = unicodedata.normalize('NFKC', o['budatt_no']).replace(' ', '')
    m = re.match(r'(\d{2,3})\.+(\d{4})(?!\d*號)(.*)$', raw)
    supp = '建補' in raw
    k = (int(m[1]), int(m[2])) if m and not supp else None
    if not k: C['號碼無法判讀或補照'] += 1
    part = re.search(r'(\d+)F$', m[3].lstrip('.') if m else '')
    pf = int(part[1]) if part else o['bud_floor'] or 0
    coords = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    geo = [[[ll(p) for p in simp([tuple(q[:2]) for q in ring])] for ring in pg] for pg in coords]
    b = sr.shape.bbox; cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
    c = by.get(k, []) if k else []
    r = None
    if c:
        c = sorted(c, key=lambda r: (r['fl'] != pf, r['use_ym'])); r = c[0]
        for x in c: used.add(x['use'])
        gap = 0
        p = geocode(r['addrs'])
        if p:
            d = ((p[0] - cx) ** 2 + (p[1] - cy) ** 2) ** .5; dist_err.append(d); gap = d
            if d > 500: far.append((o['budatt_no'], r['use'], round(d), r['addr']))
    prop = {'pf': pf or None}
    if r:
        C['對到使用執照'] += 1
        prop.update({'permit': r['permit'], 'use': r['use'], 'kind': r['kind'], 'permit_ym': r['permit_ym'], 'use_ym': r['use_ym'], 'done': r['done'], 'fl': r['fl'], 'bf': r['bf'],
                     'st': r['st'], 'hh': r['hh'], 'h': r['h'], 'addr': r['addr'], 'naddr': r['naddr'], 'code': r['code'], 'note': '；'.join(x for x in [r['note'], '執照門牌與圖面位置相距超過 1 公里，可能是大型基地或號碼有誤' if gap > 1000 else ''] if x)})
    else:
        bb = bld_by.get(k) if k else None
        if bb:
            C['只對到建造執照'] += 1; ym = roc(bb['發照日期']); a = street(bb['地址'])
            prop.update({'permit': bb['執照號碼'], 'kind': bb['建造類別'], 'permit_ym': ym, 'fl': num(bb['地上層數']), 'bf': num(bb['地下層數']), 'st': struct(bb['構造種類']), 'hh': num(bb['戶數']),
                         'addr': a[0] if a else '', 'naddr': len(a), 'code': code(ym, k[0]) if bb['建造類別'] == '新建' else '', 'note': '有建造執照，查無使用執照（可能興建中、未興建或資料未收）'})
        else:
            C['都沒對到'] += 1
            prop.update({'permit': (f'{k[0]:03d}建字第{k[1]:04d}號' if k else o['budatt_no']), 'st': o['bud_const'], 'fl': o['bud_floor'] or None, 'code': '', 'note': '執照摘要查無此號碼'})
    polys.append((prop, geo, (cx, cy)))
rep['套繪圖比對'] = dict(C); dist_err.sort()
rep['門牌與圖形距離'] = {q: round(dist_err[int(len(dist_err) * q)]) for q in (.5, .9, .95, .99)} if dist_err else {}
rep['距離超過500公尺'] = len(far); rep['距離超過500公尺範例'] = far[:15]

# ── 沒畫在套繪圖上的使用執照 → 門牌點位 ──
pfeat = []; miss = 0
for r in recs:
    if r['use'] in used: continue
    if r['kind'] in ('修建',): continue
    p = geocode(r['addrs'])
    if not p: miss += 1; continue
    r['pt'] = p; pfeat.append(r)
rep['補點位'] = len(pfeat); rep['沒畫到又定位不到'] = miss
rep['點位建造類別'] = dict(collections.Counter(r['kind'] for r in pfeat))
rep['建照88年以前之新建使照'] = dict(總數=sum(r['code'] == 'A' for r in recs), 有圖形=sum(r['code'] == 'A' and r['use'] in used for r in recs), 有點位=sum(r['code'] == 'A' for r in pfeat))

# ── 輸出 ──
def ymtxt(s): return f"民國{s.split('-')[0]}年{int(s.split('-')[1])}月" if s else ''
LEVEL = {'A': '88年以前領建照（舊耐震規範）', 'B': '89年～94年6月領建照', 'C': '94年7月～100年6月領建照', 'D': '100年7月以後領建照'}
CODE = {'A': '88年12月修正前的版本', 'B': '88年12月修正版', 'C': '94年7月施行版', 'D': '100年7月施行版'}
def props(p):
    q = {}
    q['名稱'] = p.get('addr') or p.get('permit')
    if p.get('naddr', 0) > 1: q['名稱'] += f"等{p['naddr']}個門牌"
    q['竣工'] = ymtxt(p.get('done')); q['使照'] = ymtxt(p.get('use_ym')); q['建照'] = ymtxt(p.get('permit_ym'))
    q['地上'] = p.get('fl') or None; q['地下'] = p.get('bf') or None; q['構造'] = p.get('st') or ''; q['戶數'] = p.get('hh') or None
    q['類別'] = p.get('kind') or ''; q['分級'] = LEVEL.get(p.get('code'), '其他（增建或年份不明）'); q['規範說明'] = CODE.get(p.get('code'), '無法判斷')
    q['建照號'] = p['permit']; q['使照號'] = p.get('use') or ''; q['備註'] = '；'.join(x for x in ['' if q['類別'] in ('新建', '') else q['類別'] + '執照，主體建物可能更早蓋好', p.get('note') or ''] if x)
    if p.get('pf') and p.get('fl') and p['pf'] != p['fl']: q['區塊'] = p['pf']
    return {k: v for k, v in q.items() if v not in ('', None)}
KEYS = ['名稱', '分級', '竣工', '使照', '建照', '地上', '地下', '構造', '戶數', '類別', '規範說明', '建照號', '使照號', '備註', '區塊']
def dump(name, feats, fid):
    """精簡格式：屬性用共用字串表，座標存 1e-6 度整數差分；檔案自己還原成標準 FeatureCollection"""
    words, idx, rows = [], {}, []
    def w(v):
        if v is None or v == '': return 0
        if isinstance(v, int): return -v
        if v not in idx: words.append(v); idx[v] = len(words)
        return idx[v]
    def enc(ring):
        o, px, py = [], 0, 0
        for x, y in ring:
            X, Y = round(x * 1e6), round(y * 1e6); o += [X - px, Y - py]; px, py = X, Y
        return o
    for f in feats:
        p, g = f['properties'], f['geometry']
        c = enc([g['coordinates']]) if g['type'] == 'Point' else [[enc(r) for r in pg] for pg in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'])]
        rows.append([[w(p.get(k)) for k in KEYS], c])
    j = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    s = ('// 由 build_tp_building.py 產生。資料來源：臺北市建築管理工程處、臺北市政府民政局（政府資料開放授權條款第1版）\n'
         ';(function (root) {\n  var K = ' + j(KEYS) + '\n  var W = ' + j(words) + '\n  var R = ' + j(rows) + '\n'
         '  function ring(a) { var o = [], x = 0, y = 0; for (var i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; o.push([x / 1e6, y / 1e6]) } return o }\n'
         "  var fs = R.map(function (r) {\n    var p = {}; r[0].forEach(function (v, i) { if (v) p[K[i]] = v < 0 ? -v : W[v - 1] })\n"
         "    var c = r[1], g = typeof c[0] === 'number' ? { type: 'Point', coordinates: ring(c)[0] } : c.length === 1 ? { type: 'Polygon', coordinates: c[0].map(ring) } : { type: 'MultiPolygon', coordinates: c.map(function (q) { return q.map(ring) }) }\n"
         "    return { type: 'Feature', properties: p, geometry: g }\n  })\n"
         "  root.GIS_DATA = root.GIS_DATA || {}\n  root.GIS_DATA['" + fid + "'] = { type: 'FeatureCollection', features: fs }\n})(typeof window !== 'undefined' ? window : globalThis)\n")
    open(os.path.join(out, name), 'w', encoding='utf-8').write(s); return len(s.encode())
pf = [{'type': 'Feature', 'properties': props(p), 'geometry': {'type': 'Polygon', 'coordinates': g[0]} if len(g) == 1 else {'type': 'MultiPolygon', 'coordinates': g}} for p, g, _ in polys]
qf = [{'type': 'Feature', 'properties': props(r), 'geometry': {'type': 'Point', 'coordinates': ll(r['pt'])}} for r in pfeat]
rep['檔案大小'] = {'tp_bldg.js': dump('tp_bldg.js', pf, 'tp_bldg'), 'tp_bldg_pt.js': dump('tp_bldg_pt.js', qf, 'tp_bldg_pt')}
rep['圖形規範'] = dict(collections.Counter(f['properties']['分級'] for f in pf)); rep['點位規範'] = dict(collections.Counter(f['properties']['分級'] for f in qf))
# 可重複使用的總表：每張使用執照一列＋只有建照的套繪圖
loc = {}
for p, g, c in polys:
    if p.get('use'): loc.setdefault(p['use'], (c, '套繪圖'))
for r in pfeat: loc[r['use']] = (r['pt'], '門牌')
with open(os.path.join(out, '臺北市使用執照_90至115年.csv'), 'w', encoding='utf-8-sig', newline='') as fh:
    w = csv.writer(fh); w.writerow(['使用執照號碼', '建造執照號碼', '建造類別', '建照核發年月', '竣工年月', '使照核發年月', '地上層數', '地下層數', '戶數', '構造', '建物高度', '使用分區', '門牌（第一個）', '門牌數', '地號（第一筆）', '地號數', '耐震規範版本（推估）', '經度', '緯度', '座標來源', '備註'])
    for r in recs:
        l = loc.get(r['use']); q = ll(l[0]) if l else ['', '']
        w.writerow([r['use'], r['permit'], r['kind'], r['permit_ym'], r['done'], r['use_ym'], r['fl'], r['bf'], r['hh'], r['st'], r['h'], r['zone'], r['addr'], r['naddr'], r['land'][0] if r['land'] else '', len(r['land']), CODE.get(r['code'], ''), *q, l[1] if l else '', r['note']])
json.dump({'type': 'FeatureCollection', 'features': pf}, open(os.path.join(out, '臺北市建照套繪圖_含執照.geojson'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(rep, open(os.path.join(out, 'report.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(rep, ensure_ascii=False, indent=1))
