'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Loader2, SendHorizontal } from 'lucide-react';

export interface ChatInputProps {
  onSend: (prompt: string) => void | Promise<void>;
  loading?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

const MAX_HEIGHT_PX = 200;

export default function ChatInput({
  onSend,
  loading = false,
  disabled = false,
  placeholder = 'Escribe un mensaje para los 3 modelos…',
}: ChatInputProps) {
  const [value, setValue] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [value]);

  const canSend = value.trim().length > 0 && !loading && !disabled;

  const submit = () => {
    if (!canSend) return;
    const prompt = value.trim();
    setValue('');
    void onSend(prompt);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="border-t border-zinc-800 bg-zinc-950 p-3 md:p-4">
      <div className="mx-auto flex max-w-4xl items-end gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-2 focus-within:border-zinc-600">
        <textarea
          ref={ref}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          className="max-h-[200px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label="Enviar"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-900 hover:bg-white disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          {loading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <SendHorizontal size={16} />
          )}
        </button>
      </div>
      <p className="mt-1.5 text-center text-[11px] text-zinc-600">
        Enter para enviar · Shift+Enter para nueva línea
      </p>
    </div>
  );
}

