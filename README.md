# 電影排片工具 (Film Scheduler)

管理電影片單與場次的 Web App，支援月曆檢視與重疊警示。

## 功能

- 管理片單：新增、編輯、刪除電影
- 為每部電影新增多個場次（日期 + 時間）
- 月曆檢視所有場次，點擊日期展開詳情
- 不同電影以不同顏色區分
- 自動偵測同日場次時間重疊

## 技術棧

- React + Vite
- Tailwind CSS
- localStorage（資料持久化）
- Firebase Hosting（部署）

## 啟動方式

```bash
# 安裝相依套件
npm install

# 啟動開發伺服器（預設 http://localhost:5173）
npm run dev

# 建置生產版本
npm run build

# 本機預覽生產版本
npm run preview
```

## 部署到 Firebase Hosting

```bash
# 安裝 Firebase CLI（若尚未安裝）
npm install -g firebase-tools

# 登入 Firebase
firebase login

# 建置並部署
npm run build && firebase deploy
```

部署前請至 `.firebaserc` 將 `film-scheduler-placeholder` 換成實際的 Firebase Project ID。

## 環境變數

複製 `.env.example` 為 `.env.local` 並填入對應值：

```
VITE_TMDB_API_KEY=your_key_here
```
