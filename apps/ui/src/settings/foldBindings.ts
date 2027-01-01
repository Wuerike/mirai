import {platformKey,type Binding} from './keymap'
import {t} from './text'

// Accept both releasing the modifier after K and holding it through the second key.
export function foldBindings(scope:'markdown'|'monaco',levels:number){
  const rows:Binding[]=[]
  for(const key of ['J',...Array.from({length:levels+1},(_,i)=>String(i))]){
    const command=key==='J'?'editor.unfoldAll':key==='0'?'editor.foldAll':'editor.foldLevel'+key
    const label=key==='J'?t('unfoldAll'):key==='0'?t('foldAll'):t('foldLevel',key)
    for(const suffix of [key,'Mod+'+key]){
      const defaultKey=platformKey('Mod+K '+suffix)
      const id=scope==='markdown'?'markdown:'+command:'monaco:'+command+':'+defaultKey
      rows.push({id,scope,command,defaultKey,label,when:'editorTextFocus && foldingEnabled'})
    }
  }
  return rows
}
