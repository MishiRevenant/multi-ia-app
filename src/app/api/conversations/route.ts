import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import type { Conversation } from '@/types/chat';

export async function GET() {
  try {
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: `Failed to fetch conversations: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      conversations: (data ?? []) as Conversation[],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

