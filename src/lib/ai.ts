// AI 多模型统一接口

export interface AiMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface AiConfig {
  provider: "claude" | "openai" | "kimi";
  apiKey: string;
  model?: string;
  baseUrl?: string;
}

function getConfig(): AiConfig {
  const provider = (process.env.AI_PROVIDER as AiConfig["provider"]) || "kimi";

  const configs: Record<string, Omit<AiConfig, "provider">> = {
    kimi: {
      apiKey: process.env.KIMI_API_KEY || "",
      model: process.env.KIMI_MODEL || "moonshot-v1-8k",
      baseUrl: process.env.KIMI_BASE_URL || "https://api.moonshot.cn/v1/chat/completions",
    },
    openai: {
      apiKey: process.env.OPENAI_API_KEY || "",
      model: process.env.OPENAI_MODEL || "gpt-4o",
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1/chat/completions",
    },
    claude: {
      apiKey: process.env.CLAUDE_API_KEY || "",
      model: process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514",
      baseUrl: "https://api.anthropic.com/v1/messages",
    },
  };

  return { provider, ...configs[provider] };
}

export async function chatWithAi(
  messages: AiMessage[],
  systemPrompt?: string
): Promise<string> {
  const config = getConfig();

  if (config.provider === "claude") {
    return callClaude(config, messages, systemPrompt);
  } else {
    // Kimi 和 OpenAI 使用相同的 OpenAI 兼容格式
    return callOpenAICompatible(config, messages, systemPrompt);
  }
}

async function callClaude(
  config: AiConfig,
  messages: AiMessage[],
  systemPrompt?: string
): Promise<string> {
  const body: Record<string, unknown> = {
    model: config.model,
    max_tokens: 4096,
    messages: messages.filter((m) => m.role !== "system"),
  };
  if (systemPrompt) body.system = systemPrompt;

  const res = await fetch(config.baseUrl!, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });

  const data = await res.json();
  return data.content?.[0]?.text || "AI 无响应";
}

/** OpenAI 兼容格式，适用于 Kimi / OpenAI / 其他兼容服务 */
async function callOpenAICompatible(
  config: AiConfig,
  messages: AiMessage[],
  systemPrompt?: string
): Promise<string> {
  const allMessages = systemPrompt
    ? [{ role: "system" as const, content: systemPrompt }, ...messages]
    : messages;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };
  // Kimi Coding API 需要 Coding Agent User-Agent
  if (config.provider === "kimi") {
    headers["User-Agent"] = "claude-code/1.0";
  }

  const res = await fetch(config.baseUrl!, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.model,
      messages: allMessages,
    }),
  });

  const text = await res.text();
  console.log("[AI Response]", res.status, text);
  try {
    const data = JSON.parse(text);
    return data.choices?.[0]?.message?.content || `AI 无响应: ${text.substring(0, 200)}`;
  } catch {
    return `AI 请求失败 (${res.status}): ${text.substring(0, 200)}`;
  }
}
