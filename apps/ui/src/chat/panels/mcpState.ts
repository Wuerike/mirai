import { isRecord, type Event, type McpServer, type SessionCommandContext } from '@mirai/contracts'

export const serverKey = (server:McpServer) => JSON.stringify([server.name,server.environmentId])

export function loginOutcome(events:Event[], context:SessionCommandContext, after:number,server:Pick<McpServer,'name'|'environmentId'>) {
  return events.findLast(event=>{
    const source=event.payload.context
    return event.sequence>after && event.kind==='chat.codexComposer.changed' &&
      event.payload.panel==='mcp' && ['complete','failed'].includes(String(event.payload.login)) &&
      event.payload.serverName===server.name && event.payload.environmentId===server.environmentId &&
      isRecord(source) && source.provider===context.provider &&
      source.connectionId===context.connectionId && source.threadId===context.threadId
  })?.payload.login
}
