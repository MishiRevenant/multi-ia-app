'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Menu,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation, Project } from '@/types/chat';

export interface SidebarProps {
  conversations: Conversation[];
  projects: Project[];
  activeId: string | null;
  isOpen: boolean;
  onToggle: () => void;
  /** Nuevo chat; si se pasa projectId, se crea dentro de ese proyecto. */
  onNewChat: (projectId?: string | null) => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void | Promise<void>;
  onCreateProject: () => void;
  onEditProject: (project: Project) => void;
}

export default function Sidebar({
  conversations,
  projects,
  activeId,
  isOpen,
  onToggle,
  onNewChat,
  onSelect,
  onDelete,
  onRename,
  onCreateProject,
  onEditProject,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [projectsOpen, setProjectsOpen] = useState(true);
  const [generalOpen, setGeneralOpen] = useState(true);
  const [openProjects, setOpenProjects] = useState<ReadonlySet<string>>(
    new Set()
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const cancelledRef = useRef(false);

  const normalizedQuery = query.trim().toLowerCase();
  const searching = normalizedQuery.length > 0;

  const filtered = useMemo(
    () =>
      searching
        ? conversations.filter((c) =>
            (c.title || 'Sin título').toLowerCase().includes(normalizedQuery)
          )
        : conversations,
    [conversations, normalizedQuery, searching]
  );

  const generalChats = filtered.filter((c) => !c.project_id);
  const chatsByProject = (projectId: string) =>
    filtered.filter((c) => c.project_id === projectId);

  const visibleProjects = searching
    ? projects.filter((p) => chatsByProject(p.id).length > 0)
    : projects;

  const toggleProject = (id: string) => {
    setOpenProjects((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startRename = (c: Conversation) => {
    cancelledRef.current = false;
    setEditingId(c.id);
    setDraftTitle(c.title || '');
  };

  const commitRename = (c: Conversation) => {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    const title = draftTitle.trim();
    setEditingId(null);
    if (title && title !== c.title) void onRename(c.id, title);
  };

  const cancelRename = () => {
    cancelledRef.current = true;
    setEditingId(null);
  };

  const closeIfMobile = () => {
    if (isOpen) onToggle();
  };

  const renderChat = (c: Conversation, nested = false) => {
    const active = c.id === activeId;

    if (editingId === c.id) {
      return (
        <li key={c.id} className={nested ? 'pl-4' : ''}>
          <div className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2 py-1">
            <input
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(c);
                if (e.key === 'Escape') cancelRename();
              }}
              onBlur={() => commitRename(c)}
              maxLength={120}
              autoFocus
              aria-label="Renombrar conversación"
              className="min-w-0 flex-1 bg-transparent px-1 py-1 text-sm text-zinc-100 outline-none"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commitRename(c)}
              aria-label="Guardar nombre"
              className="rounded p-1 text-emerald-400 hover:bg-zinc-700"
            >
              <Check size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={cancelRename}
              aria-label="Cancelar"
              className="rounded p-1 text-zinc-400 hover:bg-zinc-700"
            >
              <X size={14} />
            </button>
          </div>
        </li>
      );
    }

    return (
      <li key={c.id} className={`group relative ${nested ? 'pl-4' : ''}`}>
        <button
          type="button"
          onClick={() => {
            onSelect(c.id);
            closeIfMobile();
          }}
          className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 pr-16 text-left text-sm ${
            active
              ? 'bg-zinc-800 text-zinc-50'
              : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
          }`}
        >
          <MessageSquare size={14} className="shrink-0" />
          <span className="truncate">{c.title || 'Sin título'}</span>
        </button>
        <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
          <button
            type="button"
            onClick={() => startRename(c)}
            aria-label="Renombrar conversación"
            className="rounded p-1.5 text-zinc-500 hover:bg-zinc-700 hover:text-zinc-200"
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(c.id)}
            aria-label="Borrar conversación"
            className="rounded p-1.5 text-zinc-500 hover:bg-zinc-700 hover:text-red-400"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </li>
    );
  };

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
              onNewChat(null);
              closeIfMobile();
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

        <div className="px-3 pb-2">
          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar chats..."
              aria-label="Buscar chats"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-7 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:text-zinc-200"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        <nav className="flex-1 space-y-3 overflow-y-auto px-2 pb-3">
          {/* Proyectos */}
          <section>
            <div className="flex items-center px-1">
              <button
                type="button"
                onClick={() => setProjectsOpen((v) => !v)}
                aria-expanded={projectsOpen}
                className="flex flex-1 items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 hover:text-zinc-300"
              >
                {projectsOpen ? (
                  <ChevronDown size={13} />
                ) : (
                  <ChevronRight size={13} />
                )}
                Proyectos
              </button>
              <button
                type="button"
                onClick={onCreateProject}
                aria-label="Crear proyecto"
                title="Crear proyecto"
                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <Plus size={14} />
              </button>
            </div>

            {projectsOpen &&
              (visibleProjects.length === 0 ? (
                <p className="px-3 py-2 text-xs text-zinc-600">
                  {searching ? 'Sin resultados.' : 'Aún no hay proyectos.'}
                </p>
              ) : (
                <ul className="mt-1 space-y-0.5">
                  {visibleProjects.map((p) => {
                    const expanded = searching || openProjects.has(p.id);
                    const chats = chatsByProject(p.id);
                    return (
                      <li key={p.id}>
                        <div className="group relative">
                          <button
                            type="button"
                            onClick={() => toggleProject(p.id)}
                            aria-expanded={expanded}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 pr-9 text-left text-sm text-zinc-300 hover:bg-zinc-800/60"
                          >
                            {expanded ? (
                              <FolderOpen size={14} className="shrink-0" />
                            ) : (
                              <Folder size={14} className="shrink-0" />
                            )}
                            <span className="truncate">{p.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditProject(p)}
                            aria-label={`Configurar proyecto ${p.name}`}
                            title="Configuración del proyecto"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-zinc-500 hover:bg-zinc-700 hover:text-zinc-200 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
                          >
                            <Settings size={14} />
                          </button>
                        </div>
                        {expanded && (
                          <ul className="space-y-0.5">
                            {chats.map((c) => renderChat(c, true))}
                            <li className="pl-4">
                              <button
                                type="button"
                                onClick={() => {
                                  onNewChat(p.id);
                                  closeIfMobile();
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-zinc-500 hover:bg-zinc-800/60 hover:text-zinc-200"
                              >
                                <Plus size={12} />
                                Nuevo chat aquí
                              </button>
                            </li>
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}
          </section>

          {/* Chats generales */}
          <section>
            <button
              type="button"
              onClick={() => setGeneralOpen((v) => !v)}
              aria-expanded={generalOpen}
              className="flex w-full items-center gap-1 rounded px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 hover:text-zinc-300"
            >
              {generalOpen ? (
                <ChevronDown size={13} />
              ) : (
                <ChevronRight size={13} />
              )}
              Chats generales
            </button>
            {generalOpen &&
              (generalChats.length === 0 ? (
                <p className="px-3 py-2 text-xs text-zinc-600">
                  {searching ? 'Sin resultados.' : 'Aún no hay conversaciones.'}
                </p>
              ) : (
                <ul className="mt-1 space-y-0.5">
                  {generalChats.map((c) => renderChat(c))}
                </ul>
              ))}
          </section>
        </nav>
      </aside>
    </>
  );
}
