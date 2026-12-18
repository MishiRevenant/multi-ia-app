import { NextResponse } from 'next/server';
import {
  OPENROUTER_MODEL_1,
  OPENROUTER_MODEL_2,
  callGemini,
  callOpenRouter,
  type ProviderResponse,
} from '@/lib/providers';
import { supabase } from '@/lib/supabase';
import type { AIProvider, Message } from '@/types/chat';

export const maxDuration = 60;

const VALID_PROVIDERS: ReadonlySet<AIProvider> = new Set([
  'google',
  'openrouter_1',
  'openrouter_2',
]);

interface RetryRequestBody {
  messageId?: string;
  conversationId?: string;
  provider?: AIProvider;
}

function callSingleProvider(
  provider: AIProvider,
  history: Message[],
  prompt: string
): Promise<ProviderResponse> {
  switch (provider) {
    case 'google':
      return callGemini(history, prompt);
    case 'openrouter_1':
      return callOpenRouter('openrouter_1', OPENROUTER_MODEL_1, history, prompt);
    case 'openrouter_2':
      return callOpenRouter('openrouter_2', OPENROUTER_MODEL_2, history, prompt);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RetryRequestBody;
    const messageId =
      typeof body.messageId === 'string' ? body.messageId.trim() : '';
    const conversationId =
      typeof body.conversationId === 'string' ? body.conversationId.trim() : '';
    const provider = body.provider;

    if (!messageId || !conversationId || !provider || !VALID_PROVIDERS.has(provider)) {
      return NextResponse.json(
        {
          error:
            'Valid "messageId", "conversationId", and "provider" (google | openrouter_1 | openrouter_2) are required.',
        },
        { status: 400 }
      );
    }

    const { data: rows, error: fetchError } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (fetchError) {
      return NextResponse.json(
        { error: `Failed to load conversation messages: ${fetchError.message}` },
        { status: 500 }
      );
    }

    const allMessages = (rows ?? []) as Message[];
    const targetIndex = allMessages.findIndex((msg) => msg.id === messageId);

    if (targetIndex === -1) {
      return NextResponse.json(
        { error: 'Target message not found in conversation.' },
        { status: 404 }
      );
    }

    let promptIndex = -1;
    for (let i = targetIndex - 1; i >= 0; i--) {
      if (allMessages[i].role === 'user') {
        promptIndex = i;
        break;
      }
    }

    if (promptIndex === -1) {
      return NextResponse.json(
        { error: 'No preceding user prompt found to retry.' },
        { status: 400 }
      );
    }

    const promptMessage = allMessages[promptIndex];
    const historyBeforePrompt = allMessages.slice(0, promptIndex);

    const result = await callSingleProvider(
      provider,
      historyBeforePrompt,
      promptMessage.content
    );

    const { data: updatedMessage, error: updateError } = await supabase
      .from('messages')
      .update({
        content: result.content,
        model_name: result.model_name,
        latency_ms: result.latency_ms,
        status: result.status,
      })
      .eq('id', messageId)
      .eq('conversation_id', conversationId)
      .select('*')
      .single();

    if (updateError || !updatedMessage) {
      return NextResponse.json(
        {
          error: `Failed to update message: ${updateError?.message ?? 'Unknown error'}`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      message: updatedMessage as Message,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

