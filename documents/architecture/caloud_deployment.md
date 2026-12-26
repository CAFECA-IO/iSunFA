# Caloud 部署（託管模式）

> 最後更新：2026-12-17（Luphia）。對象：要把 iSunFA 部署到 [Caloud](https://github.com/CAFECA-IO/Caloud) 的人。
> 自架流程（`/admin/setup` 部署精靈）見[系統部署與維運白皮書](admin_setup_whitepaper.md)，兩者互不影響。

## 1. 與自架版的差別

| 項目 | 自架（SELF_HOSTED，預設） | Caloud（`ISUNFA_DEPLOY_MODE=caloud`） |
| --- | --- | --- |
| 設定來源 | `.env`，由精靈產生、SUPER_ADMIN passkey 簽章 | 環境變數，由 Caloud 的秘密變數注入；容器內沒有 `.env` |
| 首次啟動 | 強制進 `/admin/setup` | 不開精靈；`/admin/setup`、`/admin/reboot` 直接回首頁，精靈 API 回「已初始化」 |
| SUPER_ADMIN | 精靈第 4 步以 passkey 建立 | **第一位以 passkey 註冊的人**（與 Caloud 本身相同的規則，交易內以 advisory lock 序列化，不會出現兩位） |
| 資料庫 schema | 精靈執行 `prisma db push --accept-data-loss` | 由發布前任務執行 `prisma db push`（**不**接受資料遺失；會丟資料的變更讓部署失敗、舊版繼續服務） |
| 模型 | Google Gemini 直連（`GEMINI_API_KEY`） | [AIHub](https://aihub.caloud.tw)（`AIHUB_API_KEY`），OpenAI 相容介面 |
| DeWT 私鑰 | 精靈產生 PEM 寫入 `.env` | 由 `CALOUD_GEN_DEWT_KEY_SEED` 決定性導出（`scripts/caloud/derive_dewt_key.mjs`） |

判斷只看 `ISUNFA_DEPLOY_MODE` 一個變數（`src/constants/deploy_mode.ts`）。值不認得時直接拋錯，不會默默退回自架而把每個請求導去精靈。

## 2. 服務組成（`.caloud/compose.yml`）

| 服務 | 內容 | 對外 |
| --- | --- | --- |
| `web` | nginx（`.caloud/edge/`）：`/` → `app:3000`，`/connection/websocket` → `chatroom:8000` | ✅ Caloud 依名稱自動選為對外服務 |
| `app` | 本 repo 的 `Dockerfile`：Next.js + 背景 worker（`scripts/run_server_with_worker.ts`） | |
| `postgres` | postgres:16，密碼為 `${CALOUD_DB_PASSWORD}` | |
| `storage` | `dockerfiles/storage`（IPFS + SwarmStorage），檔案上傳 | |
| `chatroom` | Centrifugo v5（聊天室推播） | 經 `web` |

`app` 的持久化 volume：`missions/`、`issues/`、`reports/`、`data/`、`.lancedb_data/`。

**沒有包含的自架元件**：`osrm`（路線距離；設 `OSRM_ROUTER_URL` 指向外部服務才可用）、`faith`（本機 Ollama：企業觀測站的嵌入與生成，該功能預設隱藏）、`gateway`（由 `web` 取代）。

## 3. 部署步驟

1. Caloud「專案」→「匯入專案」→ 選 `CAFECA-IO/iSunFA`，分支選這個部署分支。Caloud 會直接採用 `.caloud/compose.yml`。
2. 確認頁：對外服務應為 `web`（port 80）。
3. 「環境變數」分頁（production）填入：

   | 變數 | 必填 | 說明 |
   | --- | --- | --- |
   | `AIHUB_API_KEY` | ✅ | `sk-aihub-…`，在 AIHub 主控台「API 金鑰」頁建立。沒設時網站照常運作，AI 功能在呼叫時回明確錯誤 |
   | `AIHUB_MODEL` | | 預設 `google/gemini-3.8-flash`。可用的名稱以 `GET https://aihub.caloud.tw/v1/models` 為準 |
   | `NEXT_PUBLIC_APP_URL` | | 建置時寫進前端。不填時用 Caloud 的 `CALOUD_ORIGIN`（主要網址）；改成自訂網域後依提示重新部署即可 |
   | `NEXT_PUBLIC_GA_MEASUREMENT_ID`、`NEXT_PUBLIC_MAPTILER_KEY` | | 建置時變數 |
   | `GOOGLE_OAUTH_CLIENT_ID`／`_SECRET`、`SMTP_*`、`OEN_*`、`HR_PII_KEY_V1`、`HR_PII_BLIND_INDEX_PEPPER` | | 對應功能的設定，說明見 `.env.example` 的 PART 7 |

   以下由 Caloud 自動產生，**不要按「重新產生」**：
   - `CALOUD_GEN_SECRET_VAULT_MASTER_KEY`：DB 內秘密與託管錢包的主密鑰，換掉 = 那些資料永久解不開。
   - `CALOUD_GEN_DEWT_KEY_SEED`：登入憑證簽章金鑰的種子，換掉 = 所有人重新登入。
   - `CALOUD_GEN_CENTRIFUGO_API_KEY`、`CALOUD_GEN_CENTRIFUGO_HMAC_SECRET`、`CALOUD_DB_PASSWORD`。
4. 按「部署」。完成後**立即**開啟網址並以 passkey 註冊：第一位註冊者成為 SUPER_ADMIN。

### 更換主要網域後移交最高管理權

舊網域的 Passkey 可能無法在新網域使用。保留原資料庫與部署金鑰，切勿清空帳號或重置首位管理者。以下操作適用於已有一位最高管理者的 Caloud 專案。

1. 在 Caloud 切換主要網址。若設過 `NEXT_PUBLIC_APP_URL`，請同步修改或清除舊值，然後重新部署。使用完整 HTTPS 來源，不帶路徑或結尾斜線。
2. 接任者在新網址以 Passkey 註冊新帳號，登入後從個人選單的地址 QR Code 取得完整的 `0x` 帳號地址。此時仍為一般使用者。
3. Caloud 專案管理者向接任者核對完整地址，在專案環境變數設定 `CALOUD_ADMIN_TRANSFER`，值為 `https://新網域|完整帳號地址`。例如 `https://books.example.org|0x0123456789abcdef0123456789abcdef01234567`。請用實際網址及地址取代範例，大小寫須完全一致。重新部署讓設定生效。
4. 接任者在指定網址登出，再用剛註冊的 Passkey 登入並完成裝置驗證。確認能進入管理後台後，專案管理者移除該變數並重新部署。未移交前可移除變數並重新部署以取消。

移交會在同一筆交易中將舊管理者降為一般使用者，並授予新帳號 `SUPER_ADMIN`。團隊、帳本、餘額與資料所有權仍屬原帳號。每個接任地址只能使用一次，完成後移除設定不會撤銷移交。若未生效，請核對新網址、帳號地址、是否使用 Passkey 及資料庫中是否恰有一位最高管理者。

## 4. 模型：AIHub

所有 LLM 呼叫原本就統一經過 `ChatService`（`src/services/chat.service.ts`），呼叫端以 Gemini 的形狀描述請求。
設定 `AIHUB_API_KEY` 後，`ChatService` 改由 `src/lib/llm/aihub_client.ts` 把請求轉成 OpenAI Chat Completions 送到 AIHub；呼叫端一行都不用改。

| Gemini 請求 | 送到 AIHub |
| --- | --- |
| `systemInstruction` | `system` 訊息 |
| `role: "model"` | `assistant`（只保留文字） |
| 圖片 `inlineData` | `image_url`（base64 data URL） |
| 非圖片 `inlineData`（PDF 等） | `file`（OpenAI 格式）——是否接受由上游模型決定，Anthropic 模型會回 400 |
| `responseSchema` | `response_format: json_schema`（`strict: false`；`format: "enum"` 拿掉、`nullable` 轉成 `[type, "null"]`） |
| `responseMimeType: application/json` | `response_format: json_object` |
| `googleSearch` 工具 | **拿掉並告警**（AIHub 不開放上游代為搜尋）；`functionDeclarations` 直接拋錯 |
| 沒有供應商前綴的模型名（如 `gemini-2.5-pro`） | 改用 `AIHUB_MODEL` |

回應的 `finish_reason: length` 換算成 Gemini 的 `MAX_TOKENS`，既有的截斷偵測與重試規則照常運作；`usage` 照常回報給計費（`recordLlmUsage`）。
AIHub 的 402（額度不足）訊息含 `insufficient_quota`，會被 `isLlmQuotaError` 認成額度問題。

優先序（`ChatService.resolveAihub`）：建構子明確給的 AIHub 設定 > 建構子明確給的 Gemini 金鑰 > 環境變數 `AIHUB_API_KEY` > 原本的 Gemini 解析。AIHub 設定只讀環境，不查資料庫，MissionExecutor 的隔離不變。

已知差異：
- `countTokens` 在 AIHub 下回 0（AIHub 沒有通用計數端點）。只影響 MissionExecutor 的執行紀錄，不影響計費。
- 市場事件蒐集（`market_event_collection`）原本靠 Gemini 的搜尋 grounding，改道後只能依模型自身知識作答。
- 掃描版 PDF 走視覺模型時，是否收得下 PDF 取決於 `AIHUB_MODEL`；有文字層的 PDF 先由 `pdf_text_layer` 抽字，不受影響。

## 5. 設定與簽章

託管模式下沒有 `SUPER_ADMIN_PUB_X/Y/CRED_ID` 這組信任根，系統設定（`system_setting`）停在 EMPTY 狀態，一律讀環境變數——也就是 Caloud 的秘密變數。
在 Caloud 管理容器、部署和環境變數。修改環境變數後需重新部署。託管版不提供本機 Docker 操作、設定簽章或補發主密鑰，舊的 `/admin/settings` 書籤會導向 `/admin/dashboard`。使用者、訂單、點數及帳務仍在 iSunFA 管理。

託管版以平台注入的 `CALOUD_ENV=production` 選擇正式環境及 OEN 正式端點。其他值或缺少此變數會使用測試環境。請勿為了移除測試提示而改動登入網址。

`/api/v1/admin/system_healthy` 在託管版檢查資料庫查詢及儲存服務 HTTP 回應，回傳 `payload.healthy`。Docker 顯示 `MANAGED`，不查詢宿主機。健康檢查不涵蓋實際檔案寫入或外部整合。

## 6. 驗證（`.caloud/verify.yml`）

- test：`npm run typecheck && npx jest`（node:24.22.1-bookworm-slim，安裝 Chromium 與中文字型，不需要資料庫）
- lint：`npm run lint`
- smoke：`/`、`/api/v1/admin/system_healthy`
- release：`npx prisma db push`（在 `app` 服務執行）

## 7. 資源

Caloud 預設每個服務 1 GB 記憶體、1 核。`app` 同時跑 Next.js、worker 與 puppeteer，實際用量請以第一次部署後的監控為準；不夠時請 Admin 調高專案上限，再在 compose 為 `app` 宣告 `mem_limit`。

## 8. Caloud 首次發布驗收

發布前任務執行一次 Prisma schema 同步，常駐 app 跳過重複同步。健康檢查要求 system_healthy 的 payload.healthy 為 true。測試使用與 GitHub CI 一致的 Debian Chromium 與中文字型，lint 省略瀏覽器下載。套件下載優先取用專案快取。映像由 postinstall 依 schema 產生 Prisma Client，排除本機 src/generated，避免覆蓋容器內的型別。
