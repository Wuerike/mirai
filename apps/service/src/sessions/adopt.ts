import { appError } from "@mirai/contracts"
import { isAbsolute, relative, sep } from 'node:path'
import { realpath } from 'node:fs/promises'
import { getClaudeSession, listClaudeSessions } from '../providers/claudeHistory'
import { command, isTarget, sessionAccessMode, type Command, type Data, type Target } from '@mirai/contracts'
import { terminalClaude } from '../environment/terminal'
import { archived } from '../lifecycle/archive'
import { createBranch } from './branch'
import { textField, type Chats } from './delegate'


/**
 * `chat.adopt {terminalId, accessMode?}`: the Claude Code conversation started in a Mirai terminal goes on in a new
 * branch session. Refused with `claude_running` while Claude Code still runs there (two writers corrupt it).
 */
export async function adopt(chats: Chats, request: Command): Promise<Data> {
  const done=chats.store.receipt(request)
  async function resume(target:Target) {
    if(chats.session(target,true).ended_at!==null)await chats.changeSession(command('session.resume',target,{},'resume-'+request.operationId))
    return {target}
  }
  if(done&&isTarget(done.target))return resume(done.target)
  const { claude, path, target } = terminalClaude(chats.store, request.target, textField(request.payload.terminalId, 'Terminal'))
  const workspace = target.workspaceId
  if (!workspace) throw appError('terminalOutsideAnActivity')
  if (archived(chats.store, workspace)) throw appError('activityArchived')
  if (!claude) throw appError('terminalClaudeNotFound')
  if (claude.endedAt === undefined) throw Error('claude_running')
  const [cwd,base]=await Promise.all([realpath(claude.cwd??path),realpath(path)])
  const location=relative(base,cwd)
  if(isAbsolute(location)||location==='..'||location.startsWith('..'+sep))throw appError('theClaudeConversationInThisTerminalRunsOutside')
  let info=claude.sessionId?await getClaudeSession(cwd,claude.sessionId):undefined
  if(!claude.sessionId){
    const owned=new Set(chats.store.sql.prepare("SELECT thread_id FROM native_conversations WHERE provider='claude'").all().map(r=>r.thread_id))
    const candidates=(await listClaudeSessions(cwd,process.env,claude.startedAt,claude.endedAt+5000))
      .filter(session=>!owned.has(session.sessionId))
    if(candidates.length===1)info=candidates[0]
  }
  if(!info)throw appError('terminalClaudeNotFound')
  const name=(info.customTitle||info.summary||'').replace(/\s+/g,' ').trim()
  const adopted=await createBranch(chats,request,{workspace,cwd,thread:info.sessionId,terminal:true,
    accessMode:sessionAccessMode(request.payload.accessMode,'workspace-write'),
    title:name?(name.length>60?`${name.slice(0,59)}…`:name):'Conversa do terminal',...!name&&{titleSource:{kind:'terminal'}}})
  if(!isTarget(adopted.target))throw appError('terminalClaudeNotFound')
  return resume(adopted.target)
}
