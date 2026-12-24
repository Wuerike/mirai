import { useRef, useState } from 'react'
import { Icon } from '../Icon'
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { ContextMenu, IconButton, MenuItem } from '../ui'
import { badgeText, type checksDot, type SavedView } from './rules'

export type ExplorerTab = SavedView['tab']
const tabs = [
  { id: 'files', icon: 'files' },
  { id: 'changes', icon: 'branch' },
  { id: 'checks', icon: 'checkCircle' },
] as const

export function ExplorerTabs({selected, select, changed, dot, collapse, find, collapseFolders}: {
  selected: ExplorerTab
  select: (tab: ExplorerTab) => void
  changed: number
  dot?: ReturnType<typeof checksDot>
  collapse: () => void
  find: () => void
  collapseFolders: () => void
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const [menu,setMenu] = useState<{x:number; y:number}>()
  return <header className="explorer-heading">
    <div role="tablist" aria-label={t('activityPanel')} className="explorer-tabs">
      {tabs.map(({id, icon}, i) => {
        const label = t(id)
        const badge = id === 'changes' && badgeText(changed)
        const status = id === 'checks' && dot
        const name = status ? label + ': ' + t(status === 'failed' ? 'someChecksFailed' : 'checksRunning')
          : badge ? label + ' ' + badge : label
        return <button key={id} ref={el => { refs.current[i] = el }} type="button" role="tab"
          className="explorer-tab panel-tab" aria-selected={selected === id} tabIndex={selected === id ? 0 : -1}
          aria-label={name} title={label}
          aria-description={badge ? changed + ' ' + t(changed === 1 ? 'changedFile' : 'changedFiles') : undefined}
          onClick={() => select(id)}
          onContextMenu={id === 'files' ? event => {
            event.preventDefault()
            const point = {x:event.clientX, y:event.clientY}
            // On Linux, contextmenu can precede pointerup, which dismisses an open popover.
            if (event.buttons) window.addEventListener('pointerup', () => setMenu(point), {once:true})
            else setMenu(point)
          } : undefined}
          onKeyDown={event => {
            if (id === 'files' && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
              event.preventDefault()
              const box = event.currentTarget.getBoundingClientRect()
              setMenu({x:box.left, y:box.bottom})
              return
            }
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return
            const next = event.key === 'ArrowRight' ? (i + 1) % tabs.length : event.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length
              : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
            if (next < 0) return
            event.preventDefault()
            select(tabs[next].id)
            refs.current[next]?.focus()
          }}>
          <span className="explorer-tab-icon">
            <Icon name={icon}/>
            {status && <span className={'explorer-dot ' + status} aria-hidden="true"/>}
          </span>
          <span className="explorer-tab-label">{label}</span>
          {badge && <>{' '}<span className="explorer-badge" aria-hidden="true">{badge}</span></>}
        </button>
      })}
    </div>
    <IconButton icon="panel" label={t('collapseExplorer')} title={t('collapseExplorer')+' ('+shortcut('app.toggleExplorer','Mod+Alt+B')+')'} onClick={collapse}/>
    {menu && <ContextMenu {...menu} label={t('files')} onClose={() => setMenu(undefined)}>
      <MenuItem onClick={() => { if (selected !== 'files') select('files'); find() }}>
        <span>{t('searchFiles')}</span><kbd>{shortcut('panel.find','Mod+F')}</kbd>
      </MenuItem>
      <MenuItem onClick={collapseFolders}>{t('collapseFolders')}</MenuItem>
    </ContextMenu>}
  </header>
}
