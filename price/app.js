/* 新案價格觀測：純靜態，資料在 data/*.js */
(function () {
  'use strict'
  const C = window.PW_CORE, T = window.PW_TOWNS
  const QL = C.meta.QL, CTY = C.meta.cty
  const QEND = QL.indexOf(C.meta.latestQ)
  const ORDER = ['a', 'f', 'h', 'b', 'd', 'e', 'c', 'o', 'j', 'k', 'n', 'm', 'p', 'i', 'q', 't', 'g', 'u', 'v', 'x', 'w']
  const $ = s => document.querySelector(s)
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const fmt = (v, d) => v == null || isNaN(v) ? '—' : Number(v).toLocaleString('zh-TW', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 })
  const pct = v => v == null ? '—' : (v > 0 ? '+' : '') + fmt(v, 1) + '%'
  const cls = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : ''
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
  const qLabel = q => q.replace('Q', ' 年第 ') + ' 季'
  const ymLabel = ym => Math.floor(ym / 100) + '/' + String(ym % 100).padStart(2, '0')

  // 行政區鍵：新竹市、嘉義市在實價登錄裡不分區
  const dsKey = k => C.DS[k] ? k : (C.DS[k[0] + '|' + CTY[k[0]]] ? k[0] + '|' + CTY[k[0]] : null)
  const distsOf = L => Object.keys(C.DS).filter(k => k[0] === L).sort((a, b) => (C.DS[b].L.pren || 0) - (C.DS[a].L.pren || 0))
  const center = {}
  T.features.forEach(f => { const k = dsKey(f.properties.k); if (k && !center[k]) center[k] = f.properties.c })

  // ── 指標 ─────────────────────────────────────────────
  const METRICS = [
    { id: 'pre', label: '預售單價（萬／坪）', d: 1, note: '近四季成交中位數', scale: 'seq' },
    { id: 'preg', label: '預售單價年變動（%）', d: 1, note: '近四季對前四季', scale: 'div' },
    { id: 'pb', label: '預售比中古貴多少（%）', d: 1, note: '預售對屋齡逾 5 年大樓華廈', scale: 'seq' },
    { id: 'pn', label: '預售比新成屋貴多少（%）', d: 1, note: '預售對屋齡 5 年內大樓華廈', scale: 'div' },
    { id: 'tp', label: '預售總價（萬元）', d: 0, note: '含車位，最近年度中位數', scale: 'seq' },
    { id: 'ar', label: '預售坪數（坪，不含車位）', d: 1, note: '最近年度中位數', scale: 'seq' },
    { id: 'yn', label: '新屋毛租金收益率（%）', d: 1, note: '新屋年租金 ÷ 新成屋單價', scale: 'seq' },
    { id: 'pr', label: '新成屋公設比（%）', d: 1, note: '屋齡 5 年內大樓華廈', scale: 'seq' },
    { id: 'pkn', label: '新成屋平面車位（萬元）', d: 0, note: '坡道平面，最近年度中位數', scale: 'seq' },
    { id: 'lr', label: '住宅區土地（萬／坪）', d: 1, note: '113～115 年素地成交中位數，樣本少', scale: 'seq' },
  ]
  const SEQ = ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c']
  const DIV = ['#1a9850', '#a6d96a', '#ffffbf', '#fdae61', '#d73027']
  let metric = METRICS[0], breaks = []
  function calcBreaks() {
    const vals = Object.values(C.DS).map(d => d.L[metric.id]).filter(v => v != null).sort((a, b) => a - b)
    if (metric.scale === 'div') { breaks = metric.id === 'preg' ? [-5, 0, 5, 10] : [-5, 0, 10, 20]; return }
    const q = p => vals[Math.min(vals.length - 1, Math.floor(vals.length * p))]
    const nice = v => v >= 1000 ? Math.round(v / 100) * 100 : v >= 100 ? Math.round(v / 10) * 10 : v >= 20 ? Math.round(v) : Math.round(v * 10) / 10
    breaks = [nice(q(.2)), nice(q(.4)), nice(q(.6)), nice(q(.8))]
  }
  const colorOf = v => { if (v == null) return null; const pal = metric.scale === 'div' ? DIV : SEQ; let i = 0; while (i < 4 && v >= breaks[i]) i++; return pal[i] }

  // ── 地圖 ─────────────────────────────────────────────
  let map, layer, selKey = null
  function initMap() {
    map = L.map('map', { zoomControl: true, attributionControl: true, preferCanvas: true }).setView([24.3, 121], 8)
    L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}', { maxZoom: 18, opacity: .55, attribution: '底圖：內政部國土測繪中心' }).addTo(map)
    layer = L.geoJSON(T, {
      style: styleOf,
      onEachFeature: (f, ly) => {
        const k = dsKey(f.properties.k)
        ly.on('click', () => { if (k) selectDist(k, true) })
        ly.bindTooltip(() => {
          const name = CTY[f.properties.k[0]] + f.properties.k.slice(2)
          if (!k) return `<div class="tip"><b>${esc(name)}</b><br>110 年以來成交太少</div>`
          const v = C.DS[k].L[metric.id]
          return `<div class="tip"><b>${esc(name)}</b><br>${esc(metric.label)}：${v == null ? '樣本不足' : fmt(v, metric.d)}</div>`
        }, { sticky: true })
      },
    }).addTo(map)
  }
  function styleOf(f) {
    const k = dsKey(f.properties.k), v = k ? C.DS[k].L[metric.id] : null, c = colorOf(v), sel = k && k === selKey
    return { color: sel ? '#111' : '#7a8594', weight: sel ? 2.5 : .5, fillColor: c || '#d4d4d8', fillOpacity: c ? .78 : .25 }
  }
  function paint() {
    calcBreaks(); layer.setStyle(styleOf)
    const pal = metric.scale === 'div' ? DIV : SEQ
    const lab = ['未滿 ' + breaks[0], breaks[0] + '～' + breaks[1], breaks[1] + '～' + breaks[2], breaks[2] + '～' + breaks[3], breaks[3] + ' 以上']
    $('#legend').innerHTML = lab.map((t, i) => `<span><i style="background:${pal[i]}"></i>${t}</span>`).join('') + '<span><i style="background:#d4d4d8"></i>樣本不足</span>'
    $('#metricNote').textContent = metric.note
  }

  // ── 圖表 ─────────────────────────────────────────────
  function lineChart(series, labels, unit) {
    const W = 520, H = 230, pl = 38, pr = 10, pt = 10, pb = 26
    const all = series.flatMap(s => s.m.filter(v => v != null)); if (!all.length) return '<div class="note">樣本不足，無法畫出走勢。</div>'
    let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * .12 || 1; lo = Math.max(0, lo - pad); hi += pad
    const n = labels.length, x = i => pl + (W - pl - pr) * (n === 1 ? .5 : i / (n - 1)), y = v => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo))
    const grid = [], ticks = 4
    for (let i = 0; i <= ticks; i++) { const v = lo + (hi - lo) * i / ticks; grid.push(`<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pl - 5}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(v, hi < 30 ? 1 : 0)}</text>`) }
    const xl = labels.map((q, i) => (/Q1$/.test(q) || n <= 8) ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--muted)">${n <= 8 ? q : q.slice(0, 3)}</text>` : '').join('')
    const paths = series.map(s => {
      let d = '', pen = false, dots = ''
      s.m.forEach((v, i) => { if (v == null) { pen = false; return } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; dots += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="${s.color}"><title>${labels[i]}　${s.name} ${fmt(v, 1)} ${unit}${s.n ? '（' + s.n[i] + ' 筆）' : ''}</title></circle>` })
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2"/>${dots}`
    }).join('')
    return `<div class="chart"><div class="lg">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div><svg viewBox="0 0 ${W} ${H}" role="img">${grid.join('')}${xl}${paths}</svg></div>`
  }
  const BANDC = ['#c7d7fe', '#8eaaf7', '#5b82ee', '#2f5bd8', '#173a9c']
  const bandBar = b => { const t = b.reduce((s, v) => s + v, 0) || 1; return `<div class="bar">${b.map((v, i) => `<span style="width:${v / t * 100}%;background:${BANDC[i]}" title="${Math.round(v / t * 100)}%"></span>`).join('')}</div>` }
  const bandLegend = labs => `<div class="bandlg">${labs.map((t, i) => `<span><i style="background:${BANDC[i]}"></i>${t}</span>`).join('')}</div>`
  const AREA_L = ['未滿 15 坪', '15～25', '25～35', '35～45', '45 坪以上'], TP_L = ['未滿 1,000 萬', '1,000～1,500', '1,500～2,000', '2,000～3,000', '3,000 萬以上']

  // ── 建案資料（依縣市延後載入） ────────────────────────
  const loading = {}
  function loadProj(L) {
    if (window.PW_PROJ && window.PW_PROJ[L]) return Promise.resolve(window.PW_PROJ[L])
    return loading[L] || (loading[L] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'data/proj-' + L + '.js'; s.onload = () => res(window.PW_PROJ[L] || []); s.onerror = () => { delete loading[L]; rej(new Error('載入失敗')) }; document.head.appendChild(s) }))
  }

  // ── 行政區面板 ───────────────────────────────────────
  const kpi = (l, v, u, s, c) => `<div class="kpi"><div class="l">${l}</div><div class="v ${c || ''}">${v}${u ? `<small>${u}</small>` : ''}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`
  function landTable(lp) {
    if (!lp) return '<div class="note">113～115 年這一區的素地成交不到 5 筆。</div>'
    const rows = [['lr', '住宅區'], ['lc', '商業區'], ['li', '工業區'], ['la', '農業區'], ['ln', '非都市土地']].map(([k, n]) => {
      const b = lp[k + 'b'], a = lp[k + 'a']; if (!b && !a) return ''
      return `<tr><td>${n}</td><td>${b ? fmt(b[0], 1) : '—'}</td><td>${b ? fmt(b[2], 1) + '～' + fmt(b[3], 1) : '—'}</td><td>${b ? b[1] : 0}</td><td>${a ? fmt(a[0], 1) : '—'}</td><td>${a ? a[1] : 0}</td></tr>`
    }).join('')
    return `<div class="tblwrap"><table><thead><tr><th>使用分區</th><th>113～115 年中位數</th><th>中間五成落在</th><th>筆數</th><th>110～112 年中位數</th><th>筆數</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">單位萬元／坪。只取純土地、面積 100 平方公尺以上、非親友等特殊交易。同一分區裡臨路條件、容積、是否為持分差很多，中間五成的範圍比中位數更值得看。</p>`
  }
  function selectDist(k, fromMap) {
    selKey = k; const L = k[0]
    $('#selCounty').value = L; fillDist(L); $('#selDist').value = k
    layer.setStyle(styleOf)
    if (!fromMap && center[k]) map.setView(center[k], Math.max(map.getZoom(), 11))
    renderArea(k); history.replaceState(null, '', '#area/' + encodeURIComponent(k))
  }
  function renderArea(k) {
    const isCounty = k.length === 1 || k === '*'
    const d = isCounty ? C.CT[k] : C.DS[k], Lm = d.L, L = k[0]
    const name = k === '*' ? '全國' : isCounty ? CTY[k] : CTY[L] + k.slice(2)
    const lab = QL.slice(0, QEND + 1), cut = s => s ? { m: s.m.slice(0, QEND + 1), n: s.n.slice(0, QEND + 1) } : { m: lab.map(() => null) }
    const series = [
      { name: '預售', color: css('--s1'), ...cut(d.pre) },
      { name: '新成屋（屋齡 5 年內）', color: css('--s2'), ...cut(d.bn) },
      { name: '中古（屋齡逾 5 年）', color: css('--s3'), ...cut(d.bo) },
    ]
    const cs = C.CS[L]
    let h = `<div class="title"><h2>${esc(name)}</h2>${!isCounty && center[k] ? `<a class="btn" href="../platform/#${center[k][0]},${center[k][1]},14" target="_blank" rel="noopener">在土地規劃地圖看這一區的環境與風險 ↗</a>` : ''}</div>`
    h += '<div class="kpis">'
    h += kpi('預售單價', fmt(Lm.pre, 1), '萬／坪', Lm.pren ? `近四季 ${fmt(Lm.pren)} 筆` : '樣本不足')
    h += kpi('預售單價年變動', pct(Lm.preg), '', '近四季對前四季', cls(Lm.preg))
    h += kpi('新成屋單價', fmt(Lm.bn, 1), '萬／坪', Lm.bnn ? `屋齡 5 年內，${fmt(Lm.bnn)} 筆` : '樣本不足')
    h += kpi('中古單價', fmt(Lm.bo, 1), '萬／坪', Lm.bon ? `屋齡逾 5 年大樓華廈，${fmt(Lm.bon)} 筆` : '樣本不足')
    h += kpi('預售比中古貴', pct(Lm.pb), '', Lm.pn != null ? `比新成屋 ${pct(Lm.pn)}` : '')
    if (Lm.tp) h += kpi('預售總價', fmt(Lm.tp), '萬元', Lm.ar ? `坪數中位 ${fmt(Lm.ar, 1)} 坪（不含車位）` : '')
    h += kpi('平面車位', fmt(Lm.pk || Lm.pkn), '萬元', Lm.pk ? '預售，坡道平面' : (Lm.pkn ? '新成屋，坡道平面' : ''))
    h += kpi('新成屋公設比', fmt(Lm.pr, 1), '%', Lm.pr ? `${Lm.pry} 年登記的中位數` : '樣本不足')
    h += kpi('新屋租金', fmt(Lm.rn), '元／坪・月', Lm.ro ? `屋齡逾 5 年 ${fmt(Lm.ro)} 元` : '')
    h += kpi('毛租金收益率', Lm.yn != null ? fmt(Lm.yn, 1) : '—', '%', Lm.yp != null ? `以預售價買入約 ${fmt(Lm.yp, 1)}%` : '新屋年租金 ÷ 新成屋單價')
    h += '</div>'
    h += '<h3>每坪單價走勢</h3>' + lineChart(series, lab, '萬／坪') + '<p class="note">每季成交中位數，已扣除車位、排除一樓與親友等特殊交易；單季不到 3 筆不畫。預售與成屋的差距，一部分是屋齡與產品規劃不同，不全是「漲價」。</p>'

    const ys = Object.keys(d.y || {}).filter(y => d.y[y].b)
    if (ys.length) {
      h += '<h3>預售產品結構</h3><div class="tblwrap"><table><thead><tr><th>年度</th><th>筆數</th><th>坪數中位</th><th>總價中位</th><th style="text-align:left">坪數分布</th><th style="text-align:left">總價分布</th></tr></thead><tbody>'
      h += ys.map(y => { const o = d.y[y]; return `<tr><td>${y}</td><td>${fmt(o.n)}</td><td>${fmt(o.ar, 1)}</td><td>${fmt(o.tp)}</td><td>${bandBar(o.b)}</td><td>${bandBar(o.tb)}</td></tr>` }).join('')
      h += '</tbody></table></div>' + bandLegend(AREA_L) + bandLegend(TP_L)
    }

    // 負擔
    if (Lm.tp) {
      const loan = Lm.tp * .8, r = .026 / 12, n = 360, pay = loan * r / (1 - Math.pow(1 + r, -n))
      h += `<h3>買一戶中位數的預售屋要付多少</h3><div class="card">總價 ${fmt(Lm.tp)} 萬元，自備兩成 ${fmt(Lm.tp * .2)} 萬元，貸款八成、30 年、利率 2.6% 本息攤還，每月約 <b>${fmt(pay, 1)} 萬元</b>。月付金不超過家庭月收入三分之一的話，家庭年收入要 <b>${fmt(pay * 3 * 12)} 萬元</b>以上。`
      if (cs && cs.pir) { const q = Object.keys(cs.pir).sort().pop(); h += `<br><span class="muted">官方統計（內政部，${q.replace('Q', ' 年第 ')} 季）：${esc(CTY[L])}房價所得比 ${cs.pir[q]} 倍、貸款負擔率 ${cs.lbr[q]}%。</span>` }
      h += '</div>'
    }
    h += '<h3>素地成交行情</h3>' + landTable(d.lp)
    if (!isCounty) h += `<p class="note"><a class="lnk" id="toCalc">用這一區的地價做成本回推試算 →</a></p>`
    h += `<h3>${isCounty ? '預售建案' : '這一區的預售建案'}</h3><div id="plist"><div class="note">載入中⋯</div></div>`
    $('#areaBody').innerHTML = h
    const tc = $('#toCalc'); if (tc) tc.onclick = () => { showTab('calc'); setCalcDist(k) }
    if (k === '*') { $('#plist').innerHTML = '<div class="note">請先選縣市。</div>'; return }
    loadProj(L).then(list => renderPlist(isCounty ? list : list.filter(p => L + '|' + p.d === k), Lm.pre)).catch(() => { $('#plist').innerHTML = '<div class="note">建案資料載入失敗，請重新整理。</div>' })
  }
  let psort = { f: 'e', dir: -1 }
  function renderPlist(list, distMed) {
    const el = $('#plist'); if (!list.length) { el.innerHTML = '<div class="note">110 年以來沒有 5 筆以上成交的預售建案。</div>'; return }
    const cols = [['n', '建案'], ['u', '單價中位'], ['rel', '比區中位'], ['c', '成交筆數'], ['e', '最近成交'], ['g', '開賣至今'], ['fp', '每高一層'], ['pk', '平面車位'], ['tp', '總價中位']]
    const val = (p, f) => f === 'rel' ? (p.u && distMed ? p.u / distMed - 1 : null) : f === 'tp' ? (p.tp || p.tm) : p[f]
    const draw = () => {
      const s = list.slice().sort((a, b) => { const x = val(a, psort.f), y = val(b, psort.f); if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * psort.dir })
      const shown = s.slice(0, 300)
      el.innerHTML = `<div class="tblwrap" style="max-height:520px;overflow:auto"><table><thead><tr>${cols.map(([f, t]) => `<th data-s="${f}">${t}${psort.f === f ? (psort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead><tbody>` +
        shown.map(p => { const rel = val(p, 'rel'); return `<tr><td><a class="lnk" data-p="${esc(p.n)}" data-d="${esc(p.d)}">${esc(p.n)}</a>${p.t === 'T' ? ' <span class="muted">透天</span>' : ''}</td><td>${p.u ? fmt(p.u, 1) : '—'}</td><td class="${cls(rel)}">${rel == null ? '—' : pct(rel * 100)}</td><td>${fmt(p.c)}</td><td>${ymLabel(p.e)}</td><td class="${cls(p.g)}">${p.g == null ? '—' : pct(p.g)}</td><td>${p.fp == null ? '—' : pct(p.fp)}</td><td>${fmt(p.pk)}</td><td>${fmt(p.tp || p.tm)}</td></tr>` }).join('') +
        `</tbody></table></div><p class="note">共 ${list.length} 案${list.length > 300 ? '，只列前 300 案' : ''}。單價萬元／坪、車位與總價萬元。「開賣至今」是最近一季對第一季的單價中位變動，戶別組成不同時會失真；「每高一層」是同案控制成交時間後，樓層每高一層的單價差。點欄名可排序。</p>`
      el.querySelectorAll('th[data-s]').forEach(th => th.onclick = () => { const f = th.dataset.s; psort = { f, dir: psort.f === f ? -psort.dir : (f === 'n' ? 1 : -1) }; draw() })
      el.querySelectorAll('a[data-p]').forEach(a => a.onclick = () => { const L = selKey ? selKey[0] : $('#selCounty').value; openProj(L, a.dataset.d, a.dataset.p) })
    }
    draw()
  }

  function fillDist(L) {
    const sd = $('#selDist')
    sd.innerHTML = `<option value="${L}">全${L === '*' ? '國' : '縣市'}</option>` + (L === '*' ? '' : distsOf(L).map(k => `<option value="${esc(k)}">${esc(k.slice(2))}${C.DS[k].L.pre ? '　' + fmt(C.DS[k].L.pre, 1) + ' 萬' : ''}</option>`).join(''))
  }

  // ── 建案頁 ───────────────────────────────────────────
  let idxP = null
  function loadIndex() { return idxP || (idxP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'data/index.js'; s.onload = () => res(window.PW_INDEX); s.onerror = rej; document.head.appendChild(s) })) }
  function search(q) {
    const el = $('#qres'); q = q.trim().replace(/\s+/g, ''); if (q.length < 2) { el.innerHTML = ''; return }
    loadIndex().then(ix => {
      const ql = q.toLowerCase(), hit = ix.filter(r => r[0].toLowerCase().includes(ql)).sort((a, b) => b[4] - a[4]).slice(0, 30)
      el.innerHTML = hit.length ? hit.map(r => `<button data-l="${r[1]}" data-d="${esc(r[2])}" data-n="${esc(r[0])}">${esc(r[0])}<small>${esc(CTY[r[1]] + r[2])}　${r[3] ? fmt(r[3], 1) + ' 萬／坪' : ''}　${r[4]} 筆</small></button>`).join('') : '<div class="note">找不到。建案名稱以實價登錄申報的寫法為準，可以只打其中兩個字試試。</div>'
      el.querySelectorAll('button').forEach(b => b.onclick = () => openProj(b.dataset.l, b.dataset.d, b.dataset.n))
    })
  }
  function openProj(L, dname, name) {
    showTab('proj'); $('#qres').innerHTML = ''; $('#projBody').innerHTML = '<div class="note">載入中⋯</div>'
    history.replaceState(null, '', '#proj/' + encodeURIComponent(L + '|' + dname + '|' + name))
    loadProj(L).then(list => {
      const p = list.find(x => x.n === name && x.d === dname); if (!p) { $('#projBody').innerHTML = '<div class="note">找不到這個建案。</div>'; return }
      const k = dsKey(L + '|' + dname) || L + '|' + dname, D = C.DS[k], dm = D && D.L.pre
      const peers = list.filter(x => x.d === dname && x.u).sort((a, b) => a.u - b.u), rank = peers.findIndex(x => x === p)
      let h = `<div class="title"><h2>${esc(p.n)}</h2><span class="muted">${esc(CTY[L] + dname)}　${esc(p.a || '')}</span></div>`
      h += '<div class="kpis">'
      if (p.u) {
        h += kpi('單價中位', fmt(p.u, 1), '萬／坪', `${fmt(p.v)} 筆有效成交`)
        h += kpi('中間五成落在', fmt(p.u1, 1) + '～' + fmt(p.u3, 1), '萬／坪', '第 25 到第 75 百分位')
        h += kpi('比行政區中位', dm ? pct((p.u / dm - 1) * 100) : '—', '', dm ? `區內近四季 ${fmt(dm, 1)} 萬／坪` : '', dm ? cls(p.u / dm - 1) : '')
        h += kpi('區內排名', rank >= 0 ? `第 ${peers.length - rank}` : '—', rank >= 0 ? `／${peers.length} 案` : '', '由高到低')
        h += kpi('開賣至今', pct(p.g), '', p.q && p.q.length >= 2 ? `${p.q[0][0]} 到 ${p.q[p.q.length - 1][0]}` : '只有一季有足夠成交', cls(p.g))
        h += kpi('每高一層', p.fp == null ? '—' : pct(p.fp), '', p.fp == null ? '樣本或樓層跨度不足' : `${p.fr[0]}～${p.fr[1]} 樓，約 ${fmt(p.u * p.fp / 100, 2)} 萬／坪`)
        h += kpi('總價中位', fmt(p.tp), '萬元', `坪數中位 ${fmt(p.ar, 1)} 坪（不含車位）`)
        h += kpi('平面車位', fmt(p.pk), '萬元', p.pk ? `${p.pn} 筆` + (p.pm ? `；機械 ${fmt(p.pm)} 萬` : '') : (p.pm ? `機械 ${fmt(p.pm)} 萬` : '沒有拆分車位價'))
      } else if (p.tm) {
        h += kpi('總價中位', fmt(p.tm), '萬元', '透天，含土地')
        h += kpi('土地坪數中位', fmt(p.tl, 1), '坪'); h += kpi('建物坪數中位', fmt(p.tb, 1), '坪')
      } else h += kpi('有效成交', '不足', '', '多為店面、一樓、車位未拆價或特殊交易')
      h += kpi('成交筆數', fmt(p.c), '筆', `${ymLabel(p.s)} 到 ${ymLabel(p.e)}`)
      h += kpi('樓高與分區', p.f ? p.f + ' 層' : '—', '', esc(p.z || '未登載'))
      h += '</div>'
      if (p.q && p.q.length) {
        const qs = QL.slice(QL.indexOf(p.q[0][0]) < 0 ? 0 : QL.indexOf(p.q[0][0]), QEND + 1), map2 = {}; p.q.forEach(r => map2[r[0]] = r)
        const s1 = { name: p.n, color: css('--s1'), m: qs.map(q => map2[q] ? map2[q][1] : null), n: qs.map(q => map2[q] ? map2[q][2] : 0) }
        const s2 = D && D.pre ? { name: dname + '預售', color: css('--s3'), m: qs.map(q => D.pre.m[QL.indexOf(q)]), n: qs.map(q => D.pre.n[QL.indexOf(q)]) } : null
        h += '<h3>每季成交單價</h3>' + lineChart(s2 ? [s1, s2] : [s1], qs, '萬／坪') + '<p class="note">同一建案不同季賣的樓層、坪數不一樣，單季數字會跳動；單季不到 3 筆不畫。</p>'
      }
      if (p.b) h += '<h3>坪數分布</h3><div class="card">' + bandBar(p.b) + bandLegend(AREA_L.map((t, i) => t + '　' + p.b[i] + ' 戶')) + '</div>'
      h += `<p style="margin-top:14px"><a class="btn" id="backDist">看${esc(dname)}所有建案與行情</a> ${center[k] ? `<a class="btn" href="../platform/#${center[k][0]},${center[k][1]},14" target="_blank" rel="noopener">在土地規劃地圖看這一區 ↗</a>` : ''}</p>`
      h += '<div id="projCancel"></div>'
      $('#projBody').innerHTML = h
      projCancel(L, dname, name)
      $('#backDist').onclick = () => { showTab('area'); if (C.DS[k]) selectDist(k) }
    })
  }

  // ── 成本回推試算 ───────────────────────────────────────
  let calcKey = null
  function setCalcDist(k) {
    calcKey = k; const L = k[0]; $('#cCounty').value = L
    $('#cDist').innerHTML = distsOf(L).map(x => `<option value="${esc(x)}">${esc(x.slice(2))}</option>`).join(''); if (C.DS[k]) $('#cDist').value = k; else calcKey = $('#cDist').value
    const d = C.DS[calcKey], lp = d && d.lp, b = lp && (lp.lrb || lp.lra), f = $('#calcForm')
    if (b) { f.land.value = b[3]; $('#landHint').textContent = `已帶入這一區住宅區素地成交的第 75 百分位（${lp.lrb ? '113～115' : '110～112'} 年，${b[1]} 筆，中位數 ${b[0]}，中間五成 ${b[2]}～${b[3]}）。能蓋大樓的建地通常落在高的一端，請依個案調整。` }
    else { $('#landHint').textContent = '這一區住宅區素地成交不到 5 筆，請自行輸入地價。' }
    calc()
  }
  function calc() {
    const f = $('#calcForm'), g = n => parseFloat(f[n].value) || 0
    const land = g('land'), far = g('far') / 100, bonus = g('bonus') / 100, coef = g('coef'), build = g('build'), gross = g('gross'), m = g('mkt') / 100, i = g('int') / 100, p = g('profit') / 100
    const out = $('#calcOut'); const per = far * (1 + bonus) * coef
    if (!(land > 0 && per > 0)) { out.innerHTML = '<div class="card note">請輸入土地單價與容積率。</div>'; return }
    const lc = land / per, bc = build * gross, k = (1 + i) * (1 + p), k0 = (1 + i)
    const price = (lc + bc) * k / (1 - m * k), cost = (lc + bc) * k0 / (1 - m * k0)
    const d = C.DS[calcKey], pre = d && d.L.pre, name = calcKey ? calcKey.slice(2) : ''
    const parts = [['土地', lc, '#1d4ed8'], ['營造', bc, '#0d9488'], ['管銷稅捐', price * m, '#b45309'], ['利息', (lc + bc + price * m) * i, '#7c3aed'], ['利潤', price - (lc + bc + price * m) * (1 + i), '#64748b']]
    let h = '<div class="kpis">'
    h += kpi('成本推算售價', fmt(price, 1), '萬／坪', `含 ${fmt(p * 100, 1)}% 利潤`)
    h += kpi('不賺錢的成本價', fmt(cost, 1), '萬／坪', '利潤設為零')
    h += kpi('每坪可售面積分攤的土地', fmt(lc, 1), '萬／坪', `1 坪土地可賣 ${fmt(per, 2)} 坪`)
    h += kpi('土地占售價', fmt(lc / price * 100, 0), '%', `營造占 ${fmt(bc / price * 100, 0)}%`)
    h += '</div>'
    h += `<h3>每坪售價怎麼組成</h3><div class="stack">${parts.map(([t, v, c]) => `<span style="width:${Math.max(0, v) / price * 100}%;background:${c}" title="${t} ${fmt(v, 1)} 萬">${t} ${fmt(v, 1)}</span>`).join('')}</div>`
    if (pre) {
      const gap = (pre / price - 1) * 100
      const landMax = ((pre * (1 - m * k)) / k - bc) * per
      h += `<h3>和${esc(name)}的實際預售價比</h3><div class="card">${esc(name)}近四季預售單價中位數是 <b>${fmt(pre, 1)} 萬／坪</b>，比這組參數推算的售價<b>${gap >= 0 ? '高' : '低'} ${fmt(Math.abs(gap), 1)}%</b>。差距大不一定代表賣貴或賣便宜，常見原因是實際建地比帶入的地價貴、容積或營造成本和預設不同。<br>反過來算：要賣 ${fmt(pre, 1)} 萬／坪、又要維持 ${fmt(p * 100, 1)}% 利潤，建商最多出得起 <b>${landMax > 0 ? fmt(landMax, 1) + ' 萬／坪' : '零（營造與費用已超過售價）'}</b>的地價。</div>`
    }
    h += '<p class="note">簡化之處：沒有算車位收入、地下室與公共設施的實際成本差異、分期付款的資金時間、合建分回、土地增值稅與容積移轉代金。實際個案要以建築設計與正式估價為準。營造單價預設 20 萬／坪只是鋼筋混凝土住宅大樓的粗略假設，各地區、樓高與構造差很多，請換成你掌握的數字。</p>'
    out.innerHTML = h
  }

  // ── 解約與再售 ───────────────────────────────────────
  // 列：[縣市, 行政區, 建案, 棟及號, 樓層, 原簽約日, 解約日, 原單價, 原總價, 坪數, 再售[日,單價,總價,再售又解約,筆數]|null, 同案解約後單價中位, 同案解約後筆數, 後手早於解約日, 特殊交易]
  let canP = null
  function loadCancel() { return canP || (canP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'data/cancel.js'; s.onload = () => res(window.PW_CANCEL.rows); s.onerror = () => { canP = null; rej(new Error('載入失敗')) }; document.head.appendChild(s) })) }
  const dLabel = d => { d = String(d); return d.length < 6 ? '—' : d.slice(0, -4) + '/' + d.slice(-4, -2) + '/' + d.slice(-2) }
  const canDiff = r => { const s = r[10]; if (!s) return null; return (r[7] && s[1]) ? (s[1] / r[7] - 1) * 100 : (r[8] ? (s[2] / r[8] - 1) * 100 : null) }
  const canVerdict = d => d == null ? '尚無再售' : d > .1 ? '再售較高' : d < -.1 ? '再售較低' : '同價'
  function canSummary(rows) {
    const rs = rows.filter(r => r[10]), ds = rs.map(canDiff).filter(d => d != null)
    const up = ds.filter(d => d > .1), dn = ds.filter(d => d < -.1), same = ds.length - up.length - dn.length
    const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), i = (s.length - 1) / 2; return (s[Math.floor(i)] + s[Math.ceil(i)]) / 2 }
    const share = n => ds.length ? Math.round(n / ds.length * 100) + '%' : '—'
    return '<div class="kpis">' +
      kpi('註記解約', fmt(rows.length), '戶', '開放資料中有解約註記者') +
      kpi('解約後同戶再成交', fmt(rs.length), '戶', rows.length ? `占 ${Math.round(rs.length / rows.length * 100)}%` : '') +
      kpi('再售比解約前高', share(up.length), '', up.length ? `${up.length} 戶，中位 ${pct(med(up))}` : '') +
      kpi('再售同價', share(same), '', `${same} 戶`) +
      kpi('再售比解約前低', share(dn.length), '', dn.length ? `${dn.length} 戶，中位 ${pct(med(dn))}` : '', dn.length ? 'down' : '') +
      '</div>'
  }
  let csort = { f: 6, dir: -1 }
  function canTable(rows, el, withProj) {
    const cols = [[2, '建案'], [3, '戶別'], [5, '原簽約'], [7, '原單價'], [8, '原總價'], [6, '解約日'], ['rd', '再售日'], ['ru', '再售單價'], ['rt', '再售總價'], ['df', '價差'], [11, '同案解約後中位']]
    const use = withProj ? cols : cols.slice(1)
    const val = (r, f) => f === 'rd' ? (r[10] && r[10][0]) : f === 'ru' ? (r[10] && r[10][1]) : f === 'rt' ? (r[10] && r[10][2]) : f === 'df' ? canDiff(r) : r[f]
    const draw = () => {
      const s = rows.slice().sort((a, b) => { const x = val(a, csort.f), y = val(b, csort.f); if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * csort.dir })
      const shown = s.slice(0, 400)
      el.innerHTML = `<div class="tblwrap" style="max-height:560px;overflow:auto"><table><thead><tr>${use.map(([f, t]) => `<th data-s="${f}">${t}${String(csort.f) === String(f) ? (csort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead><tbody>` +
        shown.map(r => { const d = canDiff(r), s2 = r[10]; return '<tr>' + (withProj ? `<td><a class="lnk" data-l="${r[0]}" data-d="${esc(r[1])}" data-p="${esc(r[2])}">${esc(r[2])}</a> <span class="muted">${esc(CTY[r[0]].slice(0, 2) + r[1])}</span></td>` : '') +
          `<td${withProj ? '' : ' style="text-align:left"'}>${esc(r[3] || '未登載')}${r[4] ? '　' + r[4] + ' 樓' : ''}${r[14] ? ' <span class="muted">特殊</span>' : ''}</td><td>${dLabel(r[5])}</td><td>${r[7] ? fmt(r[7], 1) : '—'}</td><td>${fmt(r[8])}</td><td>${dLabel(r[6])}</td>` +
          (s2 ? `<td>${dLabel(s2[0])}${r[13] ? ' <span class="muted" title="再售契約日早於解約日">早於解約</span>' : ''}${s2[3] ? ' <span class="muted">又解約</span>' : ''}</td><td>${s2[1] ? fmt(s2[1], 1) : '—'}</td><td>${fmt(s2[2])}</td><td class="${d > .1 ? 'up' : d < -.1 ? 'down' : ''}">${d == null ? '—' : Math.abs(d) <= .1 ? '同價' : pct(d)}</td>` : '<td colspan="4" style="text-align:center" class="muted">尚無同戶再成交紀錄</td>') +
          `<td>${r[11] ? fmt(r[11], 1) + ` <span class="muted">${r[12]} 筆</span>` : '—'}</td></tr>` }).join('') +
        `</tbody></table></div><p class="note">共 ${rows.length} 戶${rows.length > 400 ? '，只列前 400 戶，請用篩選縮小範圍' : ''}。單價萬元／坪（已扣車位），總價萬元（含車位）。價差優先比單價，算不出單價時比總價。點欄名可排序。</p>`
      el.querySelectorAll('th[data-s]').forEach(th => th.onclick = () => { const f = isNaN(th.dataset.s) ? th.dataset.s : +th.dataset.s; csort = { f, dir: String(csort.f) === String(f) ? -csort.dir : -1 }; draw() })
      el.querySelectorAll('a[data-p]').forEach(a => a.onclick = () => openProj(a.dataset.l, a.dataset.d, a.dataset.p))
    }
    draw()
  }
  const CAN_NOTE = '<div class="warn"><b>這份解約名單並不完整。</b>內政部的批次開放資料只在檔案產製當時把解約寫回原成交紀錄，之後才申報的解約要等檔案重新產製才會出現。目前全國只抓得到 2,254 戶，多數是簽約後不久就解約的案件；外界以官方查詢網站逐筆統計的解約數約為這裡的五倍。完整的現況請到<a class="lnk" href="https://lvr.land.moi.gov.tw/" target="_blank" rel="noopener">內政部實價查詢服務網</a>逐案查詢；該網站設有防止程式自動查詢的機制，所以本站沒有去大量擷取。</div>'
  function renderCancel() {
    $('#cancelNote').innerHTML = CAN_NOTE
    const body = $('#cancelBody'); body.innerHTML = '<div class="note">載入中⋯</div>'
    loadCancel().then(all => {
      const L = $('#xCounty').value, mode = $('#xMode').value, kw = $('#xq').value.trim().replace(/\s+/g, '').toLowerCase()
      let rows = L === '*' ? all : all.filter(r => r[0] === L)
      if (kw) rows = rows.filter(r => (r[2] + r[1]).toLowerCase().includes(kw))
      const sum = canSummary(rows)
      if (mode !== 'all') rows = rows.filter(r => { const v = canVerdict(canDiff(r)); return mode === 'rs' ? !!r[10] : mode === 'up' ? v === '再售較高' : mode === 'same' ? v === '同價' : mode === 'down' ? v === '再售較低' : !r[10] })
      body.innerHTML = sum + '<h3>逐戶明細</h3><div id="canTbl"></div>'
      canTable(rows, $('#canTbl'), true)
    }).catch(() => { body.innerHTML = '<div class="note">解約資料載入失敗，請重新整理。</div>' })
  }
  function projCancel(L, dname, name) {
    const el = $('#projCancel'); if (!el) return
    loadCancel().then(all => {
      const rows = all.filter(r => r[0] === L && r[1] === dname && r[2] === name)
      if (!rows.length) { el.innerHTML = '<h3>解約紀錄</h3><p class="note">開放資料裡這個建案沒有解約註記。這不代表沒有解約，名單並不完整，請到內政部實價查詢服務網確認。</p>'; return }
      el.innerHTML = '<h3>解約紀錄與解約後再成交</h3>' + canSummary(rows) + '<div id="pcTbl" style="margin-top:10px"></div><p class="note">名單不完整，說明見「解約與再售」分頁。「同案解約後中位」是同一建案在該戶解約日之後成交的單價中位數。</p>'
      canTable(rows, $('#pcTbl'), false)
    }).catch(() => { el.innerHTML = '' })
  }

  // ── 說明頁 ───────────────────────────────────────────
  function about() {
    $('#aboutBody').innerHTML = `
<h2>資料與方法</h2>
<p>這個網站回答的問題是「這一區、這個建案的<b>價格</b>合不合理」。賣得好不好、解約多不多，不是這裡的重點。</p>
<h3>資料來源</h3>
<ul>
<li>內政部不動產成交案件實際資訊資料供應系統（實價登錄開放資料）110 年第 1 季到 115 年第 3 季各季批次檔，加上最新一期。共整理預售屋買賣 ${fmt(C.meta.pre)} 筆，另有成屋買賣、純土地買賣與住宅租賃。</li>
<li>房價所得比、貸款負擔率：內政部不動產資訊平台，縣市層級。</li>
<li>行政區界：內政部國土測繪中心。</li>
</ul>
<p class="muted">資料整理時間：${esc(C.meta.built.slice(0, 10))}。「近四季」指 ${esc(C.meta.win)}（依交易日）；115 年第 4 季還沒登錄完，不列入。</p>
<h3>怎麼算</h3>
<div class="tblwrap"><table><thead><tr><th>項目</th><th style="text-align:left">算法</th></tr></thead><tbody>
<tr><td>每坪單價</td><td style="text-align:left;white-space:normal">（總價 − 車位總價）÷（建物面積 − 車位面積）。車位有面積卻沒拆出價格的交易不計。</td></tr>
<tr><td>納入的交易</td><td style="text-align:left;white-space:normal">住宅大樓、華廈、公寓、套房，用途含住家；排除一樓與地下層、一次買多層、備註有親友、員工、關係人、地上權、債務、合建分回等字樣的交易，以及已註記解約者。</td></tr>
<tr><td>預售、新成屋、中古</td><td style="text-align:left;white-space:normal">預售＝預售屋買賣檔；新成屋＝成屋買賣中屋齡 5 年內的大樓與華廈；中古＝屋齡逾 5 年的大樓與華廈。</td></tr>
<tr><td>公設比</td><td style="text-align:left;white-space:normal">新成屋的（建物面積 − 車位 − 主建物 − 附屬建物 − 陽台）÷（建物面積 − 車位）。</td></tr>
<tr><td>租金與收益率</td><td style="text-align:left;white-space:normal">住宅租賃實價登錄的每坪月租中位數。毛收益率＝新屋每坪月租 × 12 ÷ 新成屋每坪單價，沒有扣空置、稅費與管理費。</td></tr>
<tr><td>樓層價差</td><td style="text-align:left;white-space:normal">同一建案 20 筆以上、樓層跨 6 層以上時，以單價對樓層與成交月份做迴歸，取樓層係數占單價中位數的比例。</td></tr>
<tr><td>解約後再售</td><td style="text-align:left;white-space:normal">以開放資料「解約情形」欄有註記的預售成交為準。同一建案、同一棟及號、同一樓層、扣車位面積相差 5% 以內，且契約日在解約那筆之後的成交，視為同戶再售；有多筆時取最後一筆。價差優先比扣車位後的每坪單價。這是依欄位比對的推論，不是身分認定。</td></tr>
<tr><td>素地行情</td><td style="text-align:left;white-space:normal">交易標的為純土地、面積 100 平方公尺以上，依都市計畫使用分區分組，三年合併計算。</td></tr>
</tbody></table></div>
<h3>限制</h3>
<ul>
<li>中位數會受當季賣的產品影響。某一季剛好高單價建案集中成交，數字會跳，不代表同一間房子變貴。</li>
<li>實價登錄的行政區，新竹市與嘉義市不分區。</li>
<li>解約資料在批次開放檔裡並不完整（全部只有 2,254 筆註記），「解約與再售」分頁只呈現抓得到的這一部分，不提供銷售率與解約率。</li>
<li>建案沒有座標，地圖只到行政區。建案名稱以申報內容為準，同名或改名的建案可能被合併或拆開。</li>
<li>土地成交量少、個案差異大，只能當量級參考。</li>
</ul>
<h3>聲明</h3>
<p>本站由中泰不動產估價師聯合事務所整理公開資料製作，數字未經官方認證，也不是不動產估價報告，不構成買賣、投資或貸款建議。有疑義請以內政部不動產交易實價查詢服務網為準。</p>`
  }

  // ── 分頁 ─────────────────────────────────────────────
  function showTab(t) {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t))
    document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + t))
    if (t === 'area' && map) setTimeout(() => map.invalidateSize(), 50)
    if (t === 'cancel') renderCancel()
    if (t === 'calc' && !calcKey) setCalcDist(selKey && selKey.length > 1 ? selKey : 'f|林口區')
    window.scrollTo(0, 0)
  }

  function init() {
    const opts = ORDER.filter(L => C.CT[L]).map(L => `<option value="${L}">${CTY[L]}</option>`).join('')
    $('#selCounty').innerHTML = '<option value="*">全國</option>' + opts; $('#cCounty').innerHTML = opts
    $('#metric').innerHTML = METRICS.map(m => `<option value="${m.id}">${m.label}</option>`).join('')
    $('#metric').onchange = e => { metric = METRICS.find(m => m.id === e.target.value); paint() }
    $('#selCounty').onchange = e => { const L = e.target.value; selKey = null; fillDist(L); layer.setStyle(styleOf); renderArea(L); if (L !== '*') { const pts = Object.keys(center).filter(k => k[0] === L).map(k => center[k]); if (pts.length) map.fitBounds(window.L.latLngBounds(pts).pad(.15)) } else map.setView([24.3, 121], 8); history.replaceState(null, '', '#area/' + L) }
    $('#selDist').onchange = e => { const k = e.target.value; if (k.length === 1) { selKey = null; layer.setStyle(styleOf); renderArea(k) } else selectDist(k) }
    document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { showTab(b.dataset.tab); if (b.dataset.tab !== 'proj') history.replaceState(null, '', '#' + b.dataset.tab) })
    let tm; $('#q').oninput = e => { clearTimeout(tm); tm = setTimeout(() => search(e.target.value), 180) }
    $('#cCounty').onchange = e => setCalcDist(distsOf(e.target.value)[0]); $('#cDist').onchange = e => setCalcDist(e.target.value)
    $('#calcForm').oninput = e => { if (e.target.tagName === 'INPUT') calc() }
    $('#calcForm').onsubmit = e => e.preventDefault()
    $('#xCounty').innerHTML = '<option value="*">全國</option>' + opts
    $('#xCounty').onchange = renderCancel; $('#xMode').onchange = renderCancel
    let tx; $('#xq').oninput = () => { clearTimeout(tx); tx = setTimeout(renderCancel, 250) }
    initMap(); paint(); about(); fillDist('*')
    const h = decodeURIComponent(location.hash.slice(1)), [tab, arg] = [h.split('/')[0], h.split('/').slice(1).join('/')]
    if (tab === 'proj' && arg) { const [L, d, ...n] = arg.split('|'); renderArea('*'); openProj(L, d, n.join('|')) }
    else if (tab === 'area' && arg && C.DS[arg]) selectDist(arg)
    else if (tab === 'area' && arg && C.CT[arg]) { $('#selCounty').value = arg; fillDist(arg); renderArea(arg) }
    else { renderArea('*'); if (tab === 'calc' || tab === 'about' || tab === 'cancel') showTab(tab) }
  }
  init()
})()
