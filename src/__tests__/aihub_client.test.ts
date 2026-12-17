// Info: (20261217 - Luphia) AIHub 後端的格式轉換與 ChatService 改道測試（Caloud 部署版）

import { describe, it, expect, jest, afterEach } from "@jest/globals";
import { SchemaType, type Schema } from "@google/generative-ai";
import {
  buildAihubRequest,
  describeAihubError,
  geminiSchemaToJsonSchema,
  parseAihubResponse,
  resolveAihubModel,
  stripJsonCodeFence,
} from "@/lib/llm/aihub_client";
import { resolveAihubConfig } from "@/lib/llm/aihub_config";
import { AIHUB_DEFAULT_BASE_URL, AIHUB_DEFAULT_MODEL } from "@/constants/aihub";
import { LLM_TRUNCATED_ERROR_MARKER } from "@/constants/llm";
import { ChatService, isLlmQuotaError } from "@/services/chat.service";
import { runWithUsageCapture } from "@/lib/llm/usage_scope";

describe("resolveAihubConfig", () => {
  it("returns null without a key, so the Gemini path stays in charge", () => {
    expect(resolveAihubConfig({})).toBeNull();
    expect(resolveAihubConfig({ AIHUB_API_KEY: "   " })).toBeNull();
  });

  it("fills base URL and model defaults and trims a trailing slash", () => {
    expect(resolveAihubConfig({ AIHUB_API_KEY: "sk-aihub-x" })).toEqual({
      apiKey: "sk-aihub-x",
      baseUrl: AIHUB_DEFAULT_BASE_URL,
      model: AIHUB_DEFAULT_MODEL,
    });
    expect(
      resolveAihubConfig({
        AIHUB_API_KEY: "sk-aihub-x",
        AIHUB_BASE_URL: "https://hub.example/v1/",
        AIHUB_MODEL: "anthropic/claude-haiku-5-5",
      }),
    ).toEqual({
      apiKey: "sk-aihub-x",
      baseUrl: "https://hub.example/v1",
      model: "anthropic/claude-haiku-5-5",
    });
  });
});

describe("resolveAihubModel", () => {
  it("keeps provider-prefixed names and maps legacy Gemini names to the configured model", () => {
    expect(resolveAihubModel("openai/gpt-6-luna", "google/x")).toBe(
      "openai/gpt-6-luna",
    );
    expect(resolveAihubModel("gemini-2.5-pro", "google/x")).toBe("google/x");
    expect(resolveAihubModel(undefined, "google/x")).toBe("google/x");
  });
});

describe("geminiSchemaToJsonSchema", () => {
  it("drops the Gemini-only enum format, maps nullable, and recurses", () => {
    const schema: Schema = {
      type: SchemaType.OBJECT,
      properties: {
        id: {
          type: SchemaType.STRING,
          format: "enum",
          enum: ["a", "none"],
          description: "pick one",
        },
        qty: { type: SchemaType.NUMBER, nullable: true, format: "float" },
        rows: {
          type: SchemaType.ARRAY,
          items: {
            type: SchemaType.OBJECT,
            properties: { v: { type: SchemaType.STRING } },
            required: ["v"],
          },
        },
      },
      required: ["id"],
    };

    expect(geminiSchemaToJsonSchema(schema)).toEqual({
      type: "object",
      properties: {
        id: { type: "string", enum: ["a", "none"], description: "pick one" },
        qty: { type: ["number", "null"] },
        rows: {
          type: "array",
          items: {
            type: "object",
            properties: { v: { type: "string" } },
            required: ["v"],
          },
        },
      },
      required: ["id"],
    });
  });
});

describe("buildAihubRequest", () => {
  it("maps system, roles, images, PDFs and generation config", () => {
    const body = buildAihubRequest(
      {
        model: "gemini-2.5-flash",
        systemInstruction: "be precise",
        contents: [
          {
            role: "user",
            parts: [
              { text: "read this" },
              { inlineData: { mimeType: "image/png", data: "AAA" } },
              { inlineData: { mimeType: "application/pdf", data: "BBB" } },
            ],
          },
          { role: "model", parts: [{ text: "ok" }] },
          { role: "user", parts: [{ text: "a" }, { text: "b" }] },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
        },
      },
      "google/gemini-3.8-flash",
    );

    expect(body.model).toBe("google/gemini-3.8-flash");
    expect(body.temperature).toBe(0);
    expect(body.max_tokens).toBe(8192);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages).toEqual([
      { role: "system", content: "be precise" },
      {
        role: "user",
        content: [
          { type: "text", text: "read this" },
          {
            type: "image_url",
            image_url: { url: "data:image/png;base64,AAA" },
          },
          {
            type: "file",
            file: {
              filename: "attachment.pdf",
              file_data: "data:application/pdf;base64,BBB",
            },
          },
        ],
      },
      { role: "assistant", content: "ok" },
      { role: "user", content: "a\nb" },
    ]);
  });

  it("sends responseSchema as a non-strict json_schema", () => {
    const body = buildAihubRequest(
      {
        model: "x",
        contents: [{ role: "user", parts: [{ text: "q" }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: SchemaType.OBJECT,
            properties: { a: { type: SchemaType.STRING } },
          },
        },
      },
      "google/m",
    );
    expect(body.response_format).toEqual({
      type: "json_schema",
      json_schema: {
        name: "response",
        schema: { type: "object", properties: { a: { type: "string" } } },
        strict: false,
      },
    });
  });

  it("drops Gemini search grounding but refuses function declarations", () => {
    const search = { googleSearch: {} } as unknown as never;
    expect(() =>
      buildAihubRequest(
        {
          model: "x",
          contents: [{ role: "user", parts: [{ text: "q" }] }],
          tools: [search],
        },
        "google/m",
      ),
    ).not.toThrow();

    expect(() =>
      buildAihubRequest(
        {
          model: "x",
          contents: [{ role: "user", parts: [{ text: "q" }] }],
          tools: [{ functionDeclarations: [] }],
        },
        "google/m",
      ),
    ).toThrow(/does not support tool type/);
  });
});

describe("parseAihubResponse", () => {
  it("maps text, finish reason and usage into the Gemini-shaped result", () => {
    const result = parseAihubResponse(
      {
        choices: [{ message: { content: "hi" }, finish_reason: "length" }],
        usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 9 },
      },
      false,
    );
    expect(result.text()).toBe("hi");
    expect(result.finishReason).toBe("MAX_TOKENS");
    expect(result.usageMetadata).toEqual({
      promptTokenCount: 3,
      candidatesTokenCount: 4,
      totalTokenCount: 9,
    });
  });

  it("strips a JSON code fence only when JSON was requested", () => {
    const fenced = '```json\n{"a":1}\n```';
    expect(stripJsonCodeFence(fenced)).toBe('{"a":1}');
    const payload = { choices: [{ message: { content: fenced } }] };
    expect(parseAihubResponse(payload, true).text()).toBe('{"a":1}');
    expect(parseAihubResponse(payload, false).text()).toBe(fenced);
  });

  it("rejects a payload without choices", () => {
    expect(() => parseAihubResponse({}, false)).toThrow(/missing choices/);
  });
});

describe("describeAihubError", () => {
  it("surfaces AIHub's type/code so quota errors are classified as such", () => {
    const message = describeAihubError(
      402,
      JSON.stringify({
        error: {
          type: "insufficient_quota",
          code: "insufficient_credits",
          message: "Insufficient credits",
        },
      }),
    );
    expect(message).toContain("HTTP 402");
    expect(isLlmQuotaError(new Error(message))).toBe(true);
  });
});

describe("ChatService routed through AIHub", () => {
  const fetchMock = jest.fn<typeof fetch>();
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    fetchMock.mockReset();
  });

  const reply = (content: string, finish = "stop") =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content }, finish_reason: finish }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  const buildService = () =>
    new ChatService(undefined, {
      aihub: {
        apiKey: "sk-aihub-test",
        baseUrl: "https://hub.test/v1",
        model: "google/gemini-3.8-flash",
      },
    });

  it("posts to /chat/completions with the bearer key and reports usage", async () => {
    global.fetch = fetchMock;
    fetchMock.mockResolvedValue(reply("hello"));

    const { result, usage } = await runWithUsageCapture(() =>
      buildService().generateContentWithUsage([{ text: "hi" }]),
    );

    expect(result.text).toBe("hello");
    expect(usage.totalTokens).toBe(15);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://hub.test/v1/chat/completions");
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer sk-aihub-test",
    );
    expect(JSON.parse(String(init?.body)).model).toBe(
      "google/gemini-3.8-flash",
    );
  });

  it("raises the truncation marker when AIHub reports finish_reason=length", async () => {
    global.fetch = fetchMock;
    fetchMock.mockResolvedValue(reply('{"a":', "length"));

    await expect(
      buildService().generateContent([{ text: "hi" }], { isJson: true }),
    ).rejects.toThrow(LLM_TRUNCATED_ERROR_MARKER);
  });

  it("never touches system settings when AIHub is configured", async () => {
    global.fetch = fetchMock;
    fetchMock.mockResolvedValue(reply("ok"));
    const service = new ChatService(undefined, {
      allowSystemSettings: false,
      aihub: {
        apiKey: "sk-aihub-test",
        baseUrl: "https://hub.test/v1",
        model: "google/gemini-3.8-flash",
      },
    });
    await expect(service.generateContent([{ text: "hi" }])).resolves.toBe("ok");
  });
});
