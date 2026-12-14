import Groq, { APIError, APIConnectionTimeoutError, APIUserAbortError } from "groq-sdk";

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export type ModelType = "PRIMARY" | "FAST";

export type ProviderErrorCategory =
  | "auth"
  | "client_error"
  | "rate_limit"
  | "server_error"
  | "timeout"
  | "network"
  | "all_failed";

export class ProviderGatewayError extends Error {
  readonly category: ProviderErrorCategory;
  readonly provider?: string;
  readonly status?: number;
  readonly retryable: boolean;
  readonly attempts: number;

  constructor(options: {
    message: string;
    category: ProviderErrorCategory;
    provider?: string;
    status?: number;
    retryable?: boolean;
    attempts?: number;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "ProviderGatewayError";
    this.category = options.category;
    this.provider = options.provider;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
    this.attempts = options.attempts ?? 1;
  }
}

class HttpStatusError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(provider: string, status: number, body: string) {
    super(`${provider} returned HTTP ${status}: ${body}`);
    this.name = "HttpStatusError";
    this.status = status;
    this.body = body;
  }
}

// Named, overridable model constants
export const PRIMARY_MODEL = process.env.GROQ_PRIMARY_MODEL || "openai/gpt-oss-120b";
export const FAST_TASK_MODEL = process.env.GROQ_FAST_MODEL || "llama-3.1-8b-instant";

const MODELS = {
  GROQ: {
    PRIMARY: PRIMARY_MODEL,
    FAST: FAST_TASK_MODEL,
  },
  GEMINI: {
    PRIMARY: "gemini-2.5-flash",
    FAST: "gemini-2.5-flash",
  },
  OPENAI: {
    PRIMARY: "gpt-4o",
    FAST: "gpt-4o-mini",
  },
};

const TIMEOUT_MS: Record<ModelType, number> = {
  PRIMARY: 20_000,
  FAST: 10_000,
};

const MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_MS = 300;
const NON_RETRYABLE_CLIENT_STATUSES = new Set([400, 401, 403, 404]);

function getGroqClient(): Groq {
  // Resolve globalThis.fetch dynamically and disable SDK retries so gateway controls all timeouts/retries.
  return new Groq({
    apiKey: process.env.GROQ_API_KEY,
    maxRetries: 0,
    fetch: (...args) => globalThis.fetch(...args),
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt: number, baseDelayMs: number): number {
  const exponential = baseDelayMs * Math.pow(2, attempt);
  const jitterCap = Math.max(1, Math.floor(exponential * 0.5));
  const jitter = Math.floor(Math.random() * jitterCap);
  return exponential + jitter;
}

function extractHttpStatus(error: unknown): number | undefined {
  if (error instanceof HttpStatusError) return error.status;
  if (error instanceof APIError && typeof error.status === "number") return error.status;
  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof (error as { status?: unknown }).status === "number"
  ) {
    return (error as { status: number }).status;
  }
  return undefined;
}

function isAbortOrTimeoutError(error: unknown): boolean {
  if (error instanceof APIUserAbortError || error instanceof APIConnectionTimeoutError) {
    return true;
  }
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
    return true;
  }
  return false;
}

function classifyError(provider: string, error: unknown, attempts: number): ProviderGatewayError {
  if (error instanceof ProviderGatewayError) {
    return error;
  }

  if (isAbortOrTimeoutError(error)) {
    return new ProviderGatewayError({
      message: `${provider} request timed out`,
      category: "timeout",
      provider,
      retryable: false,
      attempts,
      cause: error,
    });
  }

  const status = extractHttpStatus(error);
  if (status !== undefined) {
    if (status === 401) {
      return new ProviderGatewayError({
        message: `${provider} authentication failed (HTTP 401)`,
        category: "auth",
        provider,
        status,
        retryable: false,
        attempts,
        cause: error,
      });
    }

    if (NON_RETRYABLE_CLIENT_STATUSES.has(status)) {
      return new ProviderGatewayError({
        message: `${provider} rejected request (HTTP ${status})`,
        category: "client_error",
        provider,
        status,
        retryable: false,
        attempts,
        cause: error,
      });
    }

    if (status === 429) {
      return new ProviderGatewayError({
        message: `${provider} rate limited (HTTP 429)`,
        category: "rate_limit",
        provider,
        status,
        retryable: true,
        attempts,
        cause: error,
      });
    }

    if (status >= 500 && status < 600) {
      return new ProviderGatewayError({
        message: `${provider} server error (HTTP ${status})`,
        category: "server_error",
        provider,
        status,
        retryable: true,
        attempts,
        cause: error,
      });
    }

    return new ProviderGatewayError({
      message: `${provider} failed with HTTP ${status}`,
      category: "client_error",
      provider,
      status,
      retryable: false,
      attempts,
      cause: error,
    });
  }

  return new ProviderGatewayError({
    message: `${provider} network or unexpected error`,
    category: "network",
    provider,
    retryable: false,
    attempts,
    cause: error,
  });
}

async function runWithRetryAndTimeout<T>(
  provider: string,
  modelType: ModelType,
  fn: (signal: AbortSignal) => Promise<T>,
  overrides?: { timeoutMs?: number; retryBaseDelayMs?: number }
): Promise<{ ok: true; value: T } | { ok: false; error: ProviderGatewayError }> {
  const timeoutMs = overrides?.timeoutMs ?? TIMEOUT_MS[modelType];
  const retryBaseDelayMs = overrides?.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_MS;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const value = await fn(controller.signal);
      clearTimeout(timer);
      return { ok: true, value };
    } catch (err) {
      clearTimeout(timer);
      const classified = classifyError(provider, err, attempt + 1);

      // Auth (401) and non-retryable client errors (400/403/404) fail loudly immediately.
      if (classified.category === "auth" || classified.category === "client_error") {
        console.error(`[PROVIDER_GATEWAY] ${classified.message}`, err);
        throw classified;
      }

      if (classified.retryable && attempt < MAX_RETRIES) {
        const delayMs = computeBackoffMs(attempt, retryBaseDelayMs);
        console.warn(
          `[PROVIDER_GATEWAY] ${provider} returned ${classified.status}; retrying in ${delayMs}ms (attempt ${attempt + 1}/${MAX_RETRIES + 1})`
        );
        await sleep(delayMs);
        continue;
      }

      console.error(
        `[PROVIDER_GATEWAY] ${provider} failed (${classified.category}${classified.status ? `:${classified.status}` : ""}). Falling back.`,
        err
      );
      return { ok: false, error: classified };
    }
  }

  return {
    ok: false,
    error: new ProviderGatewayError({
      message: `${provider} exhausted retries`,
      category: "server_error",
      provider,
      attempts: MAX_RETRIES + 1,
    }),
  };
}

async function postJsonOrThrow(
  provider: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal
): Promise<Response> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new HttpStatusError(provider, response.status, errorText);
  }

  return response;
}

function buildGeminiContents(messages: Message[]) {
  return messages.map((m) => ({
    role: m.role === "assistant" ? "model" : m.role === "system" ? "user" : m.role,
    parts: [{ text: m.content }],
  }));
}

function createSSETextStream(
  body: ReadableStream<Uint8Array>,
  extractDelta: (payload: any) => string
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const payloadStr = line.slice(5).trim();
            if (!payloadStr || payloadStr === "[DONE]") continue;

            try {
              const dataJson = JSON.parse(payloadStr);
              const text = extractDelta(dataJson);
              if (text) {
                controller.enqueue(encoder.encode(text));
              }
            } catch {
              // Ignore incomplete SSE frames across chunks
            }
          }
        }
      } catch (err) {
        controller.error(err);
      } finally {
        controller.close();
      }
    },
  });
}

/**
 * Resilient completion generator with timeout, bounded retries, and automatic provider fallback.
 */
export async function getChatCompletion(options: {
  messages: Message[];
  temperature?: number;
  modelType: ModelType;
  responseFormat?: "json_object";
  timeoutMs?: number;
  retryBaseDelayMs?: number;
}): Promise<{ content: string; provider: string; modelUsed: string }> {
  const temperature = options.temperature ?? 0.7;
  const isJson = options.responseFormat === "json_object";
  const retryOpts = {
    timeoutMs: options.timeoutMs,
    retryBaseDelayMs: options.retryBaseDelayMs,
  };
  const failures: ProviderGatewayError[] = [];

  if (process.env.GROQ_API_KEY) {
    const model = options.modelType === "PRIMARY" ? MODELS.GROQ.PRIMARY : MODELS.GROQ.FAST;
    const groq = getGroqClient();
    const res = await runWithRetryAndTimeout(
      "Groq",
      options.modelType,
      async (signal) => {
        const completion = await groq.chat.completions.create(
          {
            model,
            messages: options.messages,
            temperature,
            response_format: isJson ? { type: "json_object" } : undefined,
          },
          { signal }
        );
        return completion.choices[0]?.message?.content || "";
      },
      retryOpts
    );

    if (res.ok) return { content: res.value, provider: "Groq", modelUsed: model };
    failures.push(res.error);
  }

  if (process.env.GEMINI_API_KEY) {
    const model = options.modelType === "PRIMARY" ? MODELS.GEMINI.PRIMARY : MODELS.GEMINI.FAST;
    const apiKey = process.env.GEMINI_API_KEY;
    const res = await runWithRetryAndTimeout(
      "Gemini",
      options.modelType,
      async (signal) => {
        const response = await postJsonOrThrow(
          "Gemini",
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          { "x-goog-api-key": apiKey },
          {
            contents: buildGeminiContents(options.messages),
            generationConfig: {
              temperature,
              responseMimeType: isJson ? "application/json" : "text/plain",
            },
          },
          signal
        );
        const data = await response.json();
        return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
      },
      retryOpts
    );

    if (res.ok) return { content: res.value, provider: "Gemini", modelUsed: model };
    failures.push(res.error);
  }

  if (process.env.OPENAI_API_KEY) {
    const model = options.modelType === "PRIMARY" ? MODELS.OPENAI.PRIMARY : MODELS.OPENAI.FAST;
    const apiKey = process.env.OPENAI_API_KEY;
    const res = await runWithRetryAndTimeout(
      "OpenAI",
      options.modelType,
      async (signal) => {
        const response = await postJsonOrThrow(
          "OpenAI",
          "https://api.openai.com/v1/chat/completions",
          { Authorization: `Bearer ${apiKey}` },
          {
            model,
            messages: options.messages,
            temperature,
            response_format: isJson ? { type: "json_object" } : undefined,
          },
          signal
        );
        const data = await response.json();
        return data.choices?.[0]?.message?.content || "";
      },
      retryOpts
    );

    if (res.ok) return { content: res.value, provider: "OpenAI", modelUsed: model };
    failures.push(res.error);
  }

  throw new ProviderGatewayError({
    message:
      failures.length > 0
        ? `All model providers failed (${failures.map((f) => `${f.provider}:${f.category}`).join(", ")})`
        : "No AI model provider API keys configured.",
    category: "all_failed",
    attempts: failures.reduce((sum, f) => sum + f.attempts, 0),
    cause: failures[failures.length - 1],
  });
}

/**
 * Resilient streaming completion generator with timeout, bounded retries, and automatic provider fallback.
 */
export async function getStreamCompletion(options: {
  messages: Message[];
  temperature?: number;
  modelType: ModelType;
  timeoutMs?: number;
  retryBaseDelayMs?: number;
}): Promise<{ stream: ReadableStream; provider: string; modelUsed: string }> {
  const temperature = options.temperature ?? 0.7;
  const retryOpts = {
    timeoutMs: options.timeoutMs,
    retryBaseDelayMs: options.retryBaseDelayMs,
  };
  const failures: ProviderGatewayError[] = [];

  if (process.env.GROQ_API_KEY) {
    const model = options.modelType === "PRIMARY" ? MODELS.GROQ.PRIMARY : MODELS.GROQ.FAST;
    const groq = getGroqClient();
    const res = await runWithRetryAndTimeout(
      "Groq",
      options.modelType,
      async (signal) => {
        const chatCompletion = await groq.chat.completions.create(
          {
            model,
            messages: options.messages,
            temperature,
            stream: true,
          },
          { signal }
        );

        const encoder = new TextEncoder();
        return new ReadableStream({
          async start(controller) {
            try {
              for await (const chunk of chatCompletion) {
                const text = chunk.choices[0]?.delta?.content || "";
                if (text) controller.enqueue(encoder.encode(text));
              }
            } catch (err) {
              controller.error(err);
            } finally {
              controller.close();
            }
          },
        });
      },
      retryOpts
    );

    if (res.ok) return { stream: res.value, provider: "Groq", modelUsed: model };
    failures.push(res.error);
  }

  if (process.env.GEMINI_API_KEY) {
    const model = options.modelType === "PRIMARY" ? MODELS.GEMINI.PRIMARY : MODELS.GEMINI.FAST;
    const apiKey = process.env.GEMINI_API_KEY;
    const res = await runWithRetryAndTimeout(
      "Gemini",
      options.modelType,
      async (signal) => {
        const response = await postJsonOrThrow(
          "Gemini",
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
          { "x-goog-api-key": apiKey },
          {
            contents: buildGeminiContents(options.messages),
            generationConfig: { temperature },
          },
          signal
        );
        if (!response.body) {
          throw new HttpStatusError("Gemini", 502, "Empty streaming response body");
        }
        return createSSETextStream(
          response.body,
          (dataJson) => dataJson.candidates?.[0]?.content?.parts?.[0]?.text || ""
        );
      },
      retryOpts
    );

    if (res.ok) return { stream: res.value, provider: "Gemini", modelUsed: model };
    failures.push(res.error);
  }

  if (process.env.OPENAI_API_KEY) {
    const model = options.modelType === "PRIMARY" ? MODELS.OPENAI.PRIMARY : MODELS.OPENAI.FAST;
    const apiKey = process.env.OPENAI_API_KEY;
    const res = await runWithRetryAndTimeout(
      "OpenAI",
      options.modelType,
      async (signal) => {
        const response = await postJsonOrThrow(
          "OpenAI",
          "https://api.openai.com/v1/chat/completions",
          { Authorization: `Bearer ${apiKey}` },
          {
            model,
            messages: options.messages,
            temperature,
            stream: true,
          },
          signal
        );
        if (!response.body) {
          throw new HttpStatusError("OpenAI", 502, "Empty streaming response body");
        }
        return createSSETextStream(
          response.body,
          (dataJson) => dataJson.choices?.[0]?.delta?.content || ""
        );
      },
      retryOpts
    );

    if (res.ok) return { stream: res.value, provider: "OpenAI", modelUsed: model };
    failures.push(res.error);
  }

  throw new ProviderGatewayError({
    message:
      failures.length > 0
        ? `All streaming model providers failed (${failures.map((f) => `${f.provider}:${f.category}`).join(", ")})`
        : "No streaming AI model provider API keys configured.",
    category: "all_failed",
    attempts: failures.reduce((sum, f) => sum + f.attempts, 0),
    cause: failures[failures.length - 1],
  });
}
