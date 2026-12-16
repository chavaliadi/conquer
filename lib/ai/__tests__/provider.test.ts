import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  ProviderGatewayError,
  getChatCompletion,
  parseRetryAfterMs,
} from "@/lib/ai/provider";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("parseRetryAfterMs", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("parses numeric seconds (integer and fractional)", () => {
    expect(parseRetryAfterMs(new Headers({ "retry-after": "2" }))).toBe(2000);
    expect(parseRetryAfterMs(new Headers({ "retry-after": "1.5" }))).toBe(1500);
  });

  it("parses HTTP-date relative to current clock and clamps past dates to 0", () => {
    expect(
      parseRetryAfterMs(new Headers({ "retry-after": "Thu, 01 Jan 2026 00:00:05 GMT" }))
    ).toBe(5000);
    expect(
      parseRetryAfterMs(new Headers({ "retry-after": "Wed, 31 Dec 2025 23:59:50 GMT" }))
    ).toBe(0);
  });

  it("returns undefined for absent or malformed headers", () => {
    expect(parseRetryAfterMs(undefined)).toBeUndefined();
    expect(parseRetryAfterMs(new Headers())).toBeUndefined();
    expect(parseRetryAfterMs(new Headers({ "retry-after": "not-a-valid-value" }))).toBeUndefined();
  });
});

describe("Provider gateway deadline budget and error handling", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.GROQ_API_KEY = "test-groq-key";
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
  });

  it("throws deadline_exceeded when every attempt aborts past the gateway budget", async () => {
    globalThis.fetch = vi.fn((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("The operation was aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    }) as typeof fetch;

    const started = Date.now();
    await expect(
      getChatCompletion({
        modelType: "PRIMARY",
        messages: [{ role: "user", content: "hi" }],
        budgetMs: 80,
        serverErrorBaseDelayMs: 5,
      })
    ).rejects.toMatchObject({
      name: "ProviderGatewayError",
      category: "deadline_exceeded",
    });

    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("skips secondary provider when remaining budget falls below minProviderBudgetMs", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    let calls = 0;
    const urls: string[] = [];

    globalThis.fetch = vi.fn(async (input) => {
      calls += 1;
      urls.push(String(input));
      if (calls === 1) {
        await new Promise((r) => setTimeout(r, 75));
      }
      return jsonResponse({ error: { message: "server error" } }, 500);
    }) as typeof fetch;

    await expect(
      getChatCompletion({
        modelType: "PRIMARY",
        messages: [{ role: "user", content: "hi" }],
        budgetMs: 100,
        minProviderBudgetMs: 60,
        serverErrorBaseDelayMs: 5,
      })
    ).rejects.toMatchObject({
      category: "deadline_exceeded",
      attemptedProviders: ["Groq"],
    });

    expect(urls.every((u) => u.includes("groq.com"))).toBe(true);
  });

  it("retries 429 using Retry-After delay when within budget", async () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse({ error: { message: "rate limited" } }, 429, {
          "retry-after": "0.08",
        });
      }
      return jsonResponse({
        id: "chatcmpl-1",
        object: "chat.completion",
        created: 0,
        model: "mock",
        choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
      });
    }) as typeof fetch;

    const started = Date.now();
    const res = await getChatCompletion({
      modelType: "FAST",
      messages: [{ role: "user", content: "hi" }],
      budgetMs: 2000,
      rateLimitBaseDelayMs: 10,
    });

    expect(res.content).toBe("ok");
    expect(calls).toBe(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(65);
  });

  it("does not retry when 429 Retry-After exceeds remaining deadline budget", async () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      return jsonResponse({ error: { message: "rate limited" } }, 429, {
        "retry-after": "120",
      });
    }) as typeof fetch;

    const started = Date.now();
    await expect(
      getChatCompletion({
        modelType: "PRIMARY",
        messages: [{ role: "user", content: "hi" }],
        budgetMs: 500,
      })
    ).rejects.toMatchObject({
      category: "all_failed",
      attemptedProviders: ["Groq"],
    });

    expect(calls).toBe(1);
    expect(Date.now() - started).toBeLessThan(300);
  });

  it("fails immediately on 401 without retrying or falling back", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    let calls = 0;

    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      return jsonResponse({ error: { message: "unauthorized" } }, 401);
    }) as typeof fetch;

    await expect(
      getChatCompletion({
        modelType: "FAST",
        messages: [{ role: "user", content: "hi" }],
        budgetMs: 1000,
      })
    ).rejects.toMatchObject({
      name: "ProviderGatewayError",
      category: "auth",
      provider: "Groq",
      status: 401,
    });

    expect(calls).toBe(1);
  });

  it("falls back through Gemini and OpenAI when all three fail with 5xx", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.OPENAI_API_KEY = "test-openai-key";

    globalThis.fetch = vi.fn(async () => {
      return jsonResponse({ error: { message: "upstream unavailable" } }, 502);
    }) as typeof fetch;

    let caught: unknown;
    try {
      await getChatCompletion({
        modelType: "FAST",
        messages: [{ role: "user", content: "hi" }],
        budgetMs: 5000,
        serverErrorBaseDelayMs: 1,
      });
    } catch (e) {
      caught = e;
    }

    expect(caught).toBeInstanceOf(ProviderGatewayError);
    expect((caught as ProviderGatewayError).category).toBe("all_failed");
    expect((caught as ProviderGatewayError).attemptedProviders).toEqual([
      "Groq",
      "Gemini",
      "OpenAI",
    ]);
  });
});
