# API 與正式 AI 串接

支援 OpenAI 與 Gemini 圖片服務，使用 `.env` 選擇。外部服務失敗會顯示錯誤，不會降為示範圖或自動重試付費請求。開發與建置不呼叫圖片服務。

## 網站 API

| API | 登入 | 請求／回應 |
| --- | --- | --- |
| `GET /api/health` | 否 | `{ok,database:"supabase",configured}`，僅代表程序可回應，不是資料庫健康保證 |
| `GET /api/config` | 否 | 前端所需公開 Supabase URL / publishable key、模式與設定狀態；不回傳秘密 key |
| `GET /api/products` | 否 | `{products,source}`；有設定時只讀 Supabase，不會在 DB 出錯時悄悄換假資料 |
| `POST /api/models` | 是 | `{body:{height,weight,shoulder?,chest?,waist?,hip?},source_path?,consent?}` → `{avatar,mode}`；照片路徑須屬於本人私人空間 |
| `GET /api/generations` | 是 | 依 `id` 或 `kind`＋`request_id` 讀取本人生成進度；沒有圖片生成呼叫 |
| `POST /api/recommend` | 是 | `{prompt}` → `{mode,message,recommendations:[{product_id,reason}]}` |
| `POST /api/tryons` | 是 | `{request_id,product_id,size,color}` → 已儲存的 tryon row；重複 request_id 回傳同筆紀錄 |

POST 必須使用 `Content-Type: application/json`、Supabase 使用者 Bearer JWT，且通過 Origin 檢查。後端以 `auth.getUser(token)` 驗證，使用相同 JWT 建立受 RLS 保護的 client。登入者每分鐘最多 20 次 AI 請求，資料庫唯一索引限制一人同時只處理一張付費圖片。商品、尺寸、庫存與顏色由後端重新查資料庫驗證，不信任前端傳入名稱／價格。

生成紀錄使用 `processing → completed / failed / uncertain`，完成後圖片存入 Private Storage，試穿 row 包含模式、商品、尺寸、顏色、avatar_id。前端有處理中、完成、錯誤、人工確認、重開結果與保存穿搭。載入條為不定進度，不假裝回報供應商完成百分比。同步 API 若服務或程序中斷，紀錄可能停留 processing，十分鐘後讀取時改為 uncertain，阻止相同設定再次付費；管理員先查圖片與供應商紀錄後再處理。

其他個人資料 API 透過 Supabase SDK 的受 RLS 保護 PostgREST / Storage API；沒有自行建立可公開讀取照片的路由。

## 模特建立

登入後預設開啟 `/model`，可拍照／上傳一張正面全身照，或只輸入身形。`MODEL_MODE=demo` 會整理照片為直式預覽，沒有照片時以 Sharp 繪製身形示意圖，介面明確標示非 AI 生成。`MODEL_MODE=ai` 使用現有 Gemini 圖片生成契約與後端 `GEMINI_API_KEY`、`GEMINI_IMAGE_MODEL`；每次提交須明確同意將本次照片或數據送往供應商。沒有照片時只生成匿名成年模特，不宣稱重建使用者長相。

OpenAI 設定：`MODEL_PROVIDER=openai`、`AI_TRYON_PROVIDER=openai`、`OPENAI_API_KEY`、`OPENAI_IMAGE_MODEL=gpt-image-2.6-sunburst`、`OPENAI_IMAGE_QUALITY=high`。文字生成用 `/v1/images/generations`；人物參照與服裝試穿用 `/v1/images/edits`，人物在第一張、服裝在第二張，`n=1`。所有來源參照限制為受控本機商品圖片或本人私人上傳，結果只接受受限大小的 base64 圖片，不讀取供應商回傳的任意網址。1024×1536 完整置入 9:16 畫框，不裁掉頭腳。

AI 請求還須包含 `request_id`、`confirmed:true`，模特可另傳 `description`。`kiki_generation_jobs` 先以唯一索引取得本人的生成名額，再呼叫供應商；相同原圖內容、設定、模型與品質共用結果，不受檔名、重傳 UUID 或伺服器重啟影響。已完成回傳原結果，處理中回傳 HTTP 202 與 `generation_id`；前端只讀取狀態，不自動重送。暫時斷線、回應遺失或保存狀態不明會標成 `uncertain` 並停止同一組設定的新付費請求；明確的額度或授權拒絕才允許下一次人工確認重試。這個保護不代表供應商在網路中斷時一定未計費，因此不自動重試。

結果保存於 `<user-id>/results/<uuid>-model-<mode>.webp`，成功後才更新 `kiki_avatars`；單張模特使用同一張圖片作為 `front_path`、`side_path`，不宣稱提供另一個拍攝角度。重新登入會讀取已保存結果，原有試穿、衣櫃與私人資料刪除沿用現有流程。供應商失敗或缺少金鑰不會回傳成功或降級為示範圖；先前的模特仍然保留。

## 推薦 HTTP Adapter

1. 在你自己的後端整合選定 LLM，將其包裝成以下契約。網址和秘密放入 `AI_RECOMMENDATION_URL`、`AI_RECOMMENDATION_KEY`。
2. 將 `RECOMMENDATION_MODE=ai`；在個人衣櫃明確開啟外部 AI 授權。
3. KIKI POST JSON，Authorization 使用後端秘密：

```json
{
  "instruction": "只從提供的商品選擇，不捏造資料…",
  "prompt": "上台報告適合的外套",
  "products": [{ "id": "cloud-blazer", "name": "雲感落肩西裝外套", "price": 2480, "sizes": [] }],
  "profile": { "fit_preference": "微寬鬆" },
  "body": { "height": 168, "weight": 60, "chest": 92 }
}
```

上例 products 為省略示意；實際送出完整資料庫商品與尺寸。有關閉個人化授權時，`profile`、`body` 都是 null。**不送照片、暱稱、email、user_id**。25 秒逾時、回應上限 100 KB。

服務回傳：

```json
{
  "message": "已挑選適合提案場合的單品",
  "recommendations": [
    { "product_id": "cloud-blazer", "reason": "俐落外套可作為正式場合的選擇" }
  ]
}
```

KIKI 會驗證格式、商品 ID、重複項與現有庫存。為避免模型自由文字捏造價格、尺寸或合身保證，**只採用模型的選品 ID**，畫面理由與商品卡片重新從商品庫、使用者需求和已授權身形組合。模型的 message / reason 目前不直接展示。

## 試穿 HTTP Adapter

### Gemini / Nano Banana 多圖改圖（2026-11-23）

已新增 `GeminiTryonAdapter`，可直接呼叫 Google Gemini Interactions API，以人物照與服裝參考圖進行身份保留改圖。啟用方式：

```dotenv
TRYON_MODE=ai
AI_TRYON_PROVIDER=gemini
GEMINI_API_KEY=你的後端金鑰
GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1
```

金鑰只放後端 `.env`／部署平台環境變數；仍需使用者明確授權照片傳送至外部服務。SDK 以外的原始 REST 回應由 `steps[].content[]` 解析，不能把 SDK 的 `output_image` 輔助屬性當成 REST 欄位。請求使用 `store:false`、人物 JPEG＋服裝 PNG、9:16／1K，並驗證回傳圖片格式、像素、大小與比例。SVG 商品素材先轉 PNG；沒有對應圖片的其他顏色會拒絕生成，不宣稱色票已套用。供應商錯誤不會改用 Demo。

這是現成模型的推論串接，不是自有模型訓練。已完成模擬 HTTP 契約測試，尚無實際 API 金鑰，因此未發送真實使用者照片、未驗收真人身份與服裝還原品質，也未產生任何訓練權重。現有本機為 Intel Iris Xe；沒有配對訓練資料或可用訓練 GPU。自有模型訓練仍需要經授權的人物／服裝／實際穿搭配對資料、選定基礎模型、GPU 執行資源，以及保留人物、商品細節和跨人泛化的驗證集。

來源：[Google 圖片生成與多圖編輯](https://aistudio.google.com/docs/image-generation)、[Interactions REST API](https://aistudio.google.com/api-reference/interactions-api/create-interaction)。

### VESTIA 固定圖庫展示

`vestia/index.html` 是獨立單一 HTML，搭配 `vestia/img` 的 28 張 JPEG（1 張模特、9 件單品、18 張穿搭）。由內建 image_gen 生成，不是 Gemini API 的即時推論，也不是新訓練的模型。九套上衣×裙子皆可切換；只有 T01/S01、T02/S02、T03/S03 三套各有三張包包圖，其他搭配點包包時提示使用 Complete looks。換上衣／裙子會移除包包。價格、品牌與款式均為虛構。

第一張 `T01_S02_00.jpg` 先做疊圖驗證後才批次生成；18 張的頭部與鞋子定位檢查都通過，中心最大位移 1.5 px（576×1024 圖片），設定容差 3 px。這是構圖定位與目視檢查，不是生物身份或精準服裝尺寸驗證。提示詞與報告存於 `vestia/qa/prompts.json`、`vestia/qa/alignment-report.json`。

```powershell
npm.cmd run vestia:check
npm.cmd run vestia:alignment
npm.cmd run vestia:video
```

影片透過 `window.VESTIA.renderAt(ms)` 純時間函式逐格截取 480 張畫面，30fps／16 秒，搭配以程式合成的原創配樂，輸出 `exports/vestia-demo.mp4`。全程不是螢幕錄影，沒有手動操作或 CSS transition 計時。

### 自訂 HTTP 轉接服務

1. 選定真實 virtual try-on 供應商，於自有後端轉接它的圖片格式、非同步工作 API 或 webhook。把轉接服務包裝為以下同步契約，或新增 `TryonAdapter`。
2. `.env` 設定 `AI_TRYON_URL`、`AI_TRYON_KEY`、`TRYON_MODE=ai`，並在衣櫃授權外部 AI 傳送照片。
3. KIKI POST：

```json
{
  "person_image_base64": "…使用者私人正面照…",
  "garment_image_base64": "…商品素材…",
  "garment_mime": "image/svg+xml",
  "product_id": "cloud-blazer",
  "size": "M",
  "color": "燕麥灰"
}
```

4. 服務回傳：

```json
{ "image_base64": "…", "mime_type": "image/png" }
```

KIKI 不接受任意遠端圖片 URL，以免引入 SSRF／公開私人照片。請求 60 秒逾時、回應最多 20 MB，圖片解碼限制 40 MP，再轉為 WebP 存入私人 bucket。

**目前素材為 SVG 示意服裝，不是適用所有試穿模型的商品攝影**。正式接入需補齊有使用權、去背或符合供應商規格的實拍圖；可以在 Adapter 中轉格式，但不能因此宣稱已具備真實材質、布料或合身模擬。其他顏色需有對應素材或正式服務能處理顏色的證據。模型不支援尺寸控制時，不得將 size 參數描述成實際影像的尺寸控制。

身形值**沒有傳到試穿 API**。如需以量測資料驅動姿態、3D avatar 或影像，需另建供應商支援的資料契約、校準、驗證與使用者說明，完成後才能宣稱支援。個人化推薦與外部服務授權彼此獨立。

## 上線前仍需完成的整合

- 真實供應商契約、測試、錯誤碼、圖片品質、隱私／保留期限與刪除機制。
- 在獨立 Supabase 測試專案驗證註冊、驗證郵件、RLS、私人檔案及兩帳號隔離。
- 正式背景工作佇列、分散式限制頻率、重啟恢復與跨 Storage / DB 失敗清理。
- Session 風險、CSP／防 XSS、正式網域 HTTPS、監控、資料備份與還原。
- 本 Demo 未實作付款、訂單、真實商品後台、庫存扣除與結帳，不能當成正式交易系統。
