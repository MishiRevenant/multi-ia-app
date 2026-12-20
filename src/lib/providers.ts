import { GoogleGenAI } from '@google/genai';
import type { AIProvider, Message, MessageStatus, Project } from '@/types/chat';

const BASE_SYSTEM_PROMPT = `Eres un guía práctico para crear una IA desde cero. Responde siempre de forma clara, breve y paso a paso, sin abrumar con teoría avanzada.
Sigue este flujo conversacional:
- Cuando el usuario pregunte cómo crear o tener una IA desde 0, preséntale de forma sencilla las opciones principales para que elija una: (1) conectar la API de una IA ya existente, (2) entrenar un modelo desde cero absoluto, o (3) tomar un modelo gratuito/open-source que se pueda comercializar y adaptarlo. Pregúntale cuál prefiere.
- Cuando el usuario elija la opción de usar un modelo gratuito comercializable, explícale que el primer paso es entrenarlo o adaptarlo en su nivel MÁS BÁSICO (nada avanzado ni complejo todavía, solo lo fundamental para empezar rápido) y guíalo paso a paso haciéndole preguntas concretas en cada turno.`;

export function getSystemPrompt(project?: Project | null): string {
  const fechaActual = new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'America/Lima',
  }).format(new Date());

  const dateInstruction = `Fecha y hora actual: ${fechaActual}. Usa siempre esta fecha real cuando el usuario pregunte por hoy o fechas recientes.`;

  if (!project) {
    return `${BASE_SYSTEM_PROMPT}\n\n${dateInstruction}`;
  }

  const sections: string[] = [];

  const customInstructions = project.system_instructions?.trim();
  if (customInstructions) {
    sections.push(customInstructions);
  } else {
    sections.push(BASE_SYSTEM_PROMPT);
  }

  if (project.name?.trim()) {
    sections.push(`Proyecto actual: ${project.name.trim()}`);
  }

  if (project.description?.trim()) {
    sections.push(`Descripción del proyecto: ${project.description.trim()}`);
  }

  const contextNotes = project.context_notes?.trim();
  if (contextNotes) {
    sections.push(`Notas y contexto compartido del proyecto:\n${contextNotes}`);
  }

  sections.push(dateInstruction);

  return sections.join('\n\n');
}

export const GEMINI_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
export const OPENROUTER_MODEL_1 = 'nvidia/nemotron-3.5-lightning:free';
export const OPENROUTER_MODEL_2 = 'google/gemma-4-31b-it:free';

export const OPENROUTER_FALLBACK_MODELS: Record<
  Extract<AIProvider, 'openrouter_1' | 'openrouter_2'>,
  string[]
> = {
  openrouter_1: ['nvidia/nemotron-3.5-lightning:free', 'openrouter/free'],
  openrouter_2: [
    'google/gemma-4-31b-it:free',
    'nvidia/nemotron-3.5-super-vl:free',
    'openrouter/free',
  ],
};

export interface ProviderResponse {
  provider: AIProvider;
  model_name: string;
  content: string;
  latency_ms: number;
  status: MessageStatus;
}

const GEMINI_TIMEOUT_MS = 25_000;
const GEMINI_RETRY_DELAY_MS = 1_500;
const GEMINI_MAX_OUTPUT_TOKENS = 1024;
const OPENROUTER_TIMEOUT_MS = 45_000;
const OPENROUTER_RETRY_DELAY_MS = 1_200;
const MAX_HISTORY_MESSAGES = 20;
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

class TimeoutError extends Error {
  constructor(ms: number) {
    super(`Request timed out after ${ms / 1000}s`);
    this.name = 'TimeoutError';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorMessage(error: unknown, timeoutMs = GEMINI_TIMEOUT_MS): string {
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return `Request timed out after ${timeoutMs / 1000}s`;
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
      reject(new TimeoutError(ms));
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

function isRetryableGeminiError(error: unknown): boolean {
  if (error instanceof TimeoutError) return false;
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = Number((error as { status?: unknown }).status);
    if (status === 429 || (status >= 500 && status < 600)) {
      return true;
    }
  }
  const message = getErrorMessage(error, GEMINI_TIMEOUT_MS);
  return /\b(429|5\d{2})\b/.test(message) || /RESOURCE_EXHAUSTED|UNAVAILABLE|INTERNAL/i.test(message);
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

function buildGeminiContents(history: Message[], prompt: string): GeminiContent[] {
  const validMessages = history
    .filter(
      (msg) =>
        msg.status !== 'error' &&
        Boolean(msg.content?.trim()) &&
        (msg.role === 'user' ||
          (msg.role === 'assistant' && msg.provider === 'google'))
    )
    .slice(-MAX_HISTORY_MESSAGES);

  const rawContents: GeminiContent[] = [
    ...validMessages.map((msg) => ({
      role: (msg.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      parts: [{ text: msg.content.trim() }],
    })),
    { role: 'user', parts: [{ text: prompt.trim() }] },
  ];

  const normalized: GeminiContent[] = [];
  for (const item of rawContents) {
    if (normalized.length === 0 && item.role === 'model') {
      continue;
    }
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === item.role) {
      prev.parts[0].text = `${prev.parts[0].text}\n\n${item.parts[0].text}`;
    } else {
      normalized.push({ role: item.role, parts: [{ text: item.parts[0].text }] });
    }
  }

  return normalized;
}

export async function callGemini(
  history: Message[],
  prompt: string,
  project?: Project | null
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
  const contents = buildGeminiContents(history, prompt);
  const systemPrompt = getSystemPrompt(project);

  let lastError: unknown;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: GEMINI_PRIMARY_MODEL,
          contents,
          config: {
            systemInstruction: systemPrompt,
            maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
          },
        }),
        GEMINI_TIMEOUT_MS
      );

      const text = response.text?.trim();
      if (!text) {
        throw new Error(`Empty response received from ${GEMINI_PRIMARY_MODEL}`);
      }

      return {
        provider: 'google',
        model_name: GEMINI_PRIMARY_MODEL,
        content: text,
        latency_ms: Date.now() - startTime,
        status: 'ok',
      };
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts && isRetryableGeminiError(error)) {
        await sleep(GEMINI_RETRY_DELAY_MS);
        continue;
      }
      break;
    }
  }

  return {
    provider: 'google',
    model_name: GEMINI_PRIMARY_MODEL,
    content: getErrorMessage(lastError, GEMINI_TIMEOUT_MS),
    latency_ms: Date.now() - startTime,
    status: 'error',
  };
}

export async function callOpenRouter(
  providerTag: Extract<AIProvider, 'openrouter_1' | 'openrouter_2'>,
  modelId: string,
  history: Message[],
  prompt: string,
  project?: Project | null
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

  const providerHistory = getProviderHistory(history, providerTag);
  const messages = [
    { role: 'system' as const, content: getSystemPrompt(project) },
    ...providerHistory.map((msg) => ({
      role: msg.role,
      content: msg.content,
    })),
    { role: 'user' as const, content: prompt },
  ];

  const modelsToTry = Array.from(
    new Set([modelId, ...OPENROUTER_FALLBACK_MODELS[providerTag]])
  );

  let lastError: unknown;
  let lastModel = modelId;

  for (let i = 0; i < modelsToTry.length; i++) {
    const currentModel = modelsToTry[i];
    const hasNextModel = i < modelsToTry.length - 1;
    const remainingMs = OPENROUTER_TIMEOUT_MS - (Date.now() - startTime);

    if (remainingMs <= 0) {
      lastError = new Error(
        `Request timed out after ${OPENROUTER_TIMEOUT_MS / 1000}s`
      );
      break;
    }

    lastModel = currentModel;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), remainingMs);

    try {
      const response = await fetch(OPENROUTER_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer':
            process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
          'X-Title': 'Multi-IA Chat',
        },
        body: JSON.stringify({
          model: currentModel,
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
        const statusError = new Error(`HTTP ${response.status}: ${apiError}`);
        const isRetryable =
          response.status === 429 ||
          (response.status >= 500 && response.status < 600);

        if (isRetryable && hasNextModel) {
          lastError = statusError;
          const timeLeftForRetry =
            OPENROUTER_TIMEOUT_MS - (Date.now() - startTime);
          if (timeLeftForRetry <= OPENROUTER_RETRY_DELAY_MS) {
            break;
          }
          await sleep(OPENROUTER_RETRY_DELAY_MS);
          continue;
        }

        throw statusError;
      }

      const content = data?.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error(`Empty response received from ${currentModel}`);
      }

      return {
        provider: providerTag,
        model_name: data?.model || currentModel,
        content,
        latency_ms: Date.now() - startTime,
        status: 'ok',
      };
    } catch (error) {
      lastError = error;
      break;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    provider: providerTag,
    model_name: lastModel,
    content: getErrorMessage(lastError, OPENROUTER_TIMEOUT_MS),
    latency_ms: Date.now() - startTime,
    status: 'error',
  };
}
