import { Button } from '../ui'
import {t} from './text'
import {useState} from 'react'
import {exportSettings} from '../../../../packages/contracts/src/exportSettings'
import {profile} from './profile'
import {baseRules} from './keymap'
import {commandRows} from './keyboard'
import {conditionKeys} from '../../../../packages/contracts/src/when'
export function ExportSettings({commands}:{commands:()=>Promise<string[]>}){
 const [result,setResult]=useState<{text:string,omitted:string[],name:string}>()
 return <div className="settings-actions export-actions">{(['settings','keys'] as const).map(doc=>{
  const name=doc==='settings'?'settings.json':'keybindings.json'
  return <Button data-export-preview={doc} key={doc} onClick={async()=>setResult({name,...exportSettings(doc,profile()[doc],await commands(),[...new Set(['editorTextFocus','editorReadonly','editorFocus','terminalFocus','inputFocus','filesExplorerFocus','editorLangId',...baseRules(commandRows()).flatMap(rule=>conditionKeys(rule.when)??[])])])})}>{t('exportFileAction')} {name}</Button>
 })}
 {result&&<div><p role="status" data-omitted>{t('omittedItems')} · {result.omitted.join(', ')||t('nothingOmitted')}</p>
 <a href={'data:application/json;charset=utf-8,'+encodeURIComponent(result.text)} download={result.name}>{t('save')} {result.name}</a></div>}</div>
}
