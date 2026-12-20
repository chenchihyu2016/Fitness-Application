# Fitness-Application

健身紀錄 PWA：記錄每天的重訓、飲食和動作，資料寫進你自己的 Google 試算表。前端和後端一起部署成一個 Cloudflare Worker。

畫面照「健身 App 介面」設計稿做。登入 Google、選好試算表之後，課表、上次表現、每組紀錄、體重、飲食、常吃餐點和目標都讀寫你的試算表（有氧目前只存在手機上）；照片和影片存到你的 Google 雲端硬碟。沒設定的部分會以示範模式執行。

## 畫面

| 分頁 | 內容 |
| --- | --- |
| 歡迎 | 第一次使用：登入 Google、選試算表、可以開始 |
| 訓練 | 這週課表（可切換上一週、下一週）、每組重量和次數、休息計時、有氧、體重、上次表現 |
| 飲食 | 今日蛋白質和熱量、拍照估算、營養標示、手動輸入、常吃的食物 |
| 動作 | 錄一組影片，從影片平均取 8 張畫面給 AI 看，存成那一組的備註 |
| 設定 | Google 登入、選試算表、飲食分頁、照片影片資料夾、課表讀法、AI 金鑰、語言 |
| 目標設定 | 減脂、增肌、維持三種模式，用 Mifflin-St Jeor 算每天熱量和蛋白質 |

## 技術

- Vue 3 + Vite + TypeScript + Pinia + vue-router（hash 路由）
- 後端：Cloudflare Worker（`worker/src/index.ts`），同時送出 `dist/` 的靜態檔
- AI：Claude Sonnet 5.5，用使用者自己的 Anthropic 金鑰，金鑰加密後存在 Worker 的 KV
- 介面文字放在 `src/i18n/`，繁體中文和英文。第一次打開跟著瀏覽器語言，之後在設定切換，登入後跟著帳號同步
- 設定（試算表、資料夾、語言等）存在 Worker 的 KV，登入同一個 Google 帳號的裝置會帶出同樣的設定

## 試算表

課表讀第一個分頁：每週一個 7 欄寬的區塊（W1 在 A:G、W2 在 H:N…），每天以「DAY n｜日期：12/14」開頭。記錄一組時，重量、次數和組數會寫回那週課表的同一格，下週打開時就是「上次表現」。

飲食寫進「飲食紀錄」分頁（名稱可在設定裡改）：每天一個區塊，A 欄日期、B 欄早餐到宵夜，App 把那一餐的食物用「+」接起來寫進 C 欄。食物都在常吃清單裡時，D 到 F 欄保留試算表原本的 SUMIF 公式；有照片估算的食物時，直接寫入數字。新的一天會用最後一個有日期的區塊之後、第一個空白區塊，並填上日期。

常吃餐點放在同一分頁的 J 到 N 欄（名稱、蛋白質、碳水、脂肪、餐別），標題列是 K 欄寫著「蛋白質」的那一列。App 只會新增食物和更新餐別，不會改你填的數字。

目標存在「目標設定」分頁，沒有的話 App 會自己建立。

## 開發

需要 Node 22（見 `.nvmrc`）和 yarn 1。

```sh
yarn install
yarn dev          # 前端，http://localhost:5173，/api 轉給 8787
yarn dev:server   # Worker，http://localhost:8787
yarn test         # 單元測試
yarn lint         # ESLint + Prettier
yarn build        # 型別檢查並輸出 dist/
```

本機跑 Worker 前，把 `worker/.dev.vars.example` 複製成 `worker/.dev.vars`，換成你自己的值。`.dev.vars` 不會進 git。

## 設定值

不填也能跑，會用示範模式（模擬登入、資料只存在手機上、AI 回示範結果）。

| 名稱 | 放在哪 | 用途 |
| --- | --- | --- |
| `VITE_GOOGLE_CLIENT_ID` | `.env.production`（已填好） | 前端的 Google 登入 |
| `GOOGLE_CLIENT_ID` | `worker/wrangler.jsonc` 的 `vars`（已填好） | Worker 檢查登入憑證是不是發給這個 app 的 |
| `KEY_ENCRYPTION_SECRET` | Worker secret：`npx wrangler secret put KEY_ENCRYPTION_SECRET --config worker/wrangler.jsonc` | 加密使用者的 AI 金鑰，請用一長串隨機字 |
| `AI_KEYS` | KV namespace 綁定 | 存加密後的 AI 金鑰和各帳號的設定 |
| `VITE_GOOGLE_API_KEY` | `.env.production`（已填好） | Google Picker，限定只能從這個網址使用 |

兩個 Google Client ID 是同一個值。Client ID 不是密鑰（網頁上看得到），所以直接放在 repo 裡，不用在 Cloudflare 後台另外設；後台如果也設了同名的變數，部署時會被這裡的值蓋掉。Google OAuth 用戶端要把部署後的網址加到「已授權的 JavaScript 來源」，權限範圍是 `openid email profile` 和 `drive.file`。

建立 KV：

```sh
npx wrangler kv namespace create AI_KEYS
```

已建立並填進 `worker/wrangler.jsonc` 的 `kv_namespaces`。KV 綁定要寫在設定檔裡：在 Cloudflare 後台加的綁定，下次部署會被設定檔蓋掉。密鑰（Secret）則不受部署影響。

## 部署到 Cloudflare

1. Cloudflare 後台 → Workers & Pages → Create → Import a repository，選 `Fitness-Application`
2. Build command：`yarn build`
3. Deploy command：`npx wrangler deploy --config worker/wrangler.jsonc`
4. 在 Worker 的 Variables and Secrets 設 `KEY_ENCRYPTION_SECRET`（Secret 類型），並建立 KV `AI_KEYS`
5. 部署完會拿到 `fitness-application.<你的子網域>.workers.dev` 的網址

之後推到 `master` 就會自動重新部署。

## API

| 路徑 | 說明 |
| --- | --- |
| `GET /api/health` | 回報 Google 和金鑰儲存是否設定好 |
| `POST /api/settings/get`、`/api/settings/save` | 讀寫這個 Google 帳號的設定 |
| `POST /api/ai/key` | 存 AI 金鑰（加密，綁定登入的 Google 帳號） |
| `POST /api/ai/key/delete` | 刪除 AI 金鑰 |
| `POST /api/ai/meal` | 1 到 4 張餐點照片 → 營養估算 |
| `POST /api/ai/label` | 營養標示照片 → 每份營養 |
| `POST /api/ai/form` | 最多 8 張影片截圖 → 動作建議 |
| `POST /api/ai/plan` | 用 AI 重新讀某一週的課表 |

除了 health，都要帶 Google 登入的 `Authorization: Bearer <access token>`。

Claude 開了伺服器端備援（`fallbacks: 'default'`）：如果 Sonnet 5.5 的安全檢查擋下一個請求，API 會改用備援模型重試，不會直接失敗。

## 還沒做的

- 休息秒數的設定（之後再決定做法）
- 休息結束的 Web Push 推播（目前只在 app 開著時跳本機通知）
- GPT（OpenAI）：還沒接上，選了會顯示示範結果
- 當前這組的重量和次數還是用 + − 按鈕，不是直接輸入數字
