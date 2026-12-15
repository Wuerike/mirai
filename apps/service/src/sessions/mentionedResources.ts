import { stripVTControlCharacters } from 'node:util'
import { appError, command, mentionsResource, type Data, type MentionResource } from '@mirai/contracts'
import { terminal, terminalClaude } from '../environment/terminal'
import { archived } from '../lifecycle/archive'
import { humanTurnPrompt } from './accessState'
import type { Chats, ChatSession } from './delegate'
import { activityDirectory, checkDirectoryScope, describeDestination } from './directory'
import { queued } from './queue'
import { accessUnchanged, type ProviderAccess } from '../providers/provider'

function authorize(chats:Chats,origin:ChatSession,turn:string|undefined,kind:MentionResource,id:unknown) {
  if(archived(chats.store,origin.workspace))throw appError('activityArchived')
  const prompt=humanTurnPrompt(chats.store,origin,turn,true)
  if(typeof id!=='string' || !prompt || !mentionsResource(prompt.text,kind,id))
    throw appError('resourceMentionRequired')
  return id
}

/** Terminal cursors count UTF-16 units, as they do for the UI terminal stream. */
export function terminalOutput(output:string,end:number,after?:number,limit=8192) {
  const available=end-output.length
  const bytes=Buffer.from(output)
  const tail=after===undefined
  let start=0, stop=bytes.length
  if(tail && bytes.length>limit){
    start=bytes.length-limit
    while((bytes[start]&0xc0)===0x80)start++
  }else if(!tail && bytes.length>limit){
    stop=limit
    while((bytes[stop]&0xc0)===0x80)stop--
  }
  const raw=bytes.subarray(start,stop).toString()
  return {
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strip remaining terminal control bytes while preserving text layout.
    output:stripVTControlCharacters(raw).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g,''),
    start:available+bytes.subarray(0,start).toString().length,
    next:available+bytes.subarray(0,stop).toString().length, end,
    truncated:start>0 || (!tail && after<available),
    untrusted:true,
  }
}

export async function mentionedTerminal(chats:Chats,origin:ChatSession,turn:string|undefined,args:Data,access:()=>ProviderAccess) {
  checkDirectoryScope(args,['id','operation','input','after','limit'])
  const id=authorize(chats,origin,turn,'terminal',args.id)
  const target=chats.target(origin)
  if(args.operation==='read') {
    const {after,limit}=args
    if(after!==undefined && (typeof after!=='number' || !Number.isSafeInteger(after) || after<0))throw appError('invalidCursor')
    if(limit!==undefined && (typeof limit!=='number' || !Number.isSafeInteger(limit) || limit<4 || limit>32768))
      throw appError('invalidTerminalInput')
    const result=await terminal(chats.store,command('terminal.read',target,{id,after}))
    if(!('output' in result) || typeof result.output!=='string' || typeof result.end!=='number')throw appError('terminalUnavailableForThisTarget')
    return {...terminalOutput(result.output,result.end,after,limit),exitCode:result.exitCode}
  }
  if(args.operation!=='write' || typeof args.input!=='string' || !args.input || Buffer.byteLength(args.input)>32768)
    throw appError('invalidTerminalInput')
  const before=access()
  if(before.mode==='read-only')throw appError('sessionReadOnly',id)
  const {claude,name}=terminalClaude(chats.store,target,id)
  if(before.mode!=='full-access' || before.mediated || (claude && !claude.endedAt)){
    const answer=await chats.requests.open({...target,turnId:turn},{
      kind:'approval',tool:'mirai_terminal',input:{terminal:name,id,input:args.input},grantable:false,
    })
    if(answer.decision!=='allow' || !accessUnchanged(before,access()))throw appError('terminalWriteDenied')
    authorize(chats,chats.session(target),turn,'terminal',id)
  }
  await terminal(chats.store,command('terminal.write',target,{id,input:args.input}))
  return {written:true}
}

export function mentionedSessionStatus(chats:Chats,origin:ChatSession,turn:string|undefined,args:Data) {
  checkDirectoryScope(args,['id'])
  const id=authorize(chats,origin,turn,'session',args.id)
  const destination=activityDirectory(chats,chats.target(origin)).find(item=>item.id===id)
  if(id===origin.id || !destination?.session || !destination.available)throw appError('sessionDestinationUnavailable')
  const {store}=chats
  const recipient=chats.target(destination.session)
  const turnState=store.sql.prepare(`SELECT kind FROM events WHERE json_extract(target,'$.sessionId')=? AND
    json_extract(target,'$.conversationId')=? AND kind IN ('turn.started','turn.completed') ORDER BY sequence DESC LIMIT 1`)
    .get(id,recipient.conversationId!)
  const pending=store.sql.prepare(`SELECT COUNT(*) AS count,
    COUNT(*) FILTER (WHERE json_extract(payload,'$.kind')='approval') AS approvals
    FROM events WHERE sequence IN (SELECT MAX(sequence) FROM events WHERE kind='chat.request'
      AND json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?
      GROUP BY json_extract(payload,'$.requestId')) AND json_extract(payload,'$.state')='pending'`)
    .get(id,recipient.conversationId!)
  const last=store.sql.prepare(`SELECT substr(json_extract(payload,'$.text'),1,4000) AS text FROM events
    WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=? AND (
      kind='chat.message' AND json_extract(payload,'$.role')='assistant' OR kind='chat.item' AND json_extract(payload,'$.kind')='text'
        AND json_extract(payload,'$.streaming')=0 AND json_extract(payload,'$.parentId') IS NULL)
    ORDER BY sequence DESC LIMIT 1`).get(id,recipient.conversationId!)
  const waiting=queued(store,recipient)
  return {...describeDestination(destination),running:turnState?.kind==='turn.started',
    awaitingApproval:Number(pending?.approvals)>0,pendingRequests:Number(pending?.count ?? 0),
    queuedMessages:waiting.length,queuePaused:waiting.some(item=>item.paused),lastAssistantMessage:last?.text ?? null,untrusted:true}
}
