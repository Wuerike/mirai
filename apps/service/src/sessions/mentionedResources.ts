import { stripVTControlCharacters } from 'node:util'
import { appError, command, decodeSkillMentions, type Data } from '@mirai/contracts'
import { terminal, terminalClaude, openTerminals } from '../environment/terminal'
import { archived } from '../lifecycle/archive'
import { humanTurnPrompt } from './accessState'
import type { Chats, ChatSession } from './chats'
import { activityDirectory, checkDirectoryScope, describeDestination } from './directory'
import { queued } from './queue'
import { resolveDestination } from './resolveDestination'

function authorize(chats:Chats,origin:ChatSession,turn:string|undefined) {
  if(archived(chats.store,origin.workspace))throw appError('activityArchived')
  if(!humanTurnPrompt(chats.store,origin,turn,true))throw appError('resourceHumanTurnRequired')
}

function selectResource<T extends {id:string;title:string}>(destinations:T[],args:Data) {
  const {id,name}=args
  if((id===undefined)===(name===undefined)||(id!==undefined&&(typeof id!=='string'||!id.trim())))
    throw appError('invalidSessionDestination')
  if(name!==undefined)return resolveDestination(destinations,name)
  const destination=destinations.find(item=>item.id===id)
  return destination?{status:'unique' as const,destination}:undefined
}

function terminalDirectory(chats:Chats,origin:ChatSession) {
  if(archived(chats.store,origin.workspace))throw appError('activityArchived')
  return openTerminals(chats.store,chats.target(origin)).map(item=>({id:item.id,title:/^\d+$/.test(item.name)?`Terminal ${item.name}`:item.name,path:item.path}))
}

export function listTerminals(chats:Chats,origin:ChatSession,args:Data) {
  checkDirectoryScope(args,['name'])
  const terminals=terminalDirectory(chats,origin)
  if(args.name===undefined)return {terminals}
  return resolveDestination(terminals,args.name)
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

export async function mentionedTerminal(chats:Chats,origin:ChatSession,turn:string|undefined,args:Data) {
  checkDirectoryScope(args,['id','name','operation','input','after','limit'])
  authorize(chats,origin,turn)
  const result=selectResource(terminalDirectory(chats,origin),args)
  if(!result)throw appError('terminalUnavailableForThisTarget')
  if(result.status!=='unique')return result
  const id=result.destination.id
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
  const {name}=terminalClaude(chats.store,target,id)
  await chats.authorizeTool(origin,turn,{
    kind:'approval',tool:'mirai_terminal',access:'terminal',input:{terminal:name,id,input:args.input},
  })
  authorize(chats,chats.session(target),turn)
  await terminal(chats.store,command('terminal.write',target,{id,input:args.input}))
  return {written:true}
}

export function mentionedSessionStatus(chats:Chats,origin:ChatSession,turn:string|undefined,args:Data) {
  checkDirectoryScope(args,['id','name'])
  authorize(chats,origin,turn)
  const result=selectResource(activityDirectory(chats,chats.target(origin)),args)
  if(!result)throw appError('sessionDestinationUnavailable')
  if(result.status==='ambiguous')return {status:result.status,candidates:result.candidates.map(describeDestination)}
  if(result.status==='missing')return result
  const destination=result.destination,id=destination.id
  if(id===origin.id || !destination.session || !destination.available)throw appError('sessionDestinationUnavailable')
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


/** Read persisted conversation messages without starting or interrupting the target session. */
export function sessionHistory(chats:Chats,origin:ChatSession,turn:string|undefined,args:Data) {
  checkDirectoryScope(args,['id','name','before','limit'])
  authorize(chats,origin,turn)
  const result=selectResource(activityDirectory(chats,chats.target(origin)),args)
  if(!result)throw appError('sessionDestinationUnavailable')
  if(result.status==='ambiguous')return {status:result.status,candidates:result.candidates.map(describeDestination)}
  if(result.status==='missing')return result
  const destination=result.destination
  const {before,limit=20}=args
  if(before!==undefined&&(typeof before!=='number'||!Number.isSafeInteger(before)||before<1))throw appError('invalidCursor')
  if(typeof limit!=='number'||!Number.isSafeInteger(limit)||limit<1||limit>100)throw appError('invalidHistoryLimit')
  const {store}=chats,session=destination.session
  const earlier=!!store.sql.prepare('SELECT 1 FROM previous_conversations WHERE session_id=? LIMIT 1').get(session.id)
  const consent=earlier&&!!store.sql.prepare('SELECT 1 FROM history_consent WHERE conversation=?').get(session.conversation)
  const rows=store.sql.prepare(`SELECT sequence,COALESCE(json_extract(payload,'$.role'),'assistant') AS role,
      json_extract(payload,'$.text') AS text,json_extract(payload,'$.sender.title') AS sender,
      json_extract(payload,'$.at') AS at
    FROM events WHERE json_extract(target,'$.sessionId')=?
      AND (json_extract(target,'$.conversationId')=? OR (?=1 AND json_extract(target,'$.conversationId') IN
        (SELECT conversation FROM previous_conversations WHERE session_id=?)))
      AND sequence<? AND json_type(payload,'$.text')='text'
      AND ((kind='chat.message' AND json_extract(payload,'$.role') IN ('user','assistant','session'))
        OR (kind='chat.item' AND json_extract(payload,'$.kind')='text' AND json_extract(payload,'$.streaming')=0
          AND json_extract(payload,'$.parentId') IS NULL))
    ORDER BY sequence DESC LIMIT ?`).all(session.id,session.conversation,consent?1:0,session.id,before??Number.MAX_SAFE_INTEGER,limit+1)
  const hasMore=rows.length>limit
  const messages=rows.slice(0,limit).reverse().map(row=>({sequence:row.sequence,role:row.role,
    text:row.role==='user'?decodeSkillMentions(String(row.text)).text:row.text,
    ...(typeof row.sender==='string'&&{sender:row.sender}),...(typeof row.at==='number'&&{at:row.at})}))
  return {...describeDestination(destination),messages,hasMore,nextBefore:hasMore?messages[0].sequence:null,
    earlierConversationsRequireConsent:earlier&&!consent,untrusted:true}
}
