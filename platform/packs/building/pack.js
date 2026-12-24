// 圖資包：建物年份與構造（building）。目前只有臺北市民國 90 年以後的執照；資料來源與限制見 NOTES.md
;(function () {
  'use strict'
  const SRC = '臺北市建築管理工程處（建照套繪圖、使用執照摘要、建造執照摘要）'
  const SRC_URL = 'https://data.taipei/dataset/detail?id=c876ff02-af2e-4eb8-bd33-d444f5052733'
  const UPDATED = '2026-12-24'
  const A = '88年以前領建照（舊耐震規範）'
  const COLORS = { [A]: '#dc2626', '89年～94年6月領建照': '#f59e0b', '94年7月～100年6月領建照': '#38bdf8', '100年7月以後領建照': '#2563eb', '其他（增建或年份不明）': '#94a3b8' }
  const FIELDS = [['竣工', '竣工'], ['使照', '使用執照核發'], ['建照', '建造執照核發'], ['地上', '地上層數'], ['地下', '地下層數'], ['區塊', '這個區塊的層數'], ['構造', '構造'], ['戶數', '戶數'],
    ['規範說明', '耐震規範版本（依建照時間推估）'], ['類別', '建造類別'], ['使照號', '使用執照'], ['建照號', '建造執照'], ['備註', '備註']]
  const P = (f) => f.properties || {}
  const when = (p) => (p['竣工'] && !/竣工日期晚於/.test(p['備註'] || '') ? p['竣工'] + '完工' : p['使照'] ? p['使照'] + '領使用執照' : p['建照'] ? p['建照'] + '領建造執照' : '年份不明')
  const body = (p) => [p['地上'] ? `地上 ${p['地上']} 層` : '', p['地下'] ? `地下 ${p['地下']} 層` : '', p['構造'] || ''].filter(Boolean).join('、')

  GIS.registerPack({
    id: 'building',
    name: '建物年份與構造',
    icon: 'building-2',
    order: 6,
    datasets: [
      {
        id: 'tp_bldg', name: '臺北市建物執照（90年以後，建物範圍）', file: 'packs/building/data/tp_bldg.js', geometry: 'polygon', count: 10051, showAsLayer: true, group: '臺北市',
        style: { weight: 1, fillOpacity: 0.55 }, styleBy: { field: '分級', map: COLORS }, labelField: '名稱', popupFields: FIELDS, minZoom: 14,
        source: SRC, sourceUrl: SRC_URL, updated: UPDATED,
        note: '只收民國 90 年以後的執照。沒有上色的房子不代表有問題，多半是更早蓋的，公開資料沒有。',
      },
      {
        id: 'tp_bldg_pt', name: '臺北市使用執照（套繪圖沒畫到，門牌點位）', file: 'packs/building/data/tp_bldg_pt.js', geometry: 'point', count: 2114, showAsLayer: true, group: '臺北市',
        style: { radius: 5 }, styleBy: { field: '分級', map: COLORS }, labelField: '名稱', popupFields: FIELDS, minZoom: 13,
        source: SRC + '；位置用臺北市門牌位置數值資料', sourceUrl: SRC_URL, updated: UPDATED,
        note: '紅點是 90 年以後才領使用執照，但建照在 88 年以前就核發的房子，多半依舊耐震規範設計。',
      },
    ],
    checks: [{
      id: 'bldg_age', name: '建物年份與構造（臺北市）', order: 5, source: '臺北市建築管理工程處', layer: 'tp_bldg', timeout: 30000,
      run: async (pt, ctx) => {
        if (pt.lat < 24.95 || pt.lat > 25.22 || pt.lng < 121.44 || pt.lng > 121.68) return { level: 'na', headline: '目前只有臺北市的資料' }
        const [poly, point] = await Promise.all([ctx.data('tp_bldg'), ctx.data('tp_bldg_pt')])
        let hit = ctx.containing(poly, pt).sort((a, b) => !!P(b)['使照號'] - !!P(a)['使照號'] || (P(b)['地上'] || 0) - (P(a)['地上'] || 0))[0], near = 0
        if (!hit) { const n = ctx.within(point, pt, 15)[0]; if (n) { hit = n.feature; near = n.dist } }
        if (!hit) {
          let county = ''
          try { county = ((await ctx.admin(pt)).county || '').replace(/台/g, '臺') } catch (e) { county = '' }
          if (county && county !== '臺北市') return { level: 'na', headline: '目前只有臺北市的資料' }
          return { level: 'na', headline: '查無民國 90 年以後的執照', detail: '這裡如果有房子，可能是 90 年以前蓋的，也可能是公開資料沒有收到。確切的完工日期請看建物登記謄本的「建築完成日期」。' }
        }
        const p = P(hit), old = p['分級'] === A
        const built = !!p['使照號']
        const detail = [
          near ? `依門牌位置比對，距離點選處約 ${Math.max(1, Math.round(near))} 公尺，請確認是不是同一棟。` : '',
          `${p['名稱']}。`,
          p['建照'] ? `建造執照在${p['建照']}核發，` : '',
          p['規範說明'] && p['規範說明'] !== '無法判斷' ? `推估適用耐震設計規範：${p['規範說明']}。` : '耐震規範版本無法由執照判斷。',
          old ? '這棟雖然在 921 地震後完工，但建照在規範修正前就核發，建議確認結構設計依據。' : '',
          p['備註'] ? `注意：${p['備註']}。` : '',
        ].filter(Boolean).join('')
        return {
          level: old ? 'warn' : 'info',
          headline: built ? `${when(p)}${body(p) ? '，' + body(p) : ''}` : `${when(p)}，查無使用執照`,
          detail,
          reportText: built && !near ? `依臺北市建築管理工程處公開資料，查詢地點之建物領有使用執照（${p['使照號']}）${p['竣工'] && !/竣工日期晚於/.test(p['備註'] || '') ? `，竣工日期為${p['竣工']}` : p['使照'] ? `，核發日期為${p['使照']}` : ''}${body(p) ? `，${body(p)}` : ''}。` : '',
        }
      },
    }],
  })
})()
