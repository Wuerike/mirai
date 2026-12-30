import { WindowRecoveryNotice } from './WindowRecoveryNotice'
import { windowAction } from './windowRecovery'
import { useLayoutEffect } from 'react'
import { appearance, colorOf, onAppearance } from './settings/appearance'
import { shortcut } from './settings/keyboard'
import { t } from './settings/text'
import { MiraiMark, IconButton } from './ui'

type Props = {
  resetLayout: () => void
  navigationVisible: boolean
  toggleNavigation: () => void
  explorerVisible: boolean
  toggleExplorer?: () => void
}

export function WindowTitleBar({resetLayout, navigationVisible, toggleNavigation, explorerVisible, toggleExplorer}: Props) {
  useLayoutEffect(() => {
    const setColors = window.mirai?.setTitleBarColors
    if (!setColors) return
    let lastPalette:string|undefined
    const sync = () => {
      // Profile confirmation and its file watcher can publish the same palette.
      // Keep explicit retries inside windowAction, independent of this guard.
      const palette=JSON.stringify(appearance())
      if(lastPalette===palette)return
      lastPalette=palette
      void windowAction('mirai:titleBarColors',()=>setColors(colorOf('--rail').slice(0,7), colorOf('--text').slice(0,7), colorOf('--accent').slice(0,7)))
    }
    sync()
    return onAppearance(sync)
  }, [])

  const navigationLabel = t(navigationVisible ? 'collapseLeftSidebar' : 'showLeftSidebar')
  const explorerLabel = t(explorerVisible ? 'collapseRightSidebar' : 'showRightSidebar')
  return <div className="window-titlebar" data-density="header">
    <div className="window-brand">
      <MiraiMark size={22}/>
      <WindowRecoveryNotice/>
    </div>
    <span className="window-caption">Mirai</span>
    <div className="window-actions">
      <IconButton data-reset-layout icon="layoutReset" label={t('resetLayout')} onClick={resetLayout}
        title={t('resetLayout')+' ('+shortcut('app.resetLayout','Mod+Alt+0')+')'}/>
      <IconButton data-nav-toggle icon={navigationVisible ? 'menuOpen' : 'menu'} label={navigationLabel}
        title={navigationLabel+' ('+shortcut('app.toggleNavigation','Mod+B')+')'}
        aria-controls="workspace-navigation" aria-expanded={navigationVisible} onClick={toggleNavigation}/>
      <IconButton data-explorer-toggle icon={explorerVisible ? 'panelOpen' : 'panel'} label={explorerLabel}
        title={explorerLabel+' ('+shortcut('app.toggleExplorer','Mod+Alt+B')+')'}
        aria-controls={toggleExplorer ? 'workspace-explorer' : undefined} aria-expanded={explorerVisible}
        disabled={!toggleExplorer} onClick={toggleExplorer}/>
    </div>
  </div>
}
