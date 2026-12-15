export interface SessionMessageSender {
  sessionId: string
  title: string
}

export function sessionMessageSender(value: unknown): SessionMessageSender | undefined {
  if (typeof value !== 'object' || value === null || !('sessionId' in value) || !('title' in value) ||
      typeof value.sessionId !== 'string' || typeof value.title !== 'string') return undefined
  return { sessionId: value.sessionId, title: value.title }
}
