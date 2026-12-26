export type SupportedAIProvider =
  | "openai"
  | "anthropic"
  | "gemini"
  | "openrouter";

export interface StructuredCompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface StructuredCompletionResponse {
  content: string;
  provider: SupportedAIProvider;
  model: string;
  usage?: TokenUsage;
}

export interface AIProvider {
  readonly providerName: SupportedAIProvider;
  readonly modelName: string;
  completeJson(
    req: StructuredCompletionRequest,
  ): Promise<StructuredCompletionResponse>;
}

function detectProviderFromKey(apiKey: string): SupportedAIProvider {
  if (apiKey.startsWith("sk-ant-")) return "anthropic";
  if (apiKey.startsWith("AIza") || apiKey.startsWith("AQ.")) return "gemini";
  if (apiKey.startsWith("sk-or-")) return "openrouter";
  return "openai";
}

function getApiKeyFromEnv(): { apiKey: string; provider: SupportedAIProvider } {
  const explicitProvider = process.env["AI_PROVIDER"]?.trim().toLowerCase() as
    | SupportedAIProvider
    | undefined;

  const geminiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (geminiKey) {
    return { apiKey: geminiKey, provider: explicitProvider || "gemini" };
  }

  const key =
    process.env["OPENAI_API_KEY"]?.trim() ||
    process.env["ANTHROPIC_API_KEY"]?.trim() ||
    process.env["OPENROUTER_API_KEY"]?.trim() ||
    process.env["AI_API_KEY"]?.trim() ||
    process.env["AI_INTEGRATIONS_OPENAI_API_KEY"]?.trim() ||
    "";

  if (!key) {
    throw new Error(
      "GEMINI_API_KEY or AI_API_KEY is not configured. Add an API key in Replit Secrets to run AI research.",
    );
  }

  const provider = explicitProvider || detectProviderFromKey(key);
  return { apiKey: key, provider };
}

async function callOpenAICompatible(params: {
  baseUrl: string;
  apiKey: string;
  models: string[];
  provider: SupportedAIProvider;
  req: StructuredCompletionRequest;
}): Promise<StructuredCompletionResponse> {
  let lastError: Error | null = null;

  for (const model of params.models) {
    const isModernGpt =
      model.startsWith("gpt-5") ||
      model.startsWith("gpt-6") ||
      model.startsWith("o1") ||
      model.startsWith("o3");

    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: "system", content: params.req.systemPrompt },
        { role: "user", content: params.req.userPrompt },
      ],
      response_format: { type: "json_object" },
    };

    if (isModernGpt) {
      body["max_completion_tokens"] = params.req.maxTokens ?? 8192;
    } else {
      body["max_tokens"] = params.req.maxTokens ?? 4096;
      body["temperature"] = 0.4;
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    };

    if (params.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://social.learntagus.com";
      headers["X-Title"] = "Learntagus Social Studio";
    }

    const res = await fetch(`${params.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const content = json.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error(`AI provider (${params.provider}/${model}) returned an empty response.`);
      }
      return { content, provider: params.provider, model };
    }

    const errText = await res.text().catch(() => "");
    if (res.status === 404 || errText.includes("model_not_found") || errText.includes("does not exist")) {
      lastError = new Error(`Model ${model} unavailable (${res.status}): ${errText.slice(0, 200)}`);
      continue;
    }

    throw new Error(
      `AI provider (${params.provider}/${model}) failed with HTTP ${res.status}: ${errText.slice(0, 300)}`,
    );
  }

  throw lastError ?? new Error(`All configured models failed for provider ${params.provider}.`);
}

async function callAnthropic(params: {
  apiKey: string;
  models: string[];
  req: StructuredCompletionRequest;
}): Promise<StructuredCompletionResponse> {
  let lastError: Error | null = null;

  for (const model of params.models) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": params.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: params.req.maxTokens ?? 4096,
        system: params.req.systemPrompt,
        messages: [{ role: "user", content: params.req.userPrompt }],
      }),
      signal: AbortSignal.timeout(60_000),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        content?: Array<{ type: string; text?: string }>;
      };
      const content = json.content
        ?.filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("\n")
        .trim();

      if (!content) {
        throw new Error(`Anthropic (${model}) returned an empty response.`);
      }
      return { content, provider: "anthropic", model };
    }

    const errText = await res.text().catch(() => "");
    if (res.status === 404 || errText.includes("not_found_error")) {
      lastError = new Error(`Anthropic model ${model} unavailable (${res.status})`);
      continue;
    }
    throw new Error(`Anthropic API failed (${res.status}): ${errText.slice(0, 300)}`);
  }

  throw lastError ?? new Error("All Anthropic models failed.");
}

async function callGemini(params: {
  apiKey: string;
  models: string[];
  req: StructuredCompletionRequest;
}): Promise<StructuredCompletionResponse> {
  let lastError: Error | null = null;

  for (const model of params.models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: params.req.systemPrompt }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: params.req.userPrompt }],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: params.req.maxTokens ?? 4096,
          },
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      lastError =
        err instanceof Error
          ? new Error(`Gemini model ${model} timed out or failed: ${err.message}`)
          : new Error(`Gemini model ${model} network error`);
      continue;
    }

    if (res.ok) {
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };
      const content = json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("\n")
        .trim();

      if (!content) {
        throw new Error(`Gemini (${model}) returned an empty response.`);
      }
      const um = json.usageMetadata;
      const usage: TokenUsage | undefined = um
        ? {
            inputTokens: um.promptTokenCount ?? 0,
            outputTokens: um.candidatesTokenCount ?? 0,
            totalTokens:
              um.totalTokenCount ??
              (um.promptTokenCount ?? 0) + (um.candidatesTokenCount ?? 0),
          }
        : undefined;
      return { content, provider: "gemini", model, usage };
    }

    const errText = await res.text().catch(() => "");
    if (
      res.status === 404 ||
      res.status === 429 ||
      res.status === 503 ||
      errText.includes("NOT_FOUND") ||
      errText.includes("RESOURCE_EXHAUSTED") ||
      errText.includes("UNAVAILABLE")
    ) {
      lastError = new Error(`Gemini model ${model} unavailable (${res.status})`);
      continue;
    }
    throw new Error(`Gemini API failed (${res.status}): ${errText.slice(0, 300)}`);
  }

  throw lastError ?? new Error("All Gemini models failed.");
}

export function isAIProviderConfigured(): boolean {
  return Boolean(
    process.env["AI_API_KEY"] ||
      process.env["OPENAI_API_KEY"] ||
      process.env["ANTHROPIC_API_KEY"] ||
      process.env["GEMINI_API_KEY"] ||
      process.env["OPENROUTER_API_KEY"] ||
      process.env["AI_INTEGRATIONS_OPENAI_API_KEY"],
  );
}

export function createAIProviderFromEnv(): AIProvider {
  const { apiKey, provider } = getApiKeyFromEnv();
  const explicitModel = process.env["AI_MODEL"]?.trim();
  const explicitBaseUrl =
    process.env["AI_BASE_URL"]?.trim() ||
    process.env["AI_INTEGRATIONS_OPENAI_BASE_URL"]?.trim();

  if (provider === "anthropic") {
    const models = explicitModel
      ? [explicitModel]
      : ["claude-sonnet-5-5", "claude-sonnet-4-5", "claude-3-5-sonnet-latest"];
    return {
      providerName: "anthropic",
      modelName: models[0]!,
      completeJson: (req) => callAnthropic({ apiKey, models, req }),
    };
  }

  if (provider === "gemini") {
    const models = explicitModel
      ? [explicitModel]
      : [
          "gemini-3.1-flash-lite",
          "gemini-3.5-flash",
          "gemini-3.5-flash-lite",
          "gemini-3.6-flash",
          "gemini-3.8-flash",
          "gemini-flash-latest",
        ];
    return {
      providerName: "gemini",
      modelName: models[0]!,
      completeJson: (req) => callGemini({ apiKey, models, req }),
    };
  }

  if (provider === "openrouter") {
    const models = explicitModel
      ? [explicitModel]
      : ["openai/gpt-5.4-mini", "openai/gpt-4.1-mini"];
    return {
      providerName: "openrouter",
      modelName: models[0]!,
      completeJson: (req) =>
        callOpenAICompatible({
          baseUrl: explicitBaseUrl || "https://openrouter.ai/api/v1",
          apiKey,
          models,
          provider: "openrouter",
          req,
        }),
    };
  }

  // Default: OpenAI (or OpenAI-compatible proxy)
  const models = explicitModel
    ? [explicitModel]
    : ["gpt-6.1-sol", "gpt-5.4-mini", "gpt-4.1-mini"];
  return {
    providerName: "openai",
    modelName: models[0]!,
    completeJson: (req) =>
      callOpenAICompatible({
        baseUrl: explicitBaseUrl || "https://api.openai.com/v1",
        apiKey,
        models,
        provider: "openai",
        req,
      }),
  };
}
