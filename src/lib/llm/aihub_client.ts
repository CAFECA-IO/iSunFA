import type { GenerationConfig, Part, Tool } from "@google/generative-ai";
import {
  AIHUB_ADJUSTED_HEADER,
  AIHUB_FINISH_REASON_FALLBACK,
  AIHUB_FINISH_REASON_MAP,
  AIHUB_IMAGE_MIME_PREFIX,
  AIHUB_INLINE_FILE_BASENAME,
  AIHUB_MODEL_PROVIDER_SEPARATOR,
  AIHUB_REQUEST_ID_HEADER,
  AIHUB_RESPONSE_SCHEMA_NAME,
  GEMINI_SEARCH_TOOL_KEYS,
} from "@/constants/aihub";
import type { IAihubConfig } from "@/lib/llm/aihub_config";
import type {
  ILlmContent,
  ILlmGenerateRequest,
  ILlmRawResult,
} from "@/interfaces/llm_backend";
import { logger } from "@/lib/utils/logger";

/**
 * Info: (20261217 - Luphia) AIHub 後端：把 Gemini 形狀的請求翻成 OpenAI Chat Completions，
 * 送到 AIHub，再把回應收斂成 `ILlmRawResult`。
 *
 * 只做格式轉換，不做任何判斷或補值——結構化輸出照樣交給 ChatService 之後的 Zod 護欄，
 * 數字照樣不採信（CLAUDE.md §8）。轉換規則都寫成純函式並單獨測試（aihub_client.test.ts）。
 */

// ───────────────────────── OpenAI 格式（只列用得到的欄位） ─────────────────────────

type OpenAiContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "file"; file: { filename: string; file_data: string } };

export interface IOpenAiMessage {
  role: "system" | "user" | "assistant";
  content: string | OpenAiContentPart[];
}

export interface IOpenAiChatRequest {
  model: string;
  messages: IOpenAiMessage[];
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  stop?: string[];
  response_format?:
    | { type: "json_object" }
    | {
        type: "json_schema";
        json_schema: {
          name: string;
          schema: Record<string, unknown>;
          strict: boolean;
        };
      };
}

// ───────────────────────── 純函式：請求轉換 ─────────────────────────

/**
 * Info: (20261217 - Luphia) 模型名稱。
 * AIHub 的名稱一律是 `供應商/模型`。沒有前綴的是舊程式寫死的 Gemini 直連名稱
 * （例如 `gemini-2.5-pro`），AIHub 不認得，改用設定的模型——同一個部署只用一種模型，
 * 成本與行為才可預期。
 */
export function resolveAihubModel(
  requested: string | undefined,
  configured: string,
): string {
  if (requested && requested.includes(AIHUB_MODEL_PROVIDER_SEPARATOR)) {
    return requested;
  }
  return configured;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Info: (20261217 - Luphia) Gemini 的 responseSchema → JSON Schema。
 *
 * 兩者幾乎相同（type 都是小寫字串），差異只有三處：
 * - `format: "enum"` 是 Gemini 專用的標記，JSON Schema 只看 `enum`，拿掉；
 * - `nullable: true` 改成 `type: [原型別, "null"]`；
 * - Gemini 的數值 format（int32、float…）不是 JSON Schema 的 format，拿掉，只留 date-time。
 * 其他鍵一律不帶：送不認得的鍵，Claude 那條路會回 400。
 */
const JSON_SCHEMA_FORMAT_ALLOWLIST = new Set(["date-time"]);
const GEMINI_ENUM_FORMAT = "enum";

export function geminiSchemaToJsonSchema(
  schema: unknown,
): Record<string, unknown> {
  if (!isRecord(schema)) return {};
  const out: Record<string, unknown> = {};

  if (typeof schema.type === "string") {
    out.type = schema.nullable === true ? [schema.type, "null"] : schema.type;
  }
  if (typeof schema.description === "string") {
    out.description = schema.description;
  }
  if (Array.isArray(schema.enum)) {
    out.enum = [...schema.enum];
  }
  if (
    typeof schema.format === "string" &&
    schema.format !== GEMINI_ENUM_FORMAT &&
    JSON_SCHEMA_FORMAT_ALLOWLIST.has(schema.format)
  ) {
    out.format = schema.format;
  }
  if (isRecord(schema.properties)) {
    const properties: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(schema.properties)) {
      properties[key] = geminiSchemaToJsonSchema(value);
    }
    out.properties = properties;
  }
  if (Array.isArray(schema.required)) {
    out.required = schema.required.filter(
      (key): key is string => typeof key === "string",
    );
  }
  if (schema.items !== undefined) {
    out.items = geminiSchemaToJsonSchema(schema.items);
  }
  if (typeof schema.minItems === "number") out.minItems = schema.minItems;
  if (typeof schema.maxItems === "number") out.maxItems = schema.maxItems;

  return out;
}

function inlineDataToPart(mimeType: string, data: string): OpenAiContentPart {
  const dataUrl = `data:${mimeType};base64,${data}`;
  if (mimeType.startsWith(AIHUB_IMAGE_MIME_PREFIX)) {
    return { type: "image_url", image_url: { url: dataUrl } };
  }
  /**
   * Info: (20261217 - Luphia) 非圖片（PDF 等）用 OpenAI 的 `file` 內容型別。
   * 是否接受由上游模型決定：Anthropic 的模型經 AIHub 只接受圖片，會回 400；
   * 這時錯誤會照實拋出，不默默丟掉附件（丟掉等於讓模型憑空作答）。
   */
  const subtype = mimeType.split("/")[1] || "bin";
  return {
    type: "file",
    file: {
      filename: `${AIHUB_INLINE_FILE_BASENAME}.${subtype}`,
      file_data: dataUrl,
    },
  };
}

function partToOpenAi(part: Part): OpenAiContentPart {
  if ("text" in part && typeof part.text === "string") {
    return { type: "text", text: part.text };
  }
  if ("inlineData" in part && part.inlineData) {
    return inlineDataToPart(part.inlineData.mimeType, part.inlineData.data);
  }
  if ("fileData" in part && part.fileData) {
    const { mimeType, fileUri } = part.fileData;
    if (
      mimeType.startsWith(AIHUB_IMAGE_MIME_PREFIX) &&
      /^https:\/\//i.test(fileUri)
    ) {
      return { type: "image_url", image_url: { url: fileUri } };
    }
    throw new Error(
      `AIHub backend cannot send fileData (${mimeType}); only https image URLs or inline data are supported`,
    );
  }
  throw new Error(
    `AIHub backend does not support this content part: ${Object.keys(part).join(",")}`,
  );
}

function contentToMessage(content: ILlmContent): IOpenAiMessage {
  if (content.role === "model") {
    // Info: (20261217 - Luphia) assistant 訊息只能是文字（AIHub 轉給 Anthropic 時的限制）
    const text = content.parts
      .map((part) =>
        "text" in part && typeof part.text === "string" ? part.text : "",
      )
      .join("");
    return { role: "assistant", content: text };
  }

  const parts = content.parts.map(partToOpenAi);
  const onlyText = parts.every((part) => part.type === "text");
  if (onlyText) {
    return {
      role: "user",
      content: parts
        .map((part) => (part.type === "text" ? part.text : ""))
        .join("\n"),
    };
  }
  return { role: "user", content: parts };
}

/**
 * Info: (20261217 - Luphia) 工具。
 * - Gemini 的搜尋（googleSearch）：AIHub 不開放上游代為執行的搜尋，帶上會回 400。
 *   拿掉並告警，模型改以自身知識作答——呼叫端（市場事件蒐集）的輸出本來就經過後續驗證。
 * - functionDeclarations：目前沒有任何呼叫端使用；真的出現時直接拋錯，不默默丟掉。
 */
export function stripUnsupportedTools(tools: Tool[] | undefined): void {
  if (!tools || tools.length === 0) return;
  for (const tool of tools) {
    const keys = Object.keys(tool);
    const isSearch = keys.some((key) =>
      (GEMINI_SEARCH_TOOL_KEYS as readonly string[]).includes(key),
    );
    if (isSearch) {
      logger.warn(
        "[AIHub] web search grounding is not available through AIHub; the request is sent without it",
      );
      continue;
    }
    throw new Error(
      `AIHub backend does not support tool type: ${keys.join(",")}`,
    );
  }
}

export function buildAihubRequest(
  request: ILlmGenerateRequest,
  configuredModel: string,
): IOpenAiChatRequest {
  stripUnsupportedTools(request.tools);

  const messages: IOpenAiMessage[] = [];
  if (request.systemInstruction) {
    messages.push({ role: "system", content: request.systemInstruction });
  }
  for (const content of request.contents) {
    messages.push(contentToMessage(content));
  }

  const body: IOpenAiChatRequest = {
    model: resolveAihubModel(request.model, configuredModel),
    messages,
  };

  const config: GenerationConfig = request.generationConfig ?? {};
  if (config.temperature !== undefined) body.temperature = config.temperature;
  if (config.topP !== undefined) body.top_p = config.topP;
  if (config.maxOutputTokens !== undefined) {
    body.max_tokens = config.maxOutputTokens;
  }
  if (config.stopSequences && config.stopSequences.length > 0) {
    body.stop = config.stopSequences;
  }

  if (config.responseSchema) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: AIHUB_RESPONSE_SCHEMA_NAME,
        schema: geminiSchemaToJsonSchema(config.responseSchema),
        // Info: (20261217 - Luphia) strict 會把所有欄位變成必填；Gemini 的 schema 有選填欄位
        strict: false,
      },
    };
  } else if (config.responseMimeType === "application/json") {
    body.response_format = { type: "json_object" };
  }

  return body;
}

// ───────────────────────── 純函式：回應轉換 ─────────────────────────

/**
 * Info: (20261217 - Luphia) 只支援 JSON 模式的模型偶爾會把 JSON 包在 ``` 裡。
 * Gemini 直連時 responseMimeType 保證純 JSON，呼叫端都是直接 JSON.parse，
 * 這裡把外層的 code fence 拿掉，讓兩個後端對呼叫端的承諾一致。只剝外殼，不改內容。
 */
export function stripJsonCodeFence(text: string): string {
  const match = /^\s*```(?:json)?\s*\n?([\s\S]*?)\n?\s*```\s*$/i.exec(text);
  return match ? match[1] : text;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function readMessageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        isRecord(part) && typeof part.text === "string" ? part.text : "",
      )
      .join("");
  }
  return "";
}

export function parseAihubResponse(
  payload: unknown,
  expectsJson: boolean,
): ILlmRawResult {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) {
    throw new Error("AIHub response is missing choices");
  }
  const choice: unknown = payload.choices[0];
  if (!isRecord(choice) || !isRecord(choice.message)) {
    throw new Error("AIHub response has no message");
  }

  const rawText = readMessageText(choice.message.content);
  const text = expectsJson ? stripJsonCodeFence(rawText) : rawText;
  const finishReason =
    typeof choice.finish_reason === "string"
      ? (AIHUB_FINISH_REASON_MAP[choice.finish_reason] ??
        AIHUB_FINISH_REASON_FALLBACK)
      : undefined;

  const usage = isRecord(payload.usage) ? payload.usage : undefined;
  const promptTokenCount = readNumber(usage?.prompt_tokens);
  const candidatesTokenCount = readNumber(usage?.completion_tokens);
  const totalTokenCount = readNumber(usage?.total_tokens);

  return {
    text: () => text,
    finishReason,
    usageMetadata: usage
      ? { promptTokenCount, candidatesTokenCount, totalTokenCount }
      : undefined,
  };
}

/**
 * Info: (20261217 - Luphia) 錯誤訊息帶上 HTTP 狀態與 AIHub 的 type / code。
 * ChatService 的分類函式是比對訊息：402 的 type 是 `insufficient_quota`、429 含 "429"，
 * 都會被 isLlmQuotaError 認成額度問題，呼叫端照既有流程回專屬錯誤碼。
 */
export function describeAihubError(status: number, bodyText: string): string {
  let detail = bodyText.slice(0, 300);
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (isRecord(parsed) && isRecord(parsed.error)) {
      const { type, code, message } = parsed.error;
      detail = [type, code, message]
        .filter((item) => typeof item === "string" && item !== "")
        .join(" / ");
    }
  } catch {
    // Info: (20261217 - Luphia) 不是 JSON 時照原文（截斷）回報
  }
  return `AIHub request failed: HTTP ${status}: ${detail}`;
}

// ───────────────────────── 用戶端 ─────────────────────────

export class AihubClient {
  constructor(private readonly config: IAihubConfig) {}

  get defaultModel(): string {
    return this.config.model;
  }

  resolveModel(requested?: string): string {
    return resolveAihubModel(requested, this.config.model);
  }

  async generate(request: ILlmGenerateRequest): Promise<ILlmRawResult> {
    const body = buildAihubRequest(request, this.config.model);
    const expectsJson = body.response_format !== undefined;

    const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: request.signal,
    });

    if (!response.ok) {
      const bodyText = await response.text();
      throw new Error(describeAihubError(response.status, bodyText));
    }

    const adjusted = response.headers.get(AIHUB_ADJUSTED_HEADER);
    if (adjusted) {
      logger.warn("[AIHub] request parameters were adjusted by AIHub", {
        adjusted,
        model: body.model,
        requestId: response.headers.get(AIHUB_REQUEST_ID_HEADER),
      });
    }

    const payload: unknown = await response.json();
    return parseAihubResponse(payload, expectsJson);
  }
}
