import { isRecord, type Event, type McpServer, type SessionCommandContext } from '@mirai/contracts'

export const serverKey = (server:McpServer) => JSON.stringify([server.name,server.environmentId])

export function loginOutcome(events:Event[], context:SessionCommandContext, after:number) {
  return events.findLast(event=>{
    const source=event.payload.context
    return event.sequence>after && event.kind==='chat.codexComposer.changed' &&
      event.payload.panel==='mcp' && !!event.payload.login && isRecord(source) &&
      source.connectionId===context.connectionId && source.threadId===context.threadId
  })?.payload.login
}
