/**
 * Info: (20261217 - Luphia) AIHub（CAFECA 的多供應商模型閘道）串接常數。
 *
 * AIHub 提供 OpenAI 相容的 `/v1/chat/completions`，以一把 `sk-aihub-…` 金鑰呼叫各家模型，
 * 模型名稱格式為 `供應商/模型`（例如 `google/gemini-3.8-flash`）。開放哪些模型由 AIHub
 * 管理者決定，目前清單以 `GET {AIHUB_BASE_URL}/models` 為準。
 *
 * 金鑰、base URL 與模型名稱都是部署參數，只從環境變數讀（不進 system_setting）：
 * 新增 SystemSettingKey 會改變已簽章設定的全集，既有自架部署的簽章會因此驗不過。
 */

// Info: (20261217 - Luphia) 環境變數名稱（單一來源）
export const AIHUB_ENV_KEY = {
  API_KEY: "AIHUB_API_KEY",
  BASE_URL: "AIHUB_BASE_URL",
  MODEL: "AIHUB_MODEL",
} as const;

// Info: (20261217 - Luphia) OpenAI 相容介面的 base URL（AIHub 文件 docs/API.md）
export const AIHUB_DEFAULT_BASE_URL = "https://aihub.caloud.tw/v1";

/**
 * Info: (20261217 - Luphia) 預設模型。
 * 選 Gemini 是因為既有的 prompt、responseSchema 與輸出額度都是對著 Gemini 調的；
 * 3.8 Flash 是 20261217 時 AIHub 開放的 Gemini 中最新的一支。換模型請設 AIHUB_MODEL。
 */
export const AIHUB_DEFAULT_MODEL = "google/gemini-3.8-flash";

// Info: (20261217 - Luphia) AIHub 的模型名稱一律帶供應商前綴；沒有前綴的是舊的 Gemini 直連名稱
export const AIHUB_MODEL_PROVIDER_SEPARATOR = "/";

// Info: (20261217 - Luphia) 結構化輸出（json_schema）的 schema 名稱；OpenAI 格式要求必填
export const AIHUB_RESPONSE_SCHEMA_NAME = "response";

/**
 * Info: (20261217 - Luphia) OpenAI 格式的 finish_reason → Gemini 的 FinishReason 值。
 * ChatService 的截斷偵測比對的是 Gemini 的 `MAX_TOKENS`，換算之後兩個後端共用同一段判斷。
 * 值與 `@google/generative-ai` 的 FinishReason 列舉字串相同（這裡不 import 它，避免執行期依賴 SDK）。
 */
export const AIHUB_FINISH_REASON_MAP: Readonly<Record<string, string>> = {
  length: "MAX_TOKENS",
  stop: "STOP",
  tool_calls: "STOP",
  content_filter: "SAFETY",
};
export const AIHUB_FINISH_REASON_FALLBACK = "OTHER";

// Info: (20261217 - Luphia) AIHub 調整過請求參數時（例如調降 max_tokens）會帶這個回應標頭
export const AIHUB_ADJUSTED_HEADER = "x-aihub-adjusted";
export const AIHUB_REQUEST_ID_HEADER = "x-request-id";

// Info: (20261217 - Luphia) Gemini 的搜尋工具鍵；AIHub 不開放上游代為執行的搜尋（會回 400）
export const GEMINI_SEARCH_TOOL_KEYS = [
  "googleSearch",
  "googleSearchRetrieval",
] as const;

// Info: (20261217 - Luphia) 圖片以 image_url 傳；其他二進位（PDF 等）以 file 傳
export const AIHUB_IMAGE_MIME_PREFIX = "image/";

// Info: (20261217 - Luphia) 以 file 傳 inline 資料時的預設檔名（OpenAI 格式要求 filename）
export const AIHUB_INLINE_FILE_BASENAME = "attachment";
