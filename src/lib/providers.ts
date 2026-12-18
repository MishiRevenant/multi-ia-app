import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { AIProvider, Message, MessageStatus } from '@/types/chat';

export const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
export const GEMINI_FALLBACK_MODEL = 'gemini-2.5-flash-lite';
export const OPENROUTER_MODEL_1 = 'openrouter/free';
export const OPENROUTER_MODEL_2 = 'google/gemma-4-31b-it:free';

export interface ProviderResponse {
  provider: AIProvider;
  model_name: string;
  content: string;
  latency_ms: number;
  status: MessageStatus;
}

const PROVIDER_TIMEOUT_MS = 25_000;
const GEMINI_PRIMARY_TIMEOUT_MS = 12_000;
const MAX_HISTORY_MESSAGES = 20;
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return `Request timed out after ${PROVIDER_TIMEOUT_MS / 1000}s`;
    }
    return error.message;
  }
  return String(error);
}

function getProviderHistory(history: Message[], provider: AIProvider): Message[] {
  return history
    .filter(
      (msg) =>
        msg.role === 'user' ||
        (msg.role === 'assistant' &&
          msg.provider === provider &&
          msg.status === 'ok')
    )
    .slice(-MAX_HISTORY_MESSAGES);
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`Request timed out after ${ms / 1000}s`));
    }, ms);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

export async function callGemini(
  history: Message[],
  prompt: string
): Promise<ProviderResponse> {
  const startTime = Date.now();
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return {
      provider: 'google',
      model_name: GEMINI_PRIMARY_MODEL,
      content: 'Missing GEMINI_API_KEY environment variable',
      latency_ms: Date.now() - startTime,
      status: 'error',
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  const providerHistory = getProviderHistory(history, 'google');
  const contents = [
    ...providerHistory.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    { role: 'user', parts: [{ text: prompt }] },
  ];

  const modelsToTry = [
    {
      model: GEMINI_PRIMARY_MODEL,
      timeoutMs: GEMINI_PRIMARY_TIMEOUT_MS,
      config: {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    },
    {
      model: GEMINI_FALLBACK_MODEL,
      timeoutMs: PROVIDER_TIMEOUT_MS,
      config: undefined,
    },
  ];
  let lastError: unknown;
  let lastModel = GEMINI_PRIMARY_MODEL;

  for (const attempt of modelsToTry) {
    const remainingMs = Math.min(
      attempt.timeoutMs,
      PROVIDER_TIMEOUT_MS - (Date.now() - startTime)
    );
    if (remainingMs <= 0) {
      lastError = new Error(
        `Request timed out after ${PROVIDER_TIMEOUT_MS / 1000}s`
      );
      break;
    }

    lastModel = attempt.model;
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents,
          ...(attempt.config ? { config: attempt.config } : {}),
        }),
        remainingMs
      );

      const text = response.text?.trim();
      if (!text) {
        throw new Error(`Empty response received from ${attempt.model}`);
      }

      return {
        provider: 'google',
        model_name: attempt.model,
        content: text,
        latency_ms: Date.now() - startTime,
        status: 'ok',
      };
    } catch (error) {
      lastError = error;
    }
  }

  return {
    provider: 'google',
    model_name: lastModel,
    content: getErrorMessage(lastError),
    latency_ms: Date.now() - startTime,
    status: 'error',
  };
}

export async function callOpenRouter(
  providerTag: Extract<AIProvider, 'openrouter_1' | 'openrouter_2'>,
  modelId: string,
  history: Message[],
  prompt: string
): Promise<ProviderResponse> {
  const startTime = Date.now();
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    return {
      provider: providerTag,
      model_name: modelId,
      content: 'Missing OPENROUTER_API_KEY environment variable',
      latency_ms: Date.now() - startTime,
      status: 'error',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);

  try {
    const providerHistory = getProviderHistory(history, providerTag);
    const messages = [
      ...providerHistory.map((msg) => ({
        role: msg.role,
        content: msg.content,
      })),
      { role: 'user' as const, content: prompt },
    ];

    const response = await fetch(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
        'X-Title': 'Multi-IA Chat',
      },
      body: JSON.stringify({
        model: modelId,
        messages,
      }),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let data: {
      model?: string;
      choices?: Array<{ message?: { content?: string | null } }>;
      error?: { message?: string } | string;
    } | null = null;

    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    if (!response.ok) {
      const apiError =
        typeof data?.error === 'string'
          ? data.error
          : data?.error?.message || rawText || response.statusText;
      throw new Error(`HTTP ${response.status}: ${apiError}`);
    }

    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error(`Empty response received from ${modelId}`);
    }

    return {
      provider: providerTag,
      model_name: data?.model || modelId,
      content,
      latency_ms: Date.now() - startTime,
      status: 'ok',
    };
  } catch (error) {
    return {
      provider: providerTag,
      model_name: modelId,
      content: getErrorMessage(error),
      latency_ms: Date.now() - startTime,
      status: 'error',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
