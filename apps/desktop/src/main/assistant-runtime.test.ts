import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
}

afterEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe.sequential("local assistant runtime adapters", () => {
  it("returns bounded diagnostics even when the runtime request ignores abort", async () => {
    process.env.PROTOVAULT_LOCAL_AI_STATUS_TIMEOUT_MS = "25";
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    vi.resetModules();
    const { getAssistantRuntimeStatus } = await import("./assistant");
    const started = Date.now();

    const status = await getAssistantRuntimeStatus();

    expect(Date.now() - started).toBeLessThan(2_000);
    expect(status.available).toBe(false);
    expect(status.mode).toBe("explain-only");
    expect(status.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "service", status: "fail" }),
      expect.objectContaining({ id: "model", status: "unknown" })
    ]));
  });

  it("normalizes Ollama model metadata and inference metrics", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        models: [{
          name: "qwen2.5:3b",
          size: 1_929_912_432,
          details: { format: "gguf", family: "qwen2", parameter_size: "3.1B", quantization_level: "Q4_K_M" }
        }]
      }))
      .mockResolvedValueOnce(jsonResponse({
        models: [{ name: "qwen2.5:3b" }]
      }))
      .mockResolvedValueOnce(jsonResponse({
        response: "使用 DataContract 统一语义，再由项目声明发布和订阅。",
        total_duration: 2_000_000_000,
        load_duration: 500_000_000,
        prompt_eval_count: 120,
        eval_count: 30,
        eval_duration: 1_500_000_000
      }));
    vi.stubGlobal("fetch", fetchMock);
    const { askLocalAssistant, getAssistantRuntimeStatus } = await import("./assistant");

    const status = await getAssistantRuntimeStatus();
    expect(status).toMatchObject({
      available: true,
      provider: "ollama",
      selectedModel: "qwen2.5:3b",
      modelDetails: [{ name: "qwen2.5:3b", parameterSize: "3.1B", quantization: "Q4_K_M" }]
    });

    const answer = await askLocalAssistant({ question: "如何协调仿真项目的数据契约？", model: "qwen2.5:3b" });
    expect(answer).toMatchObject({
      fallback: false,
      provider: "ollama",
      model: "qwen2.5:3b",
      metrics: { totalDurationMs: 2_000, loadDurationMs: 500, promptTokens: 120, outputTokens: 30, tokensPerSecond: 20 }
    });
    const request = fetchMock.mock.calls[2];
    expect(request[0]).toBe("http://127.0.0.1:11434/api/generate");
    expect(JSON.parse(request[1].body)).toMatchObject({ model: "qwen2.5:3b", stream: false, keep_alive: "5m" });
  });

  it("supports a llama.cpp-style OpenAI-compatible endpoint", async () => {
    process.env.PROTOVAULT_LOCAL_AI_PROVIDER = "openai-compatible";
    process.env.PROTOVAULT_LOCAL_AI_ENDPOINT = "http://127.0.0.1:8080";
    process.env.PROTOVAULT_LOCAL_AI_API_KEY = "local-test-key";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: "local-qwen.gguf" }] }))
      .mockResolvedValueOnce(jsonResponse({
        choices: [{ message: { content: "本地兼容运行时回答" } }],
        usage: { prompt_tokens: 42, completion_tokens: 12 }
      }));
    vi.stubGlobal("fetch", fetchMock);
    vi.resetModules();
    const { askLocalAssistant } = await import("./assistant");

    const answer = await askLocalAssistant({ question: "解释本地运行时边界" });
    expect(answer).toMatchObject({
      fallback: false,
      provider: "openai-compatible",
      model: "local-qwen.gguf",
      metrics: { promptTokens: 42, outputTokens: 12 }
    });
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "http://127.0.0.1:8080/v1/models",
      "http://127.0.0.1:8080/v1/chat/completions"
    ]);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer local-test-key");
  });
});

const localIntegrationTest = process.env.PROTOVAULT_LOCAL_AI_INTEGRATION === "1" ? it : it.skip;

localIntegrationTest("answers through an installed local model", async () => {
  process.env.PROTOVAULT_LOCAL_AI_PROVIDER = "ollama";
  process.env.PROTOVAULT_LOCAL_AI_MODEL = process.env.PROTOVAULT_LOCAL_AI_MODEL || "qwen2.5:3b";
  process.env.PROTOVAULT_LOCAL_AI_MAX_TOKENS = process.env.PROTOVAULT_LOCAL_AI_MAX_TOKENS || "160";
  vi.resetModules();
  const { askLocalAssistant, getAssistantRuntimeStatus } = await import("./assistant");
  const status = await getAssistantRuntimeStatus();
  expect(status.available).toBe(true);

  const answer = await askLocalAssistant({
    question: "请用三点说明：在断网仿真环境中，如何让 DataContract、本体关系和项目发布订阅保持一致？",
    model: process.env.PROTOVAULT_LOCAL_AI_MODEL
  });
  expect(answer.fallback).toBe(false);
  expect(answer.answer.length).toBeGreaterThan(30);
  console.info("LOCAL_AI_RESULT", JSON.stringify({
    provider: answer.provider,
    model: answer.model,
    elapsedMs: answer.elapsedMs,
    metrics: answer.metrics,
    answer: answer.answer
  }));
}, 180_000);
