import type { GenerationConfig, Part, Tool } from "@google/generative-ai";

/**
 * Info: (20261217 - Luphia) ChatService 內部的「模型後端」介面。
 *
 * 呼叫端（skills、services）一律以 Gemini 形狀描述請求（Part、Schema、GenerationConfig），
 * 這是既有的共同語言，二十幾個呼叫點都不必改。後端有兩個：Google SDK 直連與 AIHub；
 * 兩者都把回應收斂成 `ILlmRawResult`，ChatService 的截斷偵測、用量記錄與逾時防護只對這個形狀寫一次。
 */

// Info: (20261217 - Luphia) 一輪對話；角色沿用 Gemini 的 user / model
export interface ILlmContent {
  role: "user" | "model";
  parts: Part[];
}

export interface ILlmGenerateRequest {
  model: string;
  systemInstruction?: string;
  contents: ILlmContent[];
  generationConfig?: GenerationConfig;
  tools?: Tool[];
  signal?: AbortSignal;
}

// Info: (20261217 - Luphia) 欄位名稱刻意與 Gemini 的 usageMetadata 相同，toLlmUsage 等既有轉換可直接沿用
export interface ILlmUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

/**
 * Info: (20261217 - Luphia) 收斂後的回應。
 * `text` 是函式而不是字串：Google SDK 的 `response.text()` 在內容被安全機制擋下時會拋錯，
 * 保持延遲求值，錯誤才會在原本的位置（截斷檢查之後）出現。
 * `finishReason` 用 Gemini 的值（MAX_TOKENS、STOP…），AIHub 後端會換算過來。
 */
export interface ILlmRawResult {
  text: () => string;
  finishReason?: string;
  usageMetadata?: ILlmUsageMetadata;
}
