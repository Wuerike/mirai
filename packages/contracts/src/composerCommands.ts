import type { ProviderName } from './protocol.ts'

export type ComposerPanel = typeof composerPanels[number]

export type PanelRequest = {panel: ComposerPanel; reconnect?: boolean}

const codexRemoved = ['plan','compact','goal','rename','logout']
const sessionChanges = [...codexRemoved,'new','clear','reset','resume','fork','rewind','login','exit','quit']
const removed:Record<ProviderName,ReadonlySet<string>> = {
  codex: new Set(codexRemoved),
  claude: new Set([...sessionChanges,'remote-control','rc','config','update-config','auto-mode-setup','autocompact','fast',
    'color','output-style','heapdump','reload-plugins','loop','workflow-launch-exec','fewer-permission-prompts']),
  copilot: new Set([...sessionChanges,'add-dir','remove-dir','cwd','allow-all','permissions','autopilot','escalate',
    'reset-allowed-tools','sandbox','remote','share','plugin','every','after','fleet','env']),
  antigravity: new Set([...sessionChanges,'mode','permissions','remote','share']),
  opencode: new Set([...sessionChanges,'undo','redo','share','unshare']),
}

export const composerPanels = ['mcp','skills','status','model'] as const

function panelName(provider:ProviderName,name:string) {
  if(provider==='claude'||provider==='copilot'){
    if(name==='usage'||name==='context'||provider==='copilot'&&name==='session')return 'status'
    if(provider==='claude'&&name==='effort')return 'model'
    if(provider==='claude'&&name==='reload-skills')return 'skills'
  }
  if(provider==='opencode'&&name==='mcps')return 'mcp'
  return composerPanels.find(panel=>panel===name)
}

// Only the first slash token belongs to the composer. Paths and inline mentions stay literal.
export function composerCommand(provider:ProviderName='claude',text:string):PanelRequest|'blocked'|'arguments'|undefined {
  const match=/^\/\s*(\S+)(?:\s+([\s\S]*))?$/.exec(text.trim())
  if(!match)return
  const name=match[1].toLowerCase()
  if(removed[provider].has(name))return 'blocked'
  const panel=panelName(provider,name)
  if(!panel)return
  const args=match[2]?.toLowerCase()
  if(!args)return {panel}
  if(panel==='mcp'){
    if(provider==='codex'&&args==='reconnect')return {panel,reconnect:true}
    if(provider==='codex'&&args==='verbose')return {panel}
    if(provider==='copilot'&&/^(list|show [a-z0-9_.:-]+)$/.test(args))return
  }
  return 'arguments'
}
