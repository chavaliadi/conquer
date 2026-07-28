import Groq from "groq-sdk";

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export type ModelType = "PRIMARY" | "FAST";

// Initialize Groq client
const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

// Named, overridable model constants
export const PRIMARY_MODEL = process.env.GROQ_PRIMARY_MODEL || "openai/gpt-oss-120b";
export const FAST_TASK_MODEL = process.env.GROQ_FAST_MODEL || "llama-3.1-8b-instant";

// Helper to determine active models
const MODELS = {
  GROQ: {
    PRIMARY: PRIMARY_MODEL,
    FAST: FAST_TASK_MODEL,
  },
  GEMINI: {
    PRIMARY: "gemini-2.5-flash", // Default fallback
    FAST: "gemini-2.5-flash",
  },
  OPENAI: {
    PRIMARY: "gpt-4o",
    FAST: "gpt-4o-mini",
  }
};

/**
 * Resilient completion generator with automatic provider fallback.
 */
export async function getChatCompletion(options: {
  messages: Message[];
  temperature?: number;
  modelType: ModelType;
  responseFormat?: "json_object";
}): Promise<{ content: string; provider: string; modelUsed: string }> {
  const temperature = options.temperature ?? 0.7;
  const isJson = options.responseFormat === "json_object";

  // Try Groq first
  if (process.env.GROQ_API_KEY) {
    try {
      const model = options.modelType === "PRIMARY" ? MODELS.GROQ.PRIMARY : MODELS.GROQ.FAST;
      const completion = await groq.chat.completions.create({
        model,
        messages: options.messages,
        temperature,
        response_format: isJson ? { type: "json_object" } : undefined,
      });

      const content = completion.choices[0]?.message?.content || "";
      return { content, provider: "Groq", modelUsed: model };
    } catch (error) {
      console.error("[PROVIDER_GATEWAY] Groq call failed. Attempting fallback.", error);
    }
  }

  // Fallback to Gemini if key is available
  if (process.env.GEMINI_API_KEY) {
    try {
      const model = options.modelType === "PRIMARY" ? MODELS.GEMINI.PRIMARY : MODELS.GEMINI.FAST;
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: options.messages.map((m) => ({
              role: m.role === "assistant" ? "model" : m.role === "system" ? "user" : m.role,
              parts: [{ text: m.content }],
            })),
            generationConfig: {
              temperature,
              responseMimeType: isJson ? "application/json" : "text/plain",
            },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const content = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
        return { content, provider: "Gemini", modelUsed: model };
      } else {
        const errorText = await response.text();
        console.error("[PROVIDER_GATEWAY] Gemini fallback failed status:", response.status, errorText);
      }
    } catch (error) {
      console.error("[PROVIDER_GATEWAY] Gemini fallback failed.", error);
    }
  }

  // Fallback to OpenAI if key is available
  if (process.env.OPENAI_API_KEY) {
    try {
      const model = options.modelType === "PRIMARY" ? MODELS.OPENAI.PRIMARY : MODELS.OPENAI.FAST;
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages: options.messages,
          temperature,
          response_format: isJson ? { type: "json_object" } : undefined,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content || "";
        return { content, provider: "OpenAI", modelUsed: model };
      }
    } catch (error) {
      console.error("[PROVIDER_GATEWAY] OpenAI fallback failed.", error);
    }
  }

  throw new Error("All model providers failed or no API keys configured.");
}

/**
 * Resilient streaming completion generator with automatic provider fallback.
 */
export async function getStreamCompletion(options: {
  messages: Message[];
  temperature?: number;
  modelType: ModelType;
}): Promise<{ stream: ReadableStream; provider: string; modelUsed: string }> {
  const temperature = options.temperature ?? 0.7;

  // Try Groq first
  if (process.env.GROQ_API_KEY) {
    try {
      const model = options.modelType === "PRIMARY" ? MODELS.GROQ.PRIMARY : MODELS.GROQ.FAST;
      const chatCompletion = await groq.chat.completions.create({
        model,
        messages: options.messages,
        temperature,
        stream: true,
      });

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of chatCompletion) {
              const text = chunk.choices[0]?.delta?.content || "";
              controller.enqueue(encoder.encode(text));
            }
          } catch (err) {
            controller.error(err);
          } finally {
            controller.close();
          }
        },
      });

      return { stream, provider: "Groq", modelUsed: model };
    } catch (error) {
      console.error("[PROVIDER_GATEWAY] Groq streaming failed. Attempting fallback.", error);
    }
  }

  // Fallback to Gemini Server-Sent Events (SSE) stream if key is available
  if (process.env.GEMINI_API_KEY) {
    try {
      const model = options.modelType === "PRIMARY" ? MODELS.GEMINI.PRIMARY : MODELS.GEMINI.FAST;
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: options.messages.map((m) => ({
              role: m.role === "assistant" ? "model" : m.role === "system" ? "user" : m.role,
              parts: [{ text: m.content }],
            })),
            generationConfig: { temperature },
          }),
        }
      );

      if (response.ok && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const encoder = new TextEncoder();

        const stream = new ReadableStream({
          async start(controller) {
            let buffer = "";
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split("\n");
                buffer = lines.pop() || "";

                for (const line of lines) {
                  if (line.startsWith("data: ")) {
                    try {
                      const dataJson = JSON.parse(line.substring(6));
                      const text = dataJson.candidates?.[0]?.content?.parts?.[0]?.text || "";
                      if (text) {
                        controller.enqueue(encoder.encode(text));
                      }
                    } catch (e) {
                      // Non-critical parsing issues
                    }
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

        return { stream, provider: "Gemini", modelUsed: model };
      }
    } catch (error) {
      console.error("[PROVIDER_GATEWAY] Gemini streaming fallback failed.", error);
    }
  }

  throw new Error("All streaming model providers failed or no API keys configured.");
}

/**
 * Resilient embedding generator. Falls back to Gemini/OpenAI if Groq fails or is not configured.
 */
export async function getEmbedding(text: string): Promise<number[]> {
  // Try Groq first
  if (process.env.GROQ_API_KEY) {
    try {
      const completion = await groq.embeddings.create({
        model: "nomic-embed-text-v1.5",
        input: text,
      });
      const embedding = completion.data[0]?.embedding;
      if (embedding && Array.isArray(embedding)) return embedding;
    } catch (error) {
      console.error("[PROVIDER_GATEWAY] Groq embedding failed. Attempting fallback.", error);
    }
  }

  // Try Gemini fallback
  if (process.env.GEMINI_API_KEY) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "models/text-embedding-004",
            content: { parts: [{ text }] },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const embedding = data.embedding?.values;
        if (embedding) return embedding;
      }
    } catch (error) {
      console.error("[PROVIDER_GATEWAY] Gemini embedding fallback failed.", error);
    }
  }

  // Try OpenAI fallback
  if (process.env.OPENAI_API_KEY) {
    try {
      const response = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: "text-embedding-3-small",
          input: text,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const embedding = data.data?.[0]?.embedding;
        if (embedding) return embedding;
      }
    } catch (error) {
      console.error("[PROVIDER_GATEWAY] OpenAI embedding fallback failed.", error);
    }
  }

  throw new Error("Failed to generate embedding with any configured provider.");
}
