import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import type { Project } from '@/types/chat';

interface CreateProjectBody {
  name?: string;
  description?: string | null;
  system_instructions?: string | null;
  context_notes?: string | null;
}

export async function GET() {
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: `Failed to fetch projects: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      projects: (data ?? []) as Project[],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CreateProjectBody;
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    if (!name) {
      return NextResponse.json(
        { error: 'The "name" field is required and must be a non-empty string.' },
        { status: 400 }
      );
    }

    const description =
      typeof body.description === 'string' ? body.description.trim() : '';
    const system_instructions =
      typeof body.system_instructions === 'string'
        ? body.system_instructions.trim()
        : '';
    const context_notes =
      typeof body.context_notes === 'string' ? body.context_notes.trim() : '';

    const { data, error } = await supabase
      .from('projects')
      .insert({
        name,
        description,
        system_instructions,
        context_notes,
      })
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json(
        {
          error: `Failed to create project: ${error?.message ?? 'Unknown error'}`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { project: data as Project },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
