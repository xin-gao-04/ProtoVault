import {
  buildAssistantPrompt,
  PROTOVAULT_ASSISTANT_MODULES,
  selectAssistantModules,
  type AssistantAskInput,
  type AssistantAskResponse,
  type AssistantInferenceMetrics,
  type AssistantModelInfo,
  type AssistantProvider,
  type AssistantRuntimeStatus
} from "../shared/assistant";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_ENDPOINTS: Record<AssistantProvider, string> = {
  ollama: "http://127.0.0.1:11434",
  "openai-compatible": "http://127.0.0.1:8080"
};
const STATUS_TIMEOUT_MS = readPositiveIntegerEnv(["PROTOVAULT_LOCAL_AI_STATUS_TIMEOUT_MS", "PROTOVAULT_OLLAMA_STATUS_TIMEOUT_MS"], 3_000);
const GENERATE_TIMEOUT_MS = readPositiveIntegerEnv(["PROTOVAULT_LOCAL_AI_GENERATE_TIMEOUT_MS", "PROTOVAULT_OLLAMA_GENERATE_TIMEOUT_MS"], 120_000);
const MAX_OUTPUT_TOKENS = readPositiveIntegerEnv(["PROTOVAULT_LOCAL_AI_MAX_TOKENS", "PROTOVAULT_OLLAMA_NUM_PREDICT"], 320);
const CONTEXT_TOKENS = readPositiveIntegerEnv(["PROTOVAULT_LOCAL_AI_CONTEXT_TOKENS"], 4_096);
const MODEL_PREFERENCE = ["qwen2.5:3b", "qwen2.5:1.5b", "qwen3:4b", "qwen", "deepseek", "llama3.1", "llama3", "mistral", "gemma"];

interface LocalRuntimeConfig {
  provider: AssistantProvider;
  endpoint: string;
  configuredModel?: string;
  apiKey?: string;
}

interface OllamaTagsResponse {
  models?: Array<{
    name?: string;
    model?: string;
    size?: number;
    details?: {
      format?: string;
      family?: string;
      parameter_size?: string;
      quantization_level?: string;
    };
  }>;
}

interface OllamaGenerateResponse {
  response?: string;
  error?: string;
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  eval_count?: number;
  eval_duration?: number;
}

interface OpenAiModelsResponse {
  data?: Array<{ id?: string }>;
}

interface OpenAiChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
}

function readPositiveIntegerEnv(names: string[], fallback: number): number {
  for (const name of names) {
    const raw = process.env[name]?.trim();
    if (!raw) continue;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

function runtimeConfig(): LocalRuntimeConfig {
  const configuredProvider = process.env.PROTOVAULT_LOCAL_AI_PROVIDER?.trim().toLowerCase();
  const provider: AssistantProvider = configuredProvider === "openai-compatible" ? "openai-compatible" : "ollama";
  const endpoint = (
    process.env.PROTOVAULT_LOCAL_AI_ENDPOINT
    ?? (provider === "ollama" ? process.env.PROTOVAULT_OLLAMA_ENDPOINT : undefined)
    ?? DEFAULT_ENDPOINTS[provider]
  ).replace(/\/+$/, "");
  return {
    provider,
    endpoint,
    configuredModel: process.env.PROTOVAULT_LOCAL_AI_MODEL?.trim() || process.env.PROTOVAULT_OLLAMA_MODEL?.trim(),
    apiKey: process.env.PROTOVAULT_LOCAL_AI_API_KEY?.trim()
  };
}

function openAiBaseUrl(endpoint: string): string {
  return endpoint.endsWith("/v1") ? endpoint : `${endpoint}/v1`;
}

function runtimeHeaders(config: LocalRuntimeConfig): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {})
  };
}

function selectModel(models: string[], requestedModel: string | undefined, configuredModel: string | undefined): string | undefined {
  const requested = requestedModel?.trim();
  if (requested && models.includes(requested)) return requested;
  if (configuredModel && models.includes(configuredModel)) return configuredModel;
  if (configuredModel && models.length > 0) {
    return models.find((model) => model.toLowerCase().includes(configuredModel.toLowerCase())) ?? models[0];
  }
  for (const preference of MODEL_PREFERENCE) {
    const match = models.find((model) => model.toLowerCase().includes(preference));
    if (match) return match;
  }
  return models[0];
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || /aborted/i.test(error.message));
}

async function fetchJson<T>(url: string, init: RequestInit | undefined, timeoutMs: number, runtimeLabel: string): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const request = (async (): Promise<T> => {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    return await response.json() as T;
  })();
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`${runtimeLabel} 请求超过 ${Math.round(timeoutMs / 1_000)} 秒未返回，已中止。`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([request, timeout]);
  } catch (error) {
    if (isAbortError(error)) throw new Error(`${runtimeLabel} 请求超过 ${Math.round(timeoutMs / 1_000)} 秒未返回，已中止。`);
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function listRuntimeModels(config: LocalRuntimeConfig): Promise<AssistantModelInfo[]> {
  if (config.provider === "ollama") {
    const payload = await fetchJson<OllamaTagsResponse>(`${config.endpoint}/api/tags`, { method: "GET" }, STATUS_TIMEOUT_MS, "Ollama 状态检测");
    return (payload.models ?? []).flatMap((model): AssistantModelInfo[] => {
      const name = model.name ?? model.model;
      if (!name) return [];
      return [{
        name,
        sizeBytes: model.size,
        format: model.details?.format,
        family: model.details?.family,
        parameterSize: model.details?.parameter_size,
        quantization: model.details?.quantization_level
      }];
    });
  }
  const payload = await fetchJson<OpenAiModelsResponse>(
    `${openAiBaseUrl(config.endpoint)}/models`,
    { method: "GET", headers: runtimeHeaders(config) },
    STATUS_TIMEOUT_MS,
    "OpenAI 兼容运行时状态检测"
  );
  return (payload.data ?? []).flatMap((model) => model.id ? [{ name: model.id }] : []);
}

async function detectOllamaProgram(): Promise<boolean | null> {
  if (process.platform !== "win32") return null;
  try {
    await execFileAsync("where.exe", ["ollama"], { windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

export async function getAssistantRuntimeStatus(): Promise<AssistantRuntimeStatus> {
  const config = runtimeConfig();
  const programAvailable = config.provider === "ollama" ? await detectOllamaProgram() : null;
  const programCheck = config.provider === "ollama"
    ? {
        id: "program" as const,
        label: "运行程序",
        status: programAvailable ? "pass" as const : "fail" as const,
        detail: programAvailable ? "已找到 ollama 命令。" : "未找到 ollama 命令，请先安装 Ollama。"
      }
    : {
        id: "program" as const,
        label: "运行程序",
        status: "unknown" as const,
        detail: "OpenAI 兼容服务由外部程序提供，ProtoVault 不负责启动。"
      };
  try {
    const modelDetails = await listRuntimeModels(config);
    const models = modelDetails.map((model) => model.name);
    const runtimeLabel = config.provider === "ollama" ? "Ollama" : "OpenAI 兼容运行时";
    return {
      available: models.length > 0,
      provider: config.provider,
      endpoint: config.endpoint,
      models,
      modelDetails,
      selectedModel: selectModel(models, undefined, config.configuredModel),
      message: models.length > 0 ? undefined : `${runtimeLabel} 已连接，但没有返回可用模型。`,
      mode: "explain-only",
      checks: [
        programCheck,
        { id: "service", label: "本地服务", status: "pass", detail: `已连接 ${config.endpoint}。` },
        { id: "model", label: "可用模型", status: models.length > 0 ? "pass" : "fail", detail: models.length > 0 ? `发现 ${models.length} 个模型。` : "服务在线，但没有可用模型。" }
      ],
      recoverySteps: models.length > 0 ? [] : config.provider === "ollama"
        ? ["运行 ollama pull qwen2.5:3b 下载轻量模型。", "完成后点击重新检测。"]
        : ["确认兼容服务的 /v1/models 能返回至少一个模型。", "完成后点击重新检测。"]
    };
  } catch (error) {
    const hint = config.provider === "ollama"
      ? "请确认已启动 ollama serve，或设置 PROTOVAULT_LOCAL_AI_ENDPOINT。"
      : "请确认本地服务实现 /v1/models 与 /v1/chat/completions，并检查 PROTOVAULT_LOCAL_AI_ENDPOINT。";
    return {
      available: false,
      provider: config.provider,
      endpoint: config.endpoint,
      models: [],
      modelDetails: [],
      message: `无法连接本地 AI 运行时。${hint}${error instanceof Error ? ` ${error.message}` : ""}`,
      mode: "explain-only",
      checks: [
        programCheck,
        { id: "service", label: "本地服务", status: "fail", detail: `无法连接 ${config.endpoint}。` },
        { id: "model", label: "可用模型", status: "unknown", detail: "服务未连接，暂时无法检查模型。" }
      ],
      recoverySteps: config.provider === "ollama"
        ? [
            ...(programAvailable === false ? ["安装 Ollama，并确保 ollama 命令已加入 PATH。"] : []),
            "运行 ollama serve 启动本地服务。",
            "运行 ollama pull qwen2.5:3b 下载轻量模型。",
            "回到此页点击重新检测。"
          ]
        : ["启动本地 OpenAI 兼容服务。", "检查 PROTOVAULT_LOCAL_AI_ENDPOINT。", "回到此页点击重新检测。"]
    };
  }
}

function fallbackAnswer(input: AssistantAskInput, moduleIds: string[], status: AssistantRuntimeStatus, error?: string): string {
  const modules = PROTOVAULT_ASSISTANT_MODULES.filter((module) => moduleIds.includes(module.id));
  const summaries = modules.map((module) => `- ${module.title}：${module.summary}`).join("\n");
  const runtimeHint = status.provider === "ollama"
    ? "启动 Ollama 并安装模型，例如 ollama pull qwen2.5:3b。"
    : "启动 llama.cpp、Foundry Local 等 OpenAI 兼容服务，并配置 PROTOVAULT_LOCAL_AI_ENDPOINT。";
  return `本地模型没有返回可用回答，因此先用内置知识库给出离线提示。

相关模块：
${summaries}

建议：
1. 先按相关模块定位功能入口，再回到工作台执行。
2. 如果是超时，可切换轻量模型或提高 PROTOVAULT_LOCAL_AI_GENERATE_TIMEOUT_MS。
3. ${runtimeHint}
4. ProtoVault 只向本机端点发送选中的知识片段与工作区摘要，不会自动访问外网。

原始问题：${input.question}
${error ? `\n运行时信息：${error}` : ""}`;
}

function ollamaMetrics(payload: OllamaGenerateResponse, elapsedMs: number): AssistantInferenceMetrics {
  const generationSeconds = payload.eval_duration ? payload.eval_duration / 1_000_000_000 : 0;
  return {
    totalDurationMs: payload.total_duration ? payload.total_duration / 1_000_000 : elapsedMs,
    loadDurationMs: payload.load_duration === undefined ? undefined : payload.load_duration / 1_000_000,
    promptTokens: payload.prompt_eval_count,
    outputTokens: payload.eval_count,
    tokensPerSecond: payload.eval_count && generationSeconds > 0 ? payload.eval_count / generationSeconds : undefined
  };
}

async function generateWithRuntime(config: LocalRuntimeConfig, model: string, prompt: string): Promise<{ answer: string; metrics: AssistantInferenceMetrics }> {
  const startedAt = Date.now();
  if (config.provider === "ollama") {
    const payload = await fetchJson<OllamaGenerateResponse>(`${config.endpoint}/api/generate`, {
      method: "POST",
      headers: runtimeHeaders(config),
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        keep_alive: process.env.PROTOVAULT_LOCAL_AI_KEEP_ALIVE?.trim() || "5m",
        options: { temperature: 0.2, num_ctx: CONTEXT_TOKENS, num_predict: MAX_OUTPUT_TOKENS }
      })
    }, GENERATE_TIMEOUT_MS, "Ollama 生成");
    const answer = payload.response?.trim();
    if (!answer) throw new Error(payload.error || "Ollama 返回为空。");
    return { answer, metrics: ollamaMetrics(payload, Date.now() - startedAt) };
  }

  const payload = await fetchJson<OpenAiChatResponse>(`${openAiBaseUrl(config.endpoint)}/chat/completions`, {
    method: "POST",
    headers: runtimeHeaders(config),
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      stream: false,
      temperature: 0.2,
      max_tokens: MAX_OUTPUT_TOKENS
    })
  }, GENERATE_TIMEOUT_MS, "OpenAI 兼容运行时生成");
  const elapsedMs = Date.now() - startedAt;
  const answer = payload.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error(payload.error?.message || "OpenAI 兼容运行时返回为空。");
  const outputTokens = payload.usage?.completion_tokens;
  return {
    answer,
    metrics: {
      totalDurationMs: elapsedMs,
      promptTokens: payload.usage?.prompt_tokens,
      outputTokens,
      tokensPerSecond: outputTokens && elapsedMs > 0 ? outputTokens / (elapsedMs / 1_000) : undefined
    }
  };
}

export async function askLocalAssistant(input: AssistantAskInput): Promise<AssistantAskResponse> {
  const startedAt = Date.now();
  const modules = selectAssistantModules(input.question, input.moduleId, 2);
  const moduleIds = modules.map((module) => module.id);
  const prompt = buildAssistantPrompt(input, modules);
  const status = await getAssistantRuntimeStatus();
  const config = runtimeConfig();
  const selectedModel = selectModel(status.models, input.model, config.configuredModel) ?? status.selectedModel;

  const fallback = (message?: string): AssistantAskResponse => ({
    answer: fallbackAnswer(input, moduleIds, status, message),
    provider: status.provider,
    endpoint: status.endpoint,
    moduleIds,
    fallback: true,
    promptSize: prompt.length,
    elapsedMs: Date.now() - startedAt,
    error: message
  });

  if (!status.available || !selectedModel) return fallback(status.message);
  if (input.model?.trim() && !status.models.includes(input.model.trim())) return fallback(`所选模型不存在：${input.model.trim()}。`);

  try {
    const result = await generateWithRuntime(config, selectedModel, prompt);
    return {
      answer: result.answer,
      model: selectedModel,
      provider: status.provider,
      endpoint: status.endpoint,
      moduleIds,
      fallback: false,
      promptSize: prompt.length,
      elapsedMs: Date.now() - startedAt,
      metrics: result.metrics
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...fallback(message), model: selectedModel };
  }
}
