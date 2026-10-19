# 影展排片助手

**網址：** https://film-scheduler.web.app
**GitHub：** https://github.com/jessieyang-dev/film-scheduler

讓使用者輸入電影場次，根據條件自動排出建議觀影片單。

---

## 技術棧

- **React + Vite** — 前端框架與建置工具
- **Tailwind CSS** — 樣式
- **Firebase Hosting** — 部署
- **localStorage** — 資料儲存（無後端）
- **TMDB API** — 電影海報搜尋，key 從 `VITE_TMDB_API_KEY` 讀取

---

## 專案結構

```
film-scheduler/
├── src/
│   ├── App.jsx                        # 路由與頁面切換
│   ├── main.jsx                       # 進入點
│   ├── index.css                      # Tailwind 全域樣式
│   ├── components/
│   │   ├── Navbar.jsx
│   │   └── TmdbSearch.jsx             # TMDB 電影搜尋元件
│   ├── pages/
│   │   ├── MovieManager.jsx           # 電影與場次管理
│   │   ├── Suggestions.jsx            # 排片建議（呼叫 scheduler）
│   │   ├── CalendarView.jsx           # 月曆檢視
│   │   └── ComingSoon.jsx
│   ├── hooks/
│   │   ├── useMovies.js               # 電影資料 CRUD + localStorage
│   │   ├── useSchedulerSettings.js    # 排片設定 + localStorage
│   │   └── usePlans.js                # 已儲存片單管理
│   ├── utils/
│   │   ├── scheduler.js               # 排片演算法核心
│   │   ├── colors.js                  # 電影色彩對應
│   │   ├── icsExport.js               # 匯出 .ics 行事曆
│   │   └── tmdb.js                    # TMDB API 呼叫
│   └── data/
│       └── festivals/                 # 預載影展 JSON（import.meta.glob 自動載入）
│           ├── tfai-2026-may.json
│           ├── tfai-2026-june.json
│           └── taipei-lit-film-2026.json
├── Public/
│   └── Capture.png
├── index.html
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
├── firebase.json
├── .firebaserc
└── .env.example
```

---

## 資料結構

### 電影（`useMovies.js`，localStorage key: `film-scheduler-movies`）

```js
{
  id: string,         // Date.now().toString(36) + random
  title: string,
  runtime: number,    // 分鐘
  poster: string,     // TMDB 海報 URL
  sessions: Session[]
}
```

```js
// Session
{
  id: string,
  datetime: string,   // "2026-05-17T16:50:00"（秒補零後存入）
  venue: string,
  soldOut: boolean
}
```

`importFestivalWithMode(festival, mode)`：
- `'overwrite'` — 同名電影以影展版本覆蓋（場次替換）
- `'merge'` — 同名電影保留既有場次，影展場次附加

### 排片設定（`useSchedulerSettings.js`，localStorage key: `film-scheduler-settings`）

```js
{
  mode: 'all' | 'best',       // 全部排入 vs 盡量多排
  limitMode: 'single' | 'daily',
  dailyLimit: number,          // limitMode=single 時每日上限
  dailyLimits: number[7],      // limitMode=daily 時，依星期幾 [Sun..Sat]
  optimization: 'compact' | 'spread',
  avoidConsecutive: boolean,   // 避免連續日期排片
  excludeSoldOut: boolean,
  excludePast: boolean,
  extraBuffer: number,         // 場次間額外緩衝分鐘
  excludedIds: string[]        // 手動排除的電影 id
}
```

---

## 排片演算法（`src/utils/scheduler.js`）

### `generateSchedule(movies, options)`

1. **排序**：依可用場次數由少到多（最受限優先，most-constrained first）
2. **逐部電影**選出候選場次，過濾條件：
   - 過濾已售罄 / 已過期場次
   - 該日場次數未超過每日上限
   - `canFit()`：與同日已排場次無時間衝突
     - 緩衝：同場館 15 分鐘、不同場館 30 分鐘，加上 `extraBuffer`
3. **最佳化選擇**：
   - `compact`：優先填入已有場次的日期（集中），再選最早空白日
   - `spread`：優先選場次數最少的日期（分散），再選最早日
4. **avoidConsecutive**：每排入一天，前後相鄰日加入封鎖集合
5. 回傳 `{ schedule, conflicts, totalMovies, totalDays }`

### `generateTwoSolutions(movies, options)`

生成主方案後，嘗試強制替換一部電影的場次（優先選有最多替代場次的電影），產生第二個不同排法，讓使用者比較。

---

## 預載影展資料

- 存放於 `src/data/festivals/`
- 新增 JSON 檔即自動出現在載入選單（`import.meta.glob`）
- JSON 格式：

```json
{
  "id": "tfai-2026-may",
  "name": "國家影視聽中心 2026 五月",
  "venue": "國家影視聽中心",
  "year": 2026,
  "month": 5,
  "movies": [
    {
      "title": "電影名稱",
      "runtime": 96,
      "year": 2024,
      "sessions": [
        { "datetime": "2026-05-17T16:50", "venue": "大影格" },
        { "datetime": "2026-05-30T14:00", "venue": "大影格", "soldOut": true }
      ]
    }
  ]
}
```

- `year`（電影出品年）為選填，不顯示於前端
- `soldOut` 為選填，預設 false

---

## 部署

```bash
cd film-scheduler
VITE_TMDB_API_KEY=xxx npm run build
firebase deploy
```
