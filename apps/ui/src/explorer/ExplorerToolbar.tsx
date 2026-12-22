import type { Ref } from 'react'
import { Icon } from '../Icon'
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { IconButton, Input, Toolbar } from '../ui'

type FileSearch = {
  field: Ref<HTMLInputElement>
  open: boolean
  query: string
  change: (query: string) => void
  start: () => void
  close: () => void
  collapse: () => void
}

/** Pesquisa e recolhimento só estão disponíveis na aba de arquivos. */
export function ExplorerToolbar({title, refresh, search}: {
  title: string
  refresh: () => void
  search?: FileSearch
}) {
  const label = search?.open ? t('closeFileSearch') : t('searchFiles')
  const key = search?.open ? shortcut('search.close', 'Escape') : shortcut('panel.find', 'Mod+F')
  return <div className="explorer-toolbar">
    {search?.open ? <div className="explorer-search">
      <Icon name="search"/>
      <Input ref={search.field} type="search" aria-label={t('searchAllRootsHint')}
        placeholder={t('fileSearchPlaceholder')} value={search.query} spellCheck={false} autoComplete="off"
        onChange={event => search.change(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault()
            search.close()
          }
        }}/>
    </div> : <p className="explorer-toolbar-title">{title}</p>}
    <Toolbar label={title}>
      {search && <IconButton icon={search.open ? 'close' : 'search'} label={label} title={label+' ('+key+')'}
        aria-pressed={search.open} onClick={search.open ? search.close : search.start}/>}
      <IconButton icon="refresh" label={t('refresh')} onClick={refresh}/>
      {search && <IconButton icon="collapse" label={t('collapseFolders')} onClick={search.collapse}/>}
    </Toolbar>
  </div>
}
