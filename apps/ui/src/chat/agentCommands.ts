import { appError, command, composerCommand, isRecord, providerNames, type ComposerPanel, type ProviderName,
  type SessionCommandCatalog, type TextKey } from '@mirai/contracts'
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
  const result=await window.mirai!.command(command('chat.commands',session.target,{connect,refresh,includeSkills}))
  if(!isRecord(result.context)||result.context.provider!==provider)throw appError('agentNativeCommandContextChanged')
  if(!Array.isArray(result.commands))throw appError('agentInvalidReply',providerNames[provider])
  const commands=result.commands.filter(isRecord).flatMap((entry):AgentCommand[]=>
    typeof entry.name==='string' && !composerCommand(provider, '/'+entry.name) ? [{name:entry.name,description:String(entry.description??''),
      argumentHint:String(entry.argumentHint??''),...isRecord(entry.skill)&&{skill:typeof entry.skill.path==='string'?{path:entry.skill.path}:{}}}] : [])
  return {commands,pending:result.status==='loading'?1:0}
}
