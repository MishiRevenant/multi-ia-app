'use client';

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { AlertTriangle, Check, Clock, Copy, RotateCw, Star } from 'lucide-react';
import type { AIProvider, Message } from '@/types/chat';

export interface ModelResponseGridProps {
  /** Respuestas de assistant ya recibidas para este turno (pueden ser parciales). */
  responses: Message[];
  /** Mientras sea true, los proveedores sin respuesta muestran skeleton. */
  loading?: boolean;
  /** Callback para reintentar una respuesta individual. */
  onRetry?: (message: Message) => void | Promise<void>;
  /** IDs de mensajes actualmente en estado de reintento. */
  retryingIds?: ReadonlySet<string>;
  /** Callback para marcar/desmarcar una respuesta como favorita. */
  onToggleFavorite?: (message: Message) => void | Promise<void>;
}

const PROVIDERS: AIProvider[] = ['google', 'openrouter_1', 'openrouter_2'];

const PROVIDER_META: Record<
  AIProvider,
  { label: string; badge: string; tab: string }
> = {
  google: {
    label: 'Google Gemini',
    badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    tab: 'border-blue-500 text-blue-300',
  },
  openrouter_1: {
    label: 'Nemotron (OpenRouter)',
    badge: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    tab: 'border-orange-500 text-orange-300',
  },
  openrouter_2: {
    label: 'Gemma (OpenRouter)',
    badge: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    tab: 'border-purple-500 text-purple-300',
  },
};

function Skeleton() {
  return (
    <div className="space-y-2.5 animate-pulse" aria-label="Cargando respuesta">
      <div className="h-3 w-11/12 rounded bg-zinc-800" />
      <div className="h-3 w-full rounded bg-zinc-800" />
      <div className="h-3 w-9/12 rounded bg-zinc-800" />
      <div className="h-3 w-10/12 rounded bg-zinc-800" />
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard no disponible */
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label="Copiar respuesta"
      className="rounded p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
    >
      {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
    </button>
  );
}

function ResponseCard({
  provider,
  message,
  loading,
  onRetry,
  onToggleFavorite,
  isRetrying,
}: {
  provider: AIProvider;
  message?: Message;
  loading: boolean;
  onRetry?: (message: Message) => void | Promise<void>;
  onToggleFavorite?: (message: Message) => void | Promise<void>;
  isRetrying: boolean;
}) {
  const meta = PROVIDER_META[provider];
  const isError = message?.status === 'error';
  const canRetry = Boolean(
    onRetry &&
      message &&
      message.id &&
      !message.id.startsWith('local-') &&
      !loading
  );

  const canFavorite = Boolean(
    onToggleFavorite &&
      message &&
      message.id &&
      !message.id.startsWith('local-') &&
      !isError &&
      !isRetrying &&
      !loading
  );
  const isFavorite = Boolean(message?.is_favorite);

  return (
    <article
      className={`flex min-h-[10rem] flex-col rounded-xl border bg-zinc-900 ${
        isError && !isRetrying ? 'border-red-500/40' : 'border-zinc-800'
      }`}
    >
      <header className="flex items-center gap-2 border-b border-zinc-800 px-3 py-2">
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badge}`}
        >
          {meta.label}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs text-zinc-400">
          {message?.model_name ?? ''}
        </span>
        {message?.latency_ms != null && !isRetrying && (
          <span className="flex items-center gap-1 text-[11px] text-zinc-500">
            <Clock size={11} />
            {message.latency_ms} ms
          </span>
        )}
        {canFavorite && message && (
          <button
            type="button"
            onClick={() => void onToggleFavorite?.(message)}
            title={isFavorite ? 'Quitar de favoritas' : 'Marcar como mejor respuesta'}
            aria-label={isFavorite ? 'Quitar de favoritas' : 'Marcar como favorita'}
            aria-pressed={isFavorite}
            className={`rounded p-1.5 hover:bg-zinc-800 ${
              isFavorite
                ? 'text-yellow-400 hover:text-yellow-300'
                : 'text-zinc-500 hover:text-yellow-300'
            }`}
          >
            <Star size={14} className={isFavorite ? 'fill-yellow-400' : ''} />
          </button>
        )}
        {canRetry && message && (
          <button
            type="button"
            onClick={() => void onRetry?.(message)}
            disabled={isRetrying}
            title="Reintentar este modelo"
            aria-label="Reintentar este modelo"
            className="rounded p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCw size={14} className={isRetrying ? 'animate-spin' : ''} />
          </button>
        )}
        {message && !isError && !isRetrying && <CopyButton text={message.content} />}
      </header>

      <div className="flex-1 overflow-x-auto p-3 text-sm leading-relaxed text-zinc-200">
        {(isRetrying || (!message && loading)) && <Skeleton />}
        {!isRetrying && !message && !loading && (
          <p className="text-xs text-zinc-600">Sin respuesta.</p>
        )}
        {!isRetrying && message && isError && (
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2 text-red-300">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-medium">Error del modelo</p>
                <p className="mt-1 break-words text-xs text-red-300/80">
                  {message.content}
                </p>
              </div>
            </div>
            {canRetry && (
              <div>
                <button
                  type="button"
                  onClick={() => void onRetry?.(message)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/20"
                >
                  <RotateCw size={12} />
                  Reintentar
                </button>
              </div>
            )}
          </div>
        )}
        {!isRetrying && message && !isError && (
          <div className="break-words [&_a]:text-blue-400 [&_a]:underline [&_code]:rounded [&_code]:bg-zinc-800 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mb-1 [&_h3]:font-semibold [&_li]:mb-0.5 [&_ol]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 [&_pre]:mb-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-zinc-950 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:mb-2 [&_ul]:list-disc [&_ul]:pl-5">
            <ReactMarkdown>{message.content}</ReactMarkdown>
          </div>
        )}
      </div>
    </article>
  );
}

export default function ModelResponseGrid({
  responses,
  loading = false,
  onRetry,
  retryingIds,
  onToggleFavorite,
}: ModelResponseGridProps) {
  const [active, setActive] = useState<AIProvider>('google');
  const byProvider = (p: AIProvider) =>
    responses.find((r) => r.provider === p);
  const activeMessage = byProvider(active);

  return (
    <section>
      {/* Tabs (móvil) */}
      <div className="mb-2 flex border-b border-zinc-800 md:hidden" role="tablist">
        {PROVIDERS.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={active === p}
            onClick={() => setActive(p)}
            className={`flex-1 border-b-2 px-2 py-2 text-xs font-medium ${
              active === p
                ? PROVIDER_META[p].tab
                : 'border-transparent text-zinc-500'
            }`}
          >
            {PROVIDER_META[p].label}
          </button>
        ))}
      </div>

      {/* Móvil: solo la tarjeta activa */}
      <div className="md:hidden">
        <ResponseCard
          provider={active}
          message={activeMessage}
          loading={loading}
          onRetry={onRetry}
          onToggleFavorite={onToggleFavorite}
          isRetrying={Boolean(activeMessage && retryingIds?.has(activeMessage.id))}
        />
      </div>

      {/* Desktop: 3 columnas */}
      <div className="hidden gap-3 md:grid md:grid-cols-3">
        {PROVIDERS.map((p) => {
          const msg = byProvider(p);
          return (
            <ResponseCard
              key={p}
              provider={p}
              message={msg}
              loading={loading}
              onRetry={onRetry}
              onToggleFavorite={onToggleFavorite}
              isRetrying={Boolean(msg && retryingIds?.has(msg.id))}
            />
          );
        })}
      </div>
    </section>
  );
}

