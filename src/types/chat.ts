export type MessageRole = 'user' | 'assistant';

export type AIProvider = 'google' | 'openrouter_1' | 'openrouter_2';

export type MessageStatus = 'ok' | 'error';

export interface Conversation {
  id: string;
  title: string;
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
  created_at: string;
}
