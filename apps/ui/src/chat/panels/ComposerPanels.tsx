import type { CodexSkill, PanelRequest } from '@mirai/contracts'
import { AnchoredPanel, IconButton, RecoveryLayer } from '../../ui'
import { t } from '../../settings/text'
import type { Session } from '../../navigation'
import { panelHint } from '../agentCommands'
import type { SkillCatalog } from '../useCodexComposer'
import { NativeSkills, Skills } from './SkillsPanel'
import { McpPanel } from './McpPanel'
import { StatusPanel } from './StatusPanel'

const panelTitles = {mcp: 'composerMcp', skills: 'codexSkills', status: 'composerStatus'} as const

export function ComposerPanels({open, session, catalog, close, insert, insertCommand}: {
  open: PanelRequest; session: Session; catalog: SkillCatalog; close: () => void
  insert: (skill: CodexSkill) => void; insertCommand: (text:string) => void
}) {
  const codex=session.provider==='codex'
  if(open.panel==='model')return null
  const title = t(!codex&&open.panel==='skills'?'agentSkills':panelTitles[open.panel])
  return <AnchoredPanel key={open.panel} onDismiss={close} className={`agent-panel agent-${open.panel}`} label={title}
    onKeyDown={event => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && (event.repeat || event.target instanceof HTMLInputElement)) event.preventDefault()
    }}>
    <header><div><h2>{title}</h2><small>{t(panelHint(session.provider,open.panel))}</small></div>
      <IconButton icon="close" data-agent-close data-panel-focus={open.panel!=='skills'||session.provider==='opencode'&&session.accessMode!=='full-access'||undefined} label={t('close')} onClick={close}/>
    </header>
    <RecoveryLayer localSource>
    {open.panel === 'skills' ? codex ? <Skills catalog={{...catalog,skills:catalog.panelSkills}} insert={insert}/> :
      <NativeSkills session={session} insert={insertCommand}/> :
      open.panel === 'mcp' ? <McpPanel insert={insertCommand} session={session} reconnect={open.reconnect}/> : <StatusPanel session={session}/>}
    </RecoveryLayer>
  </AnchoredPanel>
}
