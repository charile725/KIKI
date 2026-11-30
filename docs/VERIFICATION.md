# 驗證紀錄與驗收邊界

補充：AI 分身工作室在尚未建立分身時新增「使用預設虛擬模特試穿」入口，明示免照片及建立分身為選用功能；已有分身的卡片說明指向「選好整套搭配 → 用我的分身試穿」。試穿間的卡片標題也依是否已有分身切換，保留原有照片使用說明、隱私設定與逐次同意流程。本次補查手機與電腦共 10 項瀏覽器測試通過，正式建置通過。補充部署 `dpl_CV4ZJ3wg4XAcmhGMkDoQa2hDvPuM` 已為 READY，正式網址維持不變。

## 2026-11-30：共用導覽、選用分身試穿與緊身偏好

已部署至 https://ai-sale-alpha.vercel.app ，Vercel 部署 `dpl_AGoBeWXXk1oASPLT88TMj9DNGMK4` 為 READY。手機底部與電腦頂部使用同一份五分頁設定；`/model` 不再被歸入隱藏底部導覽的初次設定流程。四個功能連結統一放在左上收合選單，導頁、關閉按鈕及 Escape 均會收合；頁尾移除重複連結。初次照片設定保留原有獨立操作列，避免被底部導覽遮住。

試穿間免照片即可換整套搭配；建立分身為選用入口。已有分身使用「用我的分身試穿」，保留逐次確認與 AI 使用同意。後端改以既有 `avatar.front_path` 為人物參考，以目前選取的上衣、裙子、包包組合圖為服裝參考，保留分身本人的身形與樣貌。快取指紋升為版本 2，避免讀回舊版臉孔替換結果；查詢或重新整理不會自動送出生成。

穿著偏好依序為「緊身、合身、微寬鬆、Oversized」，初次設定及編輯介面提供兩段指定說明。前後端統一正規化舊「貼身」偏好；尺寸分析保持原有緊身鬆量 4 cm，推薦比對時將商品的「貼身」版型視為相同偏好，商品文案不更名。正式資料庫已套用 `202611300002_fit_preference.sql`，確認舊值剩餘筆數為 0；觸發器同時相容舊版程式的寫入。

驗證包括 28 項單元／API／PostgreSQL 遷移測試、正式建置與建置產物瀏覽器檢查。Playwright 以桌機與 iPhone 尺寸操作分頁、四個選單連結、無照片帳號換裝、已有分身的整套試穿、同意流程、重整與切換搭配、舊偏好重新登入、偏好編輯、版型分析與推薦理由；初次設定也實際切換緊身與合身。測試替身只供本機契約測試，正式站另以臨時帳號及專案既有的合成成年模特操作真實 Supabase 與 AI 試穿，未使用真人私人照片；臨時帳號與其圖片在驗收後清除。相關截圖與報告在 `artifacts/interface-*`、`artifacts/live-*`。

## 2026-11-30：尺碼重估與寫實商品圖

補齊八款示範商品的 24 組尺碼肩寬、袖長及版型規格，保留原有胸圍、衣長、價格與庫存。五項版型分析以目前偏好為基準，使用同頁所選尺碼；肩寬使用窄／寬、袖長與衣長使用短／長描述。實填量測優先，缺項以 ANSUR II 的 6,068 筆匿名量測中相近身高、體重族群加權估算，所有來源與規則在查看說明中顯示。圓點連續反映差值、分數限制為五段，避免極端尺碼差被同分完全隱藏。缺貨尺碼可比較，仍阻擋無庫存的付費試穿。

八張正面平拍 WebP 為內建 imagegen 建立的寫實商品示意，已檢視同一張聯絡表確認顏色、剪裁、紋理與一致背景。模特建立提示改為自然站姿，試穿仍保留人物特徵。來源、提示、匿名統計與新資料庫遷移均保留在工作區。依先前要求只進行編譯與靜態檢視，未執行付費模特／試穿生成，也未跑人員驗收流程；網站 OpenAI API 額度未用於這次素材製作。

正式部署 `dpl_3C6Zy7QqkbCXRro3x2cXuJ1fWycC` 已為 READY，網址仍為 https://ai-sale-alpha.vercel.app 。同步後以唯讀商品 API 確認八件商品共 24 組尺碼均有肩寬、袖長，並確認八個 WebP 皆回傳 HTTP 200。同步期間的合併別名錯誤曾造成尺碼重複列，已以明確欄位別名修正並去除重複，保留原胸圍、衣長、價格與庫存；遷移可重複執行。

## 2026-11-29：Vercel 正式部署與 OpenAI 設定

已將本機連結至 `lineismylife-5341s-projects/ai-sale`，並部署本次程式至 https://ai-sale-alpha.vercel.app 。部署 ID：`dpl_Gi1kprNPmQ27aFRvhYLcfZuUsF1R`，狀態 READY。

Production 與 Preview 均已設定 Supabase URL、publishable key、後端 secret key、OpenAI key、模特及試穿 AI 模式。兩個後端秘密使用 Vercel Secret 儲存，沒有寫入程式碼或部署檔案。圖片模型設定為 `gpt-image-2.6-sunburst`、品質 `high`，推薦仍採規則配對以避免額外語言模型費用。正式 `APP_ORIGIN` 為 https://ai-sale-alpha.vercel.app ，Vercel 提供的本次部署及分支網址可作為該部署的來源。

Vercel 完成型別檢查及正式建置；僅讀取正式首頁、商品深連結、`/api/health` 與 `/api/config`，皆回傳 HTTP 200，公開設定顯示 Supabase 已連接、模特與試穿為 AI 模式。依使用者要求未執行登入／出圖流程測試，付費圖片 API 呼叫次數為零；實際生成效果留待人員驗收。

## 2026-11-15：Supabase 接線與簡化註冊

已在使用者指定的 Supabase 專案建立六張網站資料表、owner RLS、註冊 profile trigger、私人 `kiki-private` bucket 與八件示範商品。資料庫連線使用 Supabase Root 2021 CA 驗證 TLS；公開憑證位於 `supabase/prod-supabase.cer`，SHA-256 指紋為 `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`。

註冊改為 Email 與至少六字元密碼，暱稱選填、不重複輸入密碼。後端專用管理金鑰只用於建立已確認的新帳號；前端用使用者密碼登入，會員資料仍使用 JWT 與 RLS。這沒有修改專案全域的 Confirm Email 設定；免驗證信由網站的快速註冊 API 完成。

本次驗證：

- TypeScript（含 Node ESM 路徑）、Lint、正式建置與建置產物瀏覽器檢查通過。
- `npm test`：18 項通過，包含註冊、重複帳號不覆寫、錯誤密碼與管理金鑰不公開。
- 桌機、平板、手機各驗證簡化註冊與完整分身／推薦／試穿／保存旅程，共 6 項通過。此組使用 Supabase HTTP contract 替身。
- `npm run test:live:signup`：真實 Supabase 與 Chrome 實測通過。涵蓋六碼密碼、註冊後直接登入、重新整理保持登入、登出再登入、收藏保存、跨帳號讀寫隔離、私人照片只有 owner 可存取與公開網址不能下載。
- 真實驗收只建立隨機命名的測試帳號與圖片，結束後已清除；不保留測試密碼或 session。
- 掃描 27 個前端建置檔，未發現管理金鑰或資料庫密碼。`.env` 與 `.env.supabase-admin` 由 Git 忽略。

未更新 `ai-sale-alpha.vercel.app`：目前 CLI 登入的 Vercel 帳號無法存取此專案。需在該網站所屬專案設定 `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、後端 `SUPABASE_SECRET_KEY` 與正確 `APP_ORIGIN`，再部署包含本次變更的版本。真實驗收使用本機 Node 提供網站與 API、連接遠端 Supabase，不能視為該 Vercel 網址已部署驗收。

## 初版驗證紀錄

以下保留初版未連線時的歷史驗證結果；目前 Supabase 狀態與最新驗收以上節為準。

本次環境：Windows PowerShell、Node 24.22.1、系統 Google Chrome。沒有提供 Supabase URL / publishable key，Docker daemon 未啟動。沒有使用遠端資料庫、套用正式 Migration、建立真實帳號或部署。

最終檢查：TypeScript、Lint 與建置通過；核心／API／PostgreSQL 測試 **10 / 10** 通過；桌機、平板與手機瀏覽器適用案例 **10 / 10** 通過。手機專用案例不在桌機／平板重複執行，因此完整矩陣另有 2 項不適用而跳過。`npm audit` 全部相依套件為 **0 vulnerabilities**。真實 Supabase 測試 **1 項跳過**，原因是缺少連線資訊與測試帳號，不能視為已完成正式資料庫驗收。

手機優先更新另驗證 320×568、360×740、390×844、430×932 的首屏主操作、底部五入口、觸控尺寸、輸入字體、鍵盤避讓、商品固定試穿入口與試穿底部收藏按鈕；手機完整路徑共 4 項瀏覽器測試。建置產物也以 Chrome 驗證手機導覽與 AI 入口。詳見 [手機 UI / UX 說明](MOBILE-UX.md)。

瀏覽器涵蓋註冊、雙角度上傳與確認、身形與胸圍、偏好與授權、自然語言推薦、直接沿用分身、真實 Sharp Demo 合成、保存、重整、登出登入、收藏保留與私人資料刪除。相機測試使用 Canvas 測試串流，不是實體鏡頭。三種尺寸皆檢查無水平溢出。測試圖片是合成測試人物，截圖位於 `artifacts/`，包含首頁、試穿室與衣櫃的三種尺寸，不含真實私人照片。

## 自動化驗證種類

- `npm run typecheck`：前後端、共用型別與測試 TypeScript。
- `npm run lint`：ESLint、TypeScript、React Hooks。
- `npm run build`：TypeScript + Vite 本機產物。
- `npm run test:build`：實際啟動建置產物與 Node 服務，以 Chrome 驗證首頁、動態載入的商品頁、私人頁面登入保護、未設定 Supabase 時阻擋假註冊，以及拒絕讀取 `.env`／原始伺服器程式。此測試刻意不連接遠端資料庫。
- `npm test`：推薦預算／庫存／商品來源、身形表單邊界、真實 Sharp WebP 合成、未授權外傳阻擋、實際 Node HTTP API 成功／失敗／冪等／Origin、PostgreSQL Migration 與 RLS。
- `npm run test:e2e`：系統 Chrome 桌機與手機尺寸。使用**實際 React、Node API、Sharp**，但 Supabase Auth / REST / Storage 是 `tests/fixtures/supabase.ts` 的 HTTP contract 替身，只供測試，不會在一般啟動時啟用。
- `npm run test:live`：真實 Supabase 唯讀雙帳號驗收入口；沒有測試帳密時跳過，不能列為驗證成功。

PGlite 測試會執行原始 Migration 與商品 seed，補上最小 auth/storage 平台 schema，再實際執行 PostgreSQL RLS。涵蓋匿名公開商品、匿名不可讀私有資料、他人不可讀寫 profile/avatar/tryon/outfit、不可上傳到他人資料夾、不可引用他人分身、刪除分身 cascade。這能檢查 SQL 與 policy 邏輯，**不等於 Supabase 託管 Auth / Storage API 的實際部署測試**。

## 真實 Supabase 驗收

先依 README 在獨立測試專案套用 Migration。準備 A、B 兩個可登入測試帳號，最好讓 A 完成分身建立；測試腳本只讀取與驗證，不新增或刪除資料。設定以下環境變數後執行 `npm run test:live`：

```text
TEST_SUPABASE_URL
TEST_SUPABASE_PUBLISHABLE_KEY
TEST_USER_A_EMAIL
TEST_USER_A_PASSWORD
TEST_USER_B_EMAIL
TEST_USER_B_PASSWORD
```

不要將測試密碼寫入 Git。若要使用 `.env.test`，可執行：

```powershell
node --env-file=.env.test --import tsx --test tests/live/*.test.ts
```

## 需人工或外部環境驗收

- 實體相機硬體、手機 Safari 權限、真實不同拍攝光線。拍照需要 HTTPS 或 localhost；不支援時可上傳。
- 真實 Email 驗證、重設密碼收信與 callback。
- 真實 Supabase persistent storage、跨裝置登入、網路中斷與大型檔案情境。
- 正式 LLM / 試穿供應商、影像品質與授權資料傳送；目前完全為可替換介面。

## 可見限制

- 首頁使用本機下載照片，商品是八件自建展示 SKU／SVG，沒有既有商店可串接。
- 基本照片品質檢查不包含人物偵測、模糊辨識或人體測量。
- Demo 試穿僅固定位置、主色、固定比例疊合，畫面和圖片內皆標明 Demo。
- 前端刷新可重讀已完成的試穿；同步圖片任務在程序中止時可能留下 processing 狀態，需要重新生成或清理。
- Storage / DB 無跨服務交易；刪除或換照失敗可再次操作，正式上線需要補償任務。
