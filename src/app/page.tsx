'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Sparkles } from 'lucide-react';
import ChatInput from '@/components/ChatInput';
import ModelResponseGrid from '@/components/ModelResponseGrid';
import Sidebar from '@/components/Sidebar';
import { supabase } from '@/lib/supabase';
import type { Conversation, Message } from '@/types/chat';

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
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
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

  const turns = useMemo(() => groupMessagesIntoTurns(messages), [messages]);

  // 1. Cargar historial de conversaciones al iniciar
  useEffect(() => {
    let cancelled = false;

    async function loadConversations() {
      try {
        const res = await fetch('/api/conversations');
        if (!res.ok) throw new Error('No se pudieron cargar las conversaciones');
        const data = (await res.json()) as { conversations?: Conversation[] };
        if (!cancelled) {
          setConversations(data.conversations ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Error cargando conversaciones'
          );
        }
      }
    }

    void loadConversations();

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

  const handleNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setError(null);
  };

  // 2. Cargar mensajes al seleccionar una conversación
  const handleSelect = async (id: string) => {
    if (id === activeId) return;

    const requestId = ++selectRequestRef.current;
    setActiveId(id);
    setMessages([]);
    setLoadingMessages(true);
    setError(null);

    try {
      const res = await fetch(`/api/conversations/${id}`);
      if (!res.ok) throw new Error('No se pudo cargar la conversación');
      const data = (await res.json()) as { messages?: Message[] };
      if (selectRequestRef.current === requestId) {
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

    const payload = {
      exported_at: new Date().toISOString(),
      conversation: activeConversation ?? {
        id: activeId,
        title: 'Conversación actual',
        created_at: messages[0]?.created_at ?? null,
      },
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
        activeId={activeId}
        isOpen={sidebarOpen}
        onToggle={() => setSidebarOpen((open) => !open)}
        onNewChat={handleNewChat}
        onSelect={handleSelect}
        onDelete={handleDelete}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-950/90 px-4 pl-14 md:pl-6">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles size={16} className="shrink-0 text-zinc-400" />
            <h1 className="truncate text-sm font-medium text-zinc-200">
              {activeConversation?.title || 'Nuevo Chat Multi-IA'}
            </h1>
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
    </div>
  );
}
