import { NextResponse } from 'next/server';
import {
  OPENROUTER_MODEL_1,
  OPENROUTER_MODEL_2,
  callGemini,
  callOpenRouter,
  type ProviderResponse,
} from '@/lib/providers';
import { supabase } from '@/lib/supabase';
import type { Message } from '@/types/chat';

export const maxDuration = 60;

interface ChatRequestBody {
  conversationId?: string;
  prompt?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ChatRequestBody;
    const trimmedPrompt =
      typeof body.prompt === 'string' ? body.prompt.trim() : '';

    if (!trimmedPrompt) {
      return NextResponse.json(
        { error: 'The "prompt" field is required and must be a non-empty string.' },
        { status: 400 }
      );
    }

    let conversationId =
      typeof body.conversationId === 'string' && body.conversationId.trim()
        ? body.conversationId.trim()
        : undefined;

    let history: Message[] = [];

    if (!conversationId) {
      const title = trimmedPrompt.slice(0, 50);
      const { data: conversation, error: convError } = await supabase
        .from('conversations')
        .insert({ title })
        .select('id')
        .single();

      if (convError || !conversation) {
        return NextResponse.json(
          {
            error: `Failed to create conversation: ${convError?.message ?? 'Unknown error'}`,
          },
          { status: 500 }
        );
      }

      conversationId = conversation.id as string;
    } else {
      const { data: existingMessages, error: historyError } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });

      if (historyError) {
        return NextResponse.json(
          {
            error: `Failed to load conversation history: ${historyError.message}`,
          },
          { status: 500 }
        );
      }

      history = (existingMessages ?? []) as Message[];
    }

    const { data: userMessage, error: userMsgError } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        role: 'user',
        provider: null,
        model_name: null,
        content: trimmedPrompt,
        latency_ms: null,
        status: 'ok',
      })
      .select('*')
      .single();

    if (userMsgError || !userMessage) {
      return NextResponse.json(
        {
          error: `Failed to save user message: ${userMsgError?.message ?? 'Unknown error'}`,
        },
        { status: 500 }
      );
    }

    const runAndPersist = async (
      providerPromise: Promise<ProviderResponse>
    ): Promise<Message> => {
      const result = await providerPromise;

      const { data: savedMessage, error: saveError } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversationId,
          role: 'assistant',
          provider: result.provider,
          model_name: result.model_name,
          content: result.content,
          latency_ms: result.latency_ms,
          status: result.status,
        })
        .select('*')
        .single();

      if (saveError || !savedMessage) {
        throw new Error(
          `Failed to save ${result.provider} response: ${saveError?.message ?? 'Unknown error'}`
        );
      }

      return savedMessage as Message;
    };

    const settledResults = await Promise.allSettled([
      runAndPersist(callGemini(history, trimmedPrompt)),
      runAndPersist(
        callOpenRouter('openrouter_1', OPENROUTER_MODEL_1, history, trimmedPrompt)
      ),
      runAndPersist(
        callOpenRouter('openrouter_2', OPENROUTER_MODEL_2, history, trimmedPrompt)
      ),
    ]);

    const responses: Message[] = settledResults.map((settled, index) => {
      if (settled.status === 'fulfilled') {
        return settled.value;
      }

      const fallbackProviders = ['google', 'openrouter_1', 'openrouter_2'] as const;
      return {
        id: '',
        conversation_id: conversationId,
        role: 'assistant',
        provider: fallbackProviders[index],
        model_name: null,
        content:
          settled.reason instanceof Error
            ? settled.reason.message
            : String(settled.reason),
        latency_ms: null,
        status: 'error',
        created_at: new Date().toISOString(),
      };
    });

    return NextResponse.json({
      conversationId,
      userMessage: userMessage as Message,
      responses,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
