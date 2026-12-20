import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import type { Project } from '@/types/chat';

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface UpdateProjectBody {
  name?: string;
  description?: string | null;
  system_instructions?: string | null;
  context_notes?: string | null;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;

    const { data: project, error } = await supabase
      .from('projects')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: `Failed to fetch project: ${error.message}` },
        { status: 500 }
      );
    }

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    return NextResponse.json({ project: project as Project });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as UpdateProjectBody;

    const updates: Partial<
      Pick<Project, 'name' | 'description' | 'system_instructions' | 'context_notes'>
    > = {};

    if ('name' in body) {
      const trimmedName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!trimmedName) {
        return NextResponse.json(
          { error: 'The "name" field must be a non-empty string.' },
          { status: 400 }
        );
      }
      updates.name = trimmedName;
    }

    if ('description' in body) {
      if (body.description !== null && typeof body.description !== 'string') {
        return NextResponse.json(
          { error: 'The "description" field must be a string or null.' },
          { status: 400 }
        );
      }
      updates.description =
        typeof body.description === 'string' ? body.description.trim() : '';
    }

    if ('system_instructions' in body) {
      if (
        body.system_instructions !== null &&
        typeof body.system_instructions !== 'string'
      ) {
        return NextResponse.json(
          { error: 'The "system_instructions" field must be a string or null.' },
          { status: 400 }
        );
      }
      updates.system_instructions =
        typeof body.system_instructions === 'string'
          ? body.system_instructions.trim()
          : '';
    }

    if ('context_notes' in body) {
      if (body.context_notes !== null && typeof body.context_notes !== 'string') {
        return NextResponse.json(
          { error: 'The "context_notes" field must be a string or null.' },
          { status: 400 }
        );
      }
      updates.context_notes =
        typeof body.context_notes === 'string' ? body.context_notes.trim() : '';
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: 'No valid fields provided to update.' },
        { status: 400 }
      );
    }

    const { data: project, error } = await supabase
      .from('projects')
      .update(updates)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: `Failed to update project: ${error.message}` },
        { status: 500 }
      );
    }

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    return NextResponse.json({ project: project as Project });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;

    const { error: unlinkError } = await supabase
      .from('conversations')
      .update({ project_id: null })
      .eq('project_id', id);

    if (unlinkError) {
      return NextResponse.json(
        {
          error: `Failed to unlink conversations from project: ${unlinkError.message}`,
        },
        { status: 500 }
      );
    }

    const { error: deleteError } = await supabase
      .from('projects')
      .delete()
      .eq('id', id);

    if (deleteError) {
      return NextResponse.json(
        { error: `Failed to delete project: ${deleteError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
