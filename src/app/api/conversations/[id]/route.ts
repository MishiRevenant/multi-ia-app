import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import type { Conversation, Message } from '@/types/chat';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;

    const { data: conversation, error: convError } = await supabase
      .from('conversations')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (convError) {
      return NextResponse.json(
        { error: `Failed to fetch conversation: ${convError.message}` },
        { status: 500 }
      );
    }

    if (!conversation) {
      return NextResponse.json(
        { error: 'Conversation not found' },
        { status: 404 }
      );
    }

    const { data: messages, error: msgError } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', id)
      .order('created_at', { ascending: true });

    if (msgError) {
      return NextResponse.json(
        { error: `Failed to fetch messages: ${msgError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      conversation: conversation as Conversation,
      messages: (messages ?? []) as Message[],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

interface UpdateConversationBody {
  title?: string;
  project_id?: string | null;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as UpdateConversationBody;

    const updates: Partial<Pick<Conversation, 'title' | 'project_id'>> = {};

    if ('title' in body) {
      const trimmedTitle = typeof body.title === 'string' ? body.title.trim() : '';
      if (!trimmedTitle) {
        return NextResponse.json(
          { error: 'The "title" field must be a non-empty string.' },
          { status: 400 }
        );
      }
      updates.title = trimmedTitle;
    }

    if ('project_id' in body) {
      if (body.project_id === null || body.project_id === '') {
        updates.project_id = null;
      } else if (typeof body.project_id === 'string') {
        const trimmedProjectId = body.project_id.trim();
        updates.project_id = trimmedProjectId || null;
      } else {
        return NextResponse.json(
          { error: 'The "project_id" field must be a string or null.' },
          { status: 400 }
        );
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: 'No valid fields provided to update.' },
        { status: 400 }
      );
    }

    const { data: conversation, error } = await supabase
      .from('conversations')
      .update(updates)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: `Failed to update conversation: ${error.message}` },
        { status: 500 }
      );
    }

    if (!conversation) {
      return NextResponse.json(
        { error: 'Conversation not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      conversation: conversation as Conversation,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;

    const { error: msgError } = await supabase
      .from('messages')
      .delete()
      .eq('conversation_id', id);

    if (msgError) {
      return NextResponse.json(
        { error: `Failed to delete conversation messages: ${msgError.message}` },
        { status: 500 }
      );
    }

    const { error: convError } = await supabase
      .from('conversations')
      .delete()
      .eq('id', id);

    if (convError) {
      return NextResponse.json(
        { error: `Failed to delete conversation: ${convError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

