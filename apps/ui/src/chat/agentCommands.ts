import {detailCall} from '../projects/projectDetails'
import { appError, command, composerCommand, isRecord, type ComposerPanel, type ProviderName,
  type Data, type SessionCommandCatalog, type TextKey } from '@mirai/contracts'
import type { Session } from '../navigation'

export type AgentCommand = SessionCommandCatalog['commands'][number]

export function panelHint(provider:ProviderName='claude',panel:ComposerPanel):TextKey {
  switch(panel){
    case 'model':return 'pickerTitle'
    case 'status':return 'composerStatusHint'
    case 'skills':return provider==='codex'?'codexSkillsHint':'agentSkillsHint'
    case 'mcp':return provider==='codex'?'codexMcpHint':provider==='claude'?'claudeMcpHint':'configuredMcpHint'
  }
}

export function commandRevision(session:Session) {
  return session.events.findLast(event=>event.kind==='chat.commands.changed'&&
    isRecord(event.payload.context)&&event.payload.context.provider===(session.provider??'claude'))?.sequence
}

export async function agentCommands(session:Session,connect:boolean,refresh:boolean,includeSkills=false) {
  const provider=session.provider??'claude'
  const result=await detailCall(req=>window.mirai!.command(req),command('chat.commands',session.target,{provider,connect,refresh,includeSkills}))
  return checkedCommands(result,provider)
}

export function checkedCommands(result:Data,provider:ProviderName){
  if(!isRecord(result.context)||result.context.provider!==provider)throw appError('agentNativeCommandContextChanged')
  if(!Array.isArray(result.commands)||!['loading','ready','empty'].some(status=>status===result.status)||
    (result.status==='ready')!==(result.commands.length>0))throw appError('invalidResponse')
  const commands:AgentCommand[]=[],names=new Set<string>()
  for(const entry of result.commands){
    if(!isRecord(entry)||typeof entry.name!=='string'||!entry.name.trim()||/[\s\0]/.test(entry.name)||
        names.has(entry.name)||entry.description!==undefined&&typeof entry.description!=='string'||
        entry.argumentHint!==undefined&&typeof entry.argumentHint!=='string'||
        entry.skill!==undefined&&(!isRecord(entry.skill)||entry.skill.path!==undefined&&typeof entry.skill.path!=='string'))
      throw appError('invalidResponse')
    names.add(entry.name)
    if(!composerCommand(provider,'/'+entry.name))commands.push({name:entry.name,description:String(entry.description??''),
      argumentHint:String(entry.argumentHint??''),...isRecord(entry.skill)&&{skill:typeof entry.skill.path==='string'?{path:entry.skill.path}:{}}})
  }
  return {commands,pending:result.status==='loading'?1:0}
}
