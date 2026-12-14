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
  | "deadline_exceeded"
  | "network"
  | "all_failed";

export class ProviderGatewayError extends Error {
  readonly category: ProviderErrorCategory;
  readonly provider?: string;
  readonly status?: number;
  readonly retryable: boolean;
  readonly attempts: number;
  readonly attemptedProviders: string[];

  constructor(options: {
    message: string;
    category: ProviderErrorCategory;
    provider?: string;
    status?: number;
    retryable?: boolean;
    attempts?: number;
    attemptedProviders?: string[];
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "ProviderGatewayError";
    this.category = options.category;
    this.provider = options.provider;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
    this.attempts = options.attempts ?? 1;
    this.attemptedProviders = options.attemptedProviders ?? (options.provider ? [options.provider] : []);
  }
}

class HttpStatusError extends Error {
  readonly status: number;
  readonly body: string;
  readonly headers: Headers;

  constructor(provider: string, status: number, body: string, headers: Headers) {
    super(`${provider} returned HTTP ${status}: ${body}`);
    this.name = "HttpStatusError";
    this.status = status;
    this.body = body;
    this.headers = headers;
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

// Per-attempt timeout ceilings (ms)
const TIMEOUT_MS: Record<ModelType, number> = {
  PRIMARY: 20_000,
  FAST: 10_000,
};

// Whole-gateway deadline budgets (ms). Strictly below the 60s route maxDuration
// (75% for PRIMARY) so the gateway resolves its own typed error before Vercel kills the function.
export const GATEWAY_BUDGET_MS: Record<ModelType, number> = {
  PRIMARY: 45_000,
  FAST: 20_000,
};

const MIN_PROVIDER_BUDGET_MS = 3_000;
const MAX_RETRIES = 2;
const RATE_LIMIT_RETRY_BASE_MS = 1_000;
const SERVER_ERROR_RETRY_BASE_MS = 300;
const NON_RETRYABLE_CLIENT_STATUSES = new Set([400, 401, 403, 404]);

let hasLoggedSingleProviderWarning = false;

function warnOnceIfNoFallback(): void {
  if (
    !hasLoggedSingleProviderWarning &&
    process.env.GROQ_API_KEY &&
    !process.env.GEMINI_API_KEY &&
    !process.env.OPENAI_API_KEY
  ) {
    hasLoggedSingleProviderWarning = true;
    console.warn("[PROVIDER_GATEWAY] Only Groq is configured — no fallback available.");
  }
}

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

function extractResponseHeaders(error: unknown): Headers | undefined {
  if (error instanceof HttpStatusError) return error.headers;
  if (error instanceof APIError && error.headers instanceof Headers) return error.headers;
  if (
    typeof error === "object" &&
    error !== null &&
    "headers" in error &&
    (error as { headers?: unknown }).headers instanceof Headers
  ) {
    return (error as { headers: Headers }).headers;
  }
  return undefined;
}

export function parseRetryAfterMs(headers?: Headers): number | undefined {
  const raw = headers?.get("retry-after");
  if (!raw) return undefined;

  const trimmed = raw.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Math.max(0, Math.ceil(parseFloat(trimmed) * 1000));
  }

  const parsedMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedMs)) {
    return Math.max(0, parsedMs - Date.now());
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

function classifyError(
  provider: string,
  error: unknown,
  attempts: number,
  hitDeadline: boolean
): ProviderGatewayError {
  if (error instanceof ProviderGatewayError) {
    return error;
  }

  if (isAbortOrTimeoutError(error)) {
    return new ProviderGatewayError({
      message: hitDeadline ? `${provider} hit gateway deadline` : `${provider} request timed out`,
      category: hitDeadline ? "deadline_exceeded" : "timeout",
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

interface GatewayOverrides {
  timeoutMs?: number;
  budgetMs?: number;
  minProviderBudgetMs?: number;
  rateLimitBaseDelayMs?: number;
  serverErrorBaseDelayMs?: number;
}

async function runWithRetryAndTimeout<T>(
  provider: string,
  modelType: ModelType,
  deadline: number,
  fn: (signal: AbortSignal) => Promise<T>,
  overrides?: GatewayOverrides
): Promise<{ ok: true; value: T } | { ok: false; error: ProviderGatewayError }> {
  const perAttemptCapMs = overrides?.timeoutMs ?? TIMEOUT_MS[modelType];
  const rateLimitBaseMs = overrides?.rateLimitBaseDelayMs ?? RATE_LIMIT_RETRY_BASE_MS;
  const serverErrorBaseMs = overrides?.serverErrorBaseDelayMs ?? SERVER_ERROR_RETRY_BASE_MS;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      return {
        ok: false,
        error: new ProviderGatewayError({
          message: `${provider} skipped: gateway deadline exceeded`,
          category: "deadline_exceeded",
          provider,
          retryable: false,
          attempts: attempt,
        }),
      };
    }

    const attemptTimeoutMs = Math.min(perAttemptCapMs, remaining);
    const boundedByDeadline = attemptTimeoutMs === remaining;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), attemptTimeoutMs);

    try {
      const value = await fn(controller.signal);
      clearTimeout(timer);
      return { ok: true, value };
    } catch (err) {
      clearTimeout(timer);
      const hitDeadline = boundedByDeadline && Date.now() >= deadline - 5;
      const classified = classifyError(provider, err, attempt + 1, hitDeadline);

      // Auth (401) and non-retryable client errors (400/403/404) fail loudly immediately.
      if (classified.category === "auth" || classified.category === "client_error") {
        console.error(`[PROVIDER_GATEWAY] ${classified.message}`, err);
        throw classified;
      }

      if (classified.retryable && attempt < MAX_RETRIES) {
        const retryAfterMs =
          classified.status === 429 ? parseRetryAfterMs(extractResponseHeaders(err)) : undefined;
        const baseMs = classified.status === 429 ? rateLimitBaseMs : serverErrorBaseMs;
        const delayMs = retryAfterMs !== undefined ? retryAfterMs : computeBackoffMs(attempt, baseMs);

        if (Date.now() + delayMs >= deadline) {
          console.warn(
            `[PROVIDER_GATEWAY] ${provider} retry delay (${delayMs}ms) exceeds remaining budget (${Math.max(0, deadline - Date.now())}ms). Moving on.`
          );
          return { ok: false, error: classified };
        }

        console.warn(
          `[PROVIDER_GATEWAY] ${provider} returned ${classified.status}; retrying in ${delayMs}ms${retryAfterMs !== undefined ? " (Retry-After)" : ""} (attempt ${attempt + 1}/${MAX_RETRIES + 1})`
        );
        await sleep(delayMs);
        continue;
      }

      console.error(
        `[PROVIDER_GATEWAY] ${provider} failed (${classified.category}${classified.status ? `:${classified.status}` : ""}). Moving on.`,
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

interface ProviderCandidate<T> {
  name: string;
  model: string;
  enabled: boolean;
  run: (signal: AbortSignal) => Promise<T>;
}

async function executeProviderChain<T>(
  candidates: ProviderCandidate<T>[],
  modelType: ModelType,
  label: string,
  overrides?: GatewayOverrides
): Promise<{ value: T; provider: string; modelUsed: string }> {
  warnOnceIfNoFallback();

  const budgetMs = overrides?.budgetMs ?? GATEWAY_BUDGET_MS[modelType];
  const minProviderBudgetMs = overrides?.minProviderBudgetMs ?? MIN_PROVIDER_BUDGET_MS;
  const deadline = Date.now() + budgetMs;

  const enabled = candidates.filter((c) => c.enabled);
  const failures: ProviderGatewayError[] = [];
  const skippedProviders: string[] = [];
  let deadlineExceeded = false;

  for (let idx = 0; idx < enabled.length; idx++) {
    const candidate = enabled[idx];
    const remaining = deadline - Date.now();

    if (idx > 0 && remaining < minProviderBudgetMs) {
      deadlineExceeded = true;
      skippedProviders.push(...enabled.slice(idx).map((c) => c.name));
      console.warn(
        `[PROVIDER_GATEWAY] Remaining budget (${Math.max(0, remaining)}ms) below ${minProviderBudgetMs}ms floor; skipping ${enabled.slice(idx).map((c) => c.name).join(", ")}.`
      );
      break;
    }

    if (remaining <= 0) {
      deadlineExceeded = true;
      skippedProviders.push(...enabled.slice(idx).map((c) => c.name));
      break;
    }

    const res = await runWithRetryAndTimeout(
      candidate.name,
      modelType,
      deadline,
      candidate.run,
      overrides
    );

    if (res.ok) {
      return { value: res.value, provider: candidate.name, modelUsed: candidate.model };
    }

    failures.push(res.error);
    if (res.error.category === "deadline_exceeded") {
      deadlineExceeded = true;
    }
  }

  if (failures.length === 0 && skippedProviders.length === 0) {
    throw new ProviderGatewayError({
      message: `No ${label} AI model provider API keys configured.`,
      category: "all_failed",
      attempts: 0,
      attemptedProviders: [],
    });
  }

  const attemptedProviders = failures
    .map((f) => f.provider)
    .filter((name): name is string => Boolean(name));
  const failureSummary = failures
    .map((f) => `${f.provider}:${f.category}${f.status ? `(${f.status})` : ""}`)
    .join(", ");
  const skippedNote = skippedProviders.length > 0 ? `; skipped due to budget: ${skippedProviders.join(", ")}` : "";
  const totalAttempts = failures.reduce((sum, f) => sum + f.attempts, 0);

  if (deadlineExceeded) {
    throw new ProviderGatewayError({
      message: `${label} gateway deadline exceeded (${budgetMs}ms) [attempted: ${attemptedProviders.join(", ") || "none"} (${failureSummary})${skippedNote}]`,
      category: "deadline_exceeded",
      attempts: totalAttempts,
      attemptedProviders,
      cause: failures[failures.length - 1],
    });
  }

  throw new ProviderGatewayError({
    message: `All ${label} model providers failed [attempted: ${attemptedProviders.join(", ")} (${failureSummary})]`,
    category: "all_failed",
    attempts: totalAttempts,
    attemptedProviders,
    cause: failures[failures.length - 1],
  });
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
    throw new HttpStatusError(provider, response.status, errorText, response.headers);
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
 * Resilient completion generator with deadline budget, Retry-After backoff, and provider fallback.
 */
export async function getChatCompletion(
  options: {
    messages: Message[];
    temperature?: number;
    modelType: ModelType;
    responseFormat?: "json_object";
  } & GatewayOverrides
): Promise<{ content: string; provider: string; modelUsed: string }> {
  const temperature = options.temperature ?? 0.7;
  const isJson = options.responseFormat === "json_object";

  const groqModel = options.modelType === "PRIMARY" ? MODELS.GROQ.PRIMARY : MODELS.GROQ.FAST;
  const geminiModel = options.modelType === "PRIMARY" ? MODELS.GEMINI.PRIMARY : MODELS.GEMINI.FAST;
  const openaiModel = options.modelType === "PRIMARY" ? MODELS.OPENAI.PRIMARY : MODELS.OPENAI.FAST;

  const { value, provider, modelUsed } = await executeProviderChain<string>(
    [
      {
        name: "Groq",
        model: groqModel,
        enabled: Boolean(process.env.GROQ_API_KEY),
        run: async (signal) => {
          const completion = await getGroqClient().chat.completions.create(
            {
              model: groqModel,
              messages: options.messages,
              temperature,
              response_format: isJson ? { type: "json_object" } : undefined,
            },
            { signal }
          );
          return completion.choices[0]?.message?.content || "";
        },
      },
      {
        name: "Gemini",
        model: geminiModel,
        enabled: Boolean(process.env.GEMINI_API_KEY),
        run: async (signal) => {
          const response = await postJsonOrThrow(
            "Gemini",
            `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`,
            { "x-goog-api-key": process.env.GEMINI_API_KEY! },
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
      },
      {
        name: "OpenAI",
        model: openaiModel,
        enabled: Boolean(process.env.OPENAI_API_KEY),
        run: async (signal) => {
          const response = await postJsonOrThrow(
            "OpenAI",
            "https://api.openai.com/v1/chat/completions",
            { Authorization: `Bearer ${process.env.OPENAI_API_KEY!}` },
            {
              model: openaiModel,
              messages: options.messages,
              temperature,
              response_format: isJson ? { type: "json_object" } : undefined,
            },
            signal
          );
          const data = await response.json();
          return data.choices?.[0]?.message?.content || "";
        },
      },
    ],
    options.modelType,
    "chat",
    options
  );

  return { content: value, provider, modelUsed };
}

/**
 * Resilient streaming completion generator with deadline budget, Retry-After backoff, and provider fallback.
 */
export async function getStreamCompletion(
  options: {
    messages: Message[];
    temperature?: number;
    modelType: ModelType;
  } & GatewayOverrides
): Promise<{ stream: ReadableStream; provider: string; modelUsed: string }> {
  const temperature = options.temperature ?? 0.7;

  const groqModel = options.modelType === "PRIMARY" ? MODELS.GROQ.PRIMARY : MODELS.GROQ.FAST;
  const geminiModel = options.modelType === "PRIMARY" ? MODELS.GEMINI.PRIMARY : MODELS.GEMINI.FAST;
  const openaiModel = options.modelType === "PRIMARY" ? MODELS.OPENAI.PRIMARY : MODELS.OPENAI.FAST;

  const { value, provider, modelUsed } = await executeProviderChain<ReadableStream>(
    [
      {
        name: "Groq",
        model: groqModel,
        enabled: Boolean(process.env.GROQ_API_KEY),
        run: async (signal) => {
          const chatCompletion = await getGroqClient().chat.completions.create(
            {
              model: groqModel,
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
      },
      {
        name: "Gemini",
        model: geminiModel,
        enabled: Boolean(process.env.GEMINI_API_KEY),
        run: async (signal) => {
          const response = await postJsonOrThrow(
            "Gemini",
            `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:streamGenerateContent?alt=sse`,
            { "x-goog-api-key": process.env.GEMINI_API_KEY! },
            {
              contents: buildGeminiContents(options.messages),
              generationConfig: { temperature },
            },
            signal
          );
          if (!response.body) {
            throw new HttpStatusError("Gemini", 502, "Empty streaming response body", response.headers);
          }
          return createSSETextStream(
            response.body,
            (dataJson) => dataJson.candidates?.[0]?.content?.parts?.[0]?.text || ""
          );
        },
      },
      {
        name: "OpenAI",
        model: openaiModel,
        enabled: Boolean(process.env.OPENAI_API_KEY),
        run: async (signal) => {
          const response = await postJsonOrThrow(
            "OpenAI",
            "https://api.openai.com/v1/chat/completions",
            { Authorization: `Bearer ${process.env.OPENAI_API_KEY!}` },
            {
              model: openaiModel,
              messages: options.messages,
              temperature,
              stream: true,
            },
            signal
          );
          if (!response.body) {
            throw new HttpStatusError("OpenAI", 502, "Empty streaming response body", response.headers);
          }
          return createSSETextStream(
            response.body,
            (dataJson) => dataJson.choices?.[0]?.delta?.content || ""
          );
        },
      },
    ],
    options.modelType,
    "streaming",
    options
  );

  return { stream: value, provider, modelUsed };
}
