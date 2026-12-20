'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Trash2, X } from 'lucide-react';
import type { Project } from '@/types/chat';

export interface ProjectFormValues {
  name: string;
  description: string;
  system_instructions: string;
  context_notes: string;
}

export interface ProjectModalProps {
  isOpen: boolean;
  /** Si se pasa un proyecto, el modal edita; si es null/undefined, crea. */
  project?: Project | null;
  onClose: () => void;
  onSave: (values: ProjectFormValues) => void | Promise<void>;
  onDelete?: (project: Project) => void | Promise<void>;
}

const inputClass =
  'w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none';

export default function ProjectModal({
  isOpen,
  project,
  onClose,
  onSave,
  onDelete,
}: ProjectModalProps) {
  if (!isOpen) return null;
  return (
    <ProjectModalContent
      key={project?.id ?? 'new'}
      project={project}
      onClose={onClose}
      onSave={onSave}
      onDelete={onDelete}
    />
  );
}

function ProjectModalContent({
  project,
  onClose,
  onSave,
  onDelete,
}: Omit<ProjectModalProps, 'isOpen'>) {
  const isEditing = Boolean(project);
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [instructions, setInstructions] = useState(
    project?.system_instructions ?? ''
  );
  const [notes, setNotes] = useState(project?.context_notes ?? '');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const busy = saving || deleting;
  const canSave = name.trim().length > 0 && !busy;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        description: description.trim(),
        system_instructions: instructions.trim(),
        context_notes: notes.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!project || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    try {
      await onDelete(project);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Editar proyecto' : 'Nuevo proyecto'}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-zinc-800 px-5 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            {isEditing ? 'Configuración del proyecto' : 'Nuevo proyecto'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <label
              htmlFor="project-name"
              className="mb-1 block text-xs font-medium text-zinc-400"
            >
              Nombre del proyecto <span className="text-red-400">*</span>
            </label>
            <input
              id="project-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Tesis de ingeniería"
              maxLength={80}
              autoFocus
              required
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="project-description"
              className="mb-1 block text-xs font-medium text-zinc-400"
            >
              Descripción breve
            </label>
            <input
              id="project-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="De qué trata este proyecto"
              maxLength={200}
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="project-instructions"
              className="mb-1 block text-xs font-medium text-zinc-400"
            >
              Instrucciones del sistema para las 3 IAs
            </label>
            <textarea
              id="project-instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Ej. Actúa como tutor de tesis. Responde con rigor académico y cita fuentes cuando sea posible."
              rows={4}
              className={`${inputClass} resize-y`}
            />
          </div>

          <div>
            <label
              htmlFor="project-notes"
              className="mb-1 block text-xs font-medium text-zinc-400"
            >
              Contexto / Base de conocimiento
            </label>
            <textarea
              id="project-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Pega aquí apuntes, requisitos o cualquier texto que las 3 IAs deban conocer siempre en este proyecto."
              rows={10}
              className={`${inputClass} resize-y`}
            />
            <p className="mt-1 text-[11px] text-zinc-600">
              Se incluye en cada conversación del proyecto. {notes.length}{' '}
              caracteres.
            </p>
          </div>
        </div>

        <footer className="flex items-center gap-2 border-t border-zinc-800 px-5 py-3">
          {isEditing && onDelete && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={busy}
              className={`mr-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm disabled:opacity-50 ${
                confirmDelete
                  ? 'border-red-500/60 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                  : 'border-zinc-700 text-zinc-400 hover:bg-zinc-800 hover:text-red-400'
              }`}
            >
              {deleting ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Trash2 size={14} />
              )}
              {confirmDelete ? 'Confirmar eliminación' : 'Eliminar'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className={`rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 ${
              isEditing && onDelete ? '' : 'ml-auto'
            }`}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Guardar
          </button>
        </footer>
      </form>
    </div>
  );
}
