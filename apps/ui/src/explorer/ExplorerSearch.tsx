import type { Ref } from 'react'
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { IconButton, Input, Toolbar } from '../ui'

export function ExplorerSearch({field, query, change, close}: {
  field: Ref<HTMLInputElement>
  query: string
  change: (query: string) => void
  close: () => void
}) {
  return <div className="explorer-search">
    <Toolbar label={t('fileSearch')}>
      <Input ref={field} type="search" aria-label={t('searchAllRootsHint')}
        placeholder={t('fileSearchPlaceholder')} value={query} spellCheck={false} autoComplete="off"
        onChange={event => change(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            close()
          }
        }}/>
      <IconButton icon="close" label={t('closeFileSearch')}
        title={t('closeFileSearch')+' ('+shortcut('search.close','Escape')+')'} onClick={close}/>
    </Toolbar>
  </div>
}
