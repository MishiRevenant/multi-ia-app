'use client';

import { Menu, MessageSquare, Plus, Trash2, X } from 'lucide-react';
import type { Conversation } from '@/types/chat';

export interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  isOpen: boolean;
  onToggle: () => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export default function Sidebar({
  conversations,
  activeId,
  isOpen,
  onToggle,
  onNewChat,
  onSelect,
  onDelete,
}: SidebarProps) {
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-label="Abrir menú"
        className="fixed left-3 top-3 z-30 rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 md:hidden"
      >
        <Menu size={18} />
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={onToggle}
          aria-hidden
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-zinc-800 bg-zinc-900 transition-transform md:static md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-2 p-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (isOpen) onToggle();
            }}
            className="flex flex-1 items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-100 hover:bg-zinc-800"
          >
            <Plus size={16} />
            Nuevo Chat
          </button>
          <button
            type="button"
            onClick={onToggle}
            aria-label="Cerrar menú"
            className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 md:hidden"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 pb-3">
          {conversations.length === 0 ? (
            <p className="px-3 py-4 text-xs text-zinc-500">
              Aún no hay conversaciones.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {conversations.map((c) => {
                const active = c.id === activeId;
                return (
                  <li key={c.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(c.id);
                        if (isOpen) onToggle();
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 pr-9 text-left text-sm ${
                        active
                          ? 'bg-zinc-800 text-zinc-50'
                          : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                      }`}
                    >
                      <MessageSquare size={14} className="shrink-0" />
                      <span className="truncate">{c.title || 'Sin título'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(c.id)}
                      aria-label="Borrar conversación"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-zinc-500 hover:bg-zinc-700 hover:text-red-400 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>
      </aside>
    </>
  );
}

