'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Folder, Settings, Sparkles } from 'lucide-react';
import ChatInput from '@/components/ChatInput';
import ModelResponseGrid from '@/components/ModelResponseGrid';
import ProjectModal, { type ProjectFormValues } from '@/components/ProjectModal';
import Sidebar from '@/components/Sidebar';
import { supabase } from '@/lib/supabase';
import type { Conversation, Message, Project } from '@/types/chat';

interface ChatTurn {
  userMessage: Message;
  responses: Message[];
}

function mergeMessages(prev: Message[], incoming: Message[]): Message[] {
  const next = [...prev];

  for (const raw of incoming) {
    const msg: Message = raw.id
      ? raw
      : {
          ...raw,
          id: `local-${raw.provider ?? raw.role}-${raw.created_at}`,
        };

    if (msg.role === 'user' && !msg.id.startsWith('temp-')) {
      const tempIdx = next.findIndex(
        (m) =>
          m.id.startsWith('temp-') &&
          m.role === 'user' &&
          m.content === msg.content
      );
      if (tempIdx !== -1) {
        next.splice(tempIdx, 1);
      }
    }

    const existingIdx = next.findIndex((m) => m.id === msg.id);
    if (existingIdx === -1) {
      next.push(msg);
    } else {
      next[existingIdx] = msg;
    }
  }

  return next;
}

function groupMessagesIntoTurns(messages: Message[]): ChatTurn[] {
  const turns: ChatTurn[] = [];

  for (const msg of messages) {
    if (msg.role === 'user') {
      turns.push({ userMessage: msg, responses: [] });
    } else if (turns.length > 0) {
      turns[turns.length - 1].responses.push(msg);
    }
  }

  return turns;
}

export default function HomePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [retryingIds, setRetryingIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  const selectRequestRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  const turns = useMemo(() => groupMessagesIntoTurns(messages), [messages]);

  // 1. Cargar proyectos y conversaciones en paralelo al iniciar
  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      try {
        const [projectsRes, conversationsRes] = await Promise.all([
          fetch('/api/projects'),
          fetch('/api/conversations'),
        ]);

        if (!projectsRes.ok) {
          throw new Error('No se pudieron cargar los proyectos');
        }
        if (!conversationsRes.ok) {
          throw new Error('No se pudieron cargar las conversaciones');
        }

        const [projectsData, conversationsData] = (await Promise.all([
          projectsRes.json(),
          conversationsRes.json(),
        ])) as [
          { projects?: Project[] },
          { conversations?: Conversation[] },
        ];

        if (!cancelled) {
          setProjects(projectsData.projects ?? []);
          setConversations(conversationsData.conversations ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Error cargando datos iniciales'
          );
        }
      }
    }

    void loadInitialData();

    return () => {
      cancelled = true;
    };
  }, []);

  // 3. Suscripción Supabase Realtime a INSERT en `messages` para la conversación activa
  useEffect(() => {
    if (!activeId) return;

    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel(`messages:${activeId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `conversation_id=eq.${activeId}`,
          },
          (payload) => {
            const incoming = payload.new as Message;
            setMessages((prev) => mergeMessages(prev, [incoming]));
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'messages',
            filter: `conversation_id=eq.${activeId}`,
          },
          (payload) => {
            const updated = payload.new as Message;
            setMessages((prev) => mergeMessages(prev, [updated]));
          }
        )
        .subscribe();
    } catch {
      // Realtime deshabilitado si faltan variables de entorno de Supabase
    }

    return () => {
      if (channel) {
        try {
          void supabase.removeChannel(channel);
        } catch {
          // noop
        }
      }
    };
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleNewChat = (projectId?: string | null) => {
    setActiveId(null);
    setActiveProjectId(projectId ?? null);
    setMessages([]);
    setError(null);
  };

  // 2. Cargar mensajes al seleccionar una conversación
  const handleSelect = async (id: string) => {
    if (id === activeId) return;

    const requestId = ++selectRequestRef.current;
    const selectedConv = conversations.find((c) => c.id === id);
    setActiveId(id);
    setActiveProjectId(selectedConv?.project_id ?? null);
    setMessages([]);
    setLoadingMessages(true);
    setError(null);

    try {
      const res = await fetch(`/api/conversations/${id}`);
      if (!res.ok) throw new Error('No se pudo cargar la conversación');
      const data = (await res.json()) as {
        conversation?: Conversation;
        messages?: Message[];
      };
      if (selectRequestRef.current === requestId) {
        if (data.conversation) {
          setActiveProjectId(data.conversation.project_id ?? null);
        }
        setMessages(data.messages ?? []);
      }
    } catch (err) {
      if (selectRequestRef.current === requestId) {
        setError(err instanceof Error ? err.message : 'Error cargando mensajes');
      }
    } finally {
      if (selectRequestRef.current === requestId) {
        setLoadingMessages(false);
      }
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    const previous = conversations;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title } : c))
    );

    try {
      const res = await fetch(`/api/conversations/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });

      const data = (await res.json()) as {
        conversation?: Conversation;
        error?: string;
      };

      if (!res.ok || !data.conversation) {
        throw new Error(data.error ?? 'No se pudo renombrar la conversación');
      }

      setConversations((prev) =>
        prev.map((c) => (c.id === id ? data.conversation! : c))
      );
    } catch (err) {
      setConversations(previous);
      setError(
        err instanceof Error ? err.message : 'Error renombrando conversación'
      );
    }
  };

  const handleOpenCreateProject = () => {
    setEditingProject(null);
    setProjectModalOpen(true);
  };

  const handleOpenEditProject = (project: Project) => {
    setEditingProject(project);
    setProjectModalOpen(true);
  };

  const handleCloseProjectModal = () => {
    setProjectModalOpen(false);
    setEditingProject(null);
  };

  const handleSaveProject = async (values: ProjectFormValues) => {
    setError(null);
    try {
      if (editingProject) {
        const res = await fetch(`/api/projects/${editingProject.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(values),
        });
        const data = (await res.json()) as {
          project?: Project;
          error?: string;
        };
        if (!res.ok || !data.project) {
          throw new Error(data.error ?? 'No se pudo actualizar el proyecto');
        }
        setProjects((prev) =>
          prev.map((p) => (p.id === data.project!.id ? data.project! : p))
        );
      } else {
        const res = await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(values),
        });
        const data = (await res.json()) as {
          project?: Project;
          error?: string;
        };
        if (!res.ok || !data.project) {
          throw new Error(data.error ?? 'No se pudo crear el proyecto');
        }
        setProjects((prev) => [data.project!, ...prev]);
        if (!activeId) {
          setActiveProjectId(data.project.id);
        }
      }
      handleCloseProjectModal();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error guardando el proyecto'
      );
    }
  };

  const handleDeleteProject = async (project: Project) => {
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? 'No se pudo eliminar el proyecto');
      }

      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      setConversations((prev) =>
        prev.map((c) =>
          c.project_id === project.id ? { ...c, project_id: null } : c
        )
      );
      if (activeProjectId === project.id) {
        setActiveProjectId(null);
      }
      handleCloseProjectModal();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error eliminando el proyecto'
      );
    }
  };

  const handleToggleFavorite = async (message: Message) => {
    if (!message.id || message.id.startsWith('local-')) return;

    const nextFavorite = !Boolean(message.is_favorite);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === message.id ? { ...m, is_favorite: nextFavorite } : m
      )
    );

    try {
      const res = await fetch(`/api/messages/${message.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_favorite: nextFavorite }),
      });

      const data = (await res.json()) as {
        message?: Message;
        error?: string;
      };

      if (!res.ok || !data.message) {
        throw new Error(data.error ?? 'No se pudo actualizar favorito');
      }

      setMessages((prev) => mergeMessages(prev, [data.message!]));
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === message.id
            ? { ...m, is_favorite: Boolean(message.is_favorite) }
            : m
        )
      );
      setError(
        err instanceof Error ? err.message : 'Error actualizando favorito'
      );
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('No se pudo eliminar la conversación');

      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) {
        setActiveId(null);
        setMessages([]);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error eliminando conversación'
      );
    }
  };

  const handleSend = async (prompt: string) => {
    setError(null);
    setSending(true);

    const tempId = `temp-user-${Date.now()}`;
    const optimisticUserMessage: Message = {
      id: tempId,
      conversation_id: activeId ?? '',
      role: 'user',
      provider: null,
      model_name: null,
      content: prompt,
      latency_ms: null,
      status: 'ok',
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMessage]);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: activeId ?? undefined,
          projectId: activeId ? undefined : activeProjectId,
          prompt,
        }),
      });

      const data = (await res.json()) as {
        conversationId?: string;
        userMessage?: Message;
        responses?: Message[];
        error?: string;
      };

      if (!res.ok || !data.conversationId || !data.userMessage) {
        throw new Error(data.error ?? 'Error al enviar el mensaje');
      }

      const incomingBatch: Message[] = [
        data.userMessage,
        ...(data.responses ?? []),
      ];

      setMessages((prev) => mergeMessages(prev, incomingBatch));

      if (!activeId) {
        setActiveId(data.conversationId);
        const newConv: Conversation = {
          id: data.conversationId,
          title: prompt.slice(0, 50),
          project_id: activeProjectId,
          created_at: data.userMessage.created_at,
        };
        setConversations((prev) =>
          prev.some((c) => c.id === newConv.id) ? prev : [newConv, ...prev]
        );
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setError(err instanceof Error ? err.message : 'Error enviando el prompt');
    } finally {
      setSending(false);
    }
  };

  const handleRetry = async (message: Message) => {
    if (!message.id || !message.conversation_id || !message.provider) return;

    setError(null);
    setRetryingIds((prev) => {
      const next = new Set(prev);
      next.add(message.id);
      return next;
    });

    try {
      const res = await fetch('/api/chat/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageId: message.id,
          conversationId: message.conversation_id,
          provider: message.provider,
        }),
      });

      const data = (await res.json()) as {
        message?: Message;
        error?: string;
      };

      if (!res.ok || !data.message) {
        throw new Error(data.error ?? 'Error al reintentar el modelo');
      }

      setMessages((prev) => mergeMessages(prev, [data.message!]));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error al reintentar el modelo'
      );
    } finally {
      setRetryingIds((prev) => {
        const next = new Set(prev);
        next.delete(message.id);
        return next;
      });
    }
  };

  const handleExportJson = () => {
    if (messages.length === 0) return;

    const favoriteResponses = turns.flatMap((turn, index) =>
      turn.responses
        .filter((r) => Boolean(r.is_favorite))
        .map((r) => ({
          turn: index + 1,
          id: r.id,
          provider: r.provider,
          model_name: r.model_name,
        }))
    );

    const payload = {
      exported_at: new Date().toISOString(),
      project: activeProject
        ? {
            id: activeProject.id,
            name: activeProject.name,
            description: activeProject.description,
            system_instructions: activeProject.system_instructions,
            context_notes: activeProject.context_notes,
          }
        : null,
      conversation: activeConversation ?? {
        id: activeId,
        title: 'Conversación actual',
        project_id: activeProjectId,
        created_at: messages[0]?.created_at ?? null,
      },
      favorite_responses: favoriteResponses,
      turns: turns.map((turn, index) => ({
        turn: index + 1,
        prompt: turn.userMessage.content,
        created_at: turn.userMessage.created_at,
        responses: turn.responses.map((r) => ({
          id: r.id,
          provider: r.provider,
          model_name: r.model_name,
          latency_ms: r.latency_ms,
          status: r.status,
          is_favorite: Boolean(r.is_favorite),
          content: r.content,
          created_at: r.created_at,
        })),
      })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `multi-ia-${activeId ?? 'chat'}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-dvh overflow-hidden bg-zinc-950 text-zinc-100">
      <Sidebar
        conversations={conversations}
        projects={projects}
        activeId={activeId}
        isOpen={sidebarOpen}
        onToggle={() => setSidebarOpen((open) => !open)}
        onNewChat={handleNewChat}
        onSelect={handleSelect}
        onDelete={handleDelete}
        onRename={handleRenameConversation}
        onCreateProject={handleOpenCreateProject}
        onEditProject={handleOpenEditProject}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950/90 px-4 pl-14 md:pl-6">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles size={16} className="shrink-0 text-zinc-400" />
            <h1 className="truncate text-sm font-medium text-zinc-200">
              {activeConversation?.title || 'Nuevo Chat Multi-IA'}
            </h1>
            {activeProject && (
              <div className="hidden min-w-0 items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 sm:flex">
                <Folder size={12} className="shrink-0 text-zinc-400" />
                <span className="max-w-[12rem] truncate font-medium">
                  {activeProject.name}
                </span>
                <span className="text-zinc-700">·</span>
                <button
                  type="button"
                  onClick={() => handleOpenEditProject(activeProject)}
                  className="inline-flex shrink-0 items-center gap-1 text-zinc-400 hover:text-zinc-100"
                >
                  <Settings size={11} />
                  Editar contexto
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={messages.length === 0}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download size={13} />
            Exportar JSON
          </button>
        </header>

        {activeProject && (
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/60 px-4 py-1.5 text-xs text-zinc-300 sm:hidden">
            <div className="flex min-w-0 items-center gap-1.5">
              <Folder size={12} className="shrink-0 text-zinc-400" />
              <span className="truncate font-medium">{activeProject.name}</span>
            </div>
            <button
              type="button"
              onClick={() => handleOpenEditProject(activeProject)}
              className="inline-flex shrink-0 items-center gap-1 text-zinc-400 hover:text-zinc-100"
            >
              <Settings size={11} />
              Editar contexto
            </button>
          </div>
        )}

        {error && (
          <div className="border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-red-200 underline hover:text-white"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto px-4 py-6 md:px-6">
          <div className="mx-auto flex max-w-6xl flex-col gap-8">
            {loadingMessages ? (
              <p className="py-12 text-center text-sm text-zinc-500">
                Cargando conversación…
              </p>
            ) : turns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 text-center">
                <div className="mb-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-zinc-300">
                  <Sparkles size={22} />
                </div>
                <h2 className="text-lg font-medium text-zinc-100">
                  Chat Multi-IA en paralelo
                </h2>
                <p className="mt-1 max-w-md text-sm text-zinc-500">
                  Envía un prompt y compara al instante las respuestas de Google
                  Gemini, Nemotron y Gemma (OpenRouter) con su latencia en
                  milisegundos.
                </p>
              </div>
            ) : (
              turns.map((turn, idx) => {
                const isLastTurn = idx === turns.length - 1;
                return (
                  <div key={turn.userMessage.id} className="space-y-4">
                    <div className="flex justify-end">
                      <div className="max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm whitespace-pre-wrap text-zinc-100">
                        {turn.userMessage.content}
                      </div>
                    </div>

                    <ModelResponseGrid
                      responses={turn.responses}
                      loading={sending && isLastTurn}
                      onRetry={handleRetry}
                      retryingIds={retryingIds}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>
        </main>

        <ChatInput onSend={handleSend} loading={sending} />
      </div>

      <ProjectModal
        isOpen={projectModalOpen}
        project={editingProject}
        onClose={handleCloseProjectModal}
        onSave={handleSaveProject}
        onDelete={handleDeleteProject}
      />
    </div>
  );
}
