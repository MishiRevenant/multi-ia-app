import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import type { Message } from '@/types/chat';

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface UpdateMessageBody {
  is_favorite?: boolean;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;

    let body: UpdateMessageBody = {};
    try {
      const text = await request.text();
      if (text.trim()) {
        body = JSON.parse(text) as UpdateMessageBody;
      }
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    let nextFavorite: boolean;

    if ('is_favorite' in body && body.is_favorite !== undefined) {
      if (typeof body.is_favorite !== 'boolean') {
        return NextResponse.json(
          { error: 'The "is_favorite" field must be a boolean.' },
          { status: 400 }
        );
      }
      nextFavorite = body.is_favorite;
    } else {
      const { data: existing, error: fetchError } = await supabase
        .from('messages')
        .select('id, is_favorite')
        .eq('id', id)
        .maybeSingle();

      if (fetchError) {
        return NextResponse.json(
          { error: `Failed to fetch message: ${fetchError.message}` },
          { status: 500 }
        );
      }

      if (!existing) {
        return NextResponse.json(
          { error: 'Message not found' },
          { status: 404 }
        );
      }

      nextFavorite = !Boolean(existing.is_favorite);
    }

    const { data: updatedMessage, error: updateError } = await supabase
      .from('messages')
      .update({ is_favorite: nextFavorite })
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (updateError) {
      return NextResponse.json(
        { error: `Failed to update message: ${updateError.message}` },
        { status: 500 }
      );
    }

    if (!updatedMessage) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    return NextResponse.json({ message: updatedMessage as Message });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
