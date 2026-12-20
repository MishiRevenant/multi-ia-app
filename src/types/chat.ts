export type MessageRole = 'user' | 'assistant';

export type AIProvider = 'google' | 'openrouter_1' | 'openrouter_2';

export type MessageStatus = 'ok' | 'error';

export interface Project {
  id: string;
  name: string;
  description: string | null;
  system_instructions: string | null;
  context_notes: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  project_id?: string | null;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: MessageRole;
  provider: AIProvider | null;
  model_name: string | null;
  content: string;
  latency_ms: number | null;
  status: MessageStatus;
  is_favorite?: boolean;
  created_at: string;
}
