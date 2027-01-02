import { sessionKey, type WorkspaceTab } from '@mirai/contracts'
import { baseName } from '../explorer/tree'
import { untitledTitle } from '../files/editorDrafts'
import type { Session } from '../navigation'
import { t } from '../settings/text'

export function tabTitle(tab: WorkspaceTab, sessions: Session[]) {
  if (tab.kind === 'file') return baseName(tab.path)
  if (tab.kind === 'untitled') return untitledTitle(tab) || t('untitledFileName', tab.number)
  if (tab.kind === 'session') return sessions.find(s => s.key === sessionKey(tab.target))?.title ?? t('session')
  if (tab.kind === 'subagent') return tab.name || t('subagent')
  if (tab.kind === 'diff' && tab.file) return `Diff · ${baseName(tab.file)}`
  return `${tab.kind === 'terminal' ? 'Terminal' : 'Diff'} · ${tab.name}`
}
