# 新案價格觀測

網址：https://zonetai.github.io/land-readjustment-map/price/

用內政部實價登錄開放資料看「價格」：行政區的預售、新成屋、中古單價與價差，預售產品結構，車位、公設比、租金收益率、素地行情，以及每個預售建案的單價、樓層價差與開賣至今的變動。另有簡化的土地開發分析試算。純靜態網頁。

## 檔案

| 路徑 | 內容 |
|---|---|
| `index.html`、`app.js`、`app.css` | 介面。地圖用 `../platform/vendor/leaflet.js` |
| `data/core.js` | 行政區與縣市彙整（每季中位數、年度結構、素地、最新指標） |
| `data/proj-<縣市代碼>.js` | 各縣市建案價格檔案，點到才載入 |
| `data/index.js` | 建案搜尋索引 |
| `data/towns.js` | 行政區界（由 `platform/packs/economy/data/towns.js` 簡化） |
| `build/mk.js` | 把彙整結果轉成上面資料檔的腳本 |

## 資料更新方式

政府網站從雲端連不到，要在使用者電腦的瀏覽器裡執行：開 `https://plvr.land.moi.gov.tw/DownloadOpenData`，在該頁以程式下載各季 `DownloadSeason?season=<季>&type=zip&fileName=lvr_landcsv.zip`（有 CORS），解壓後在瀏覽器內彙整，再把彙整結果帶回來跑 `build/mk.js`。原始逐筆資料不進版控。

2026-11-30 版：110S1～115S3 加最新一期，預售 474,226 筆，建案 8,955 個（5 筆以上）。

算法與限制寫在網站的「資料與方法」分頁。
