import {useState} from 'react'
import {exportSettings} from '../../../../packages/contracts/src/exportSettings'
import {profile} from './profile'
export function ExportSettings({commands}:{commands:()=>Promise<string[]>}){
 const [result,setResult]=useState<{text:string,omitted:string[],name:string}>()
 return <div className="settings-actions export-actions">{(['settings','keys'] as const).map(doc=>{
  const name=doc==='settings'?'settings.json':'keybindings.json'
  return <button type="button" data-export-preview={doc} key={doc} onClick={async()=>setResult({name,...exportSettings(doc,profile()[doc],await commands())})}>Exportar {name}</button>
 })}
 {result&&<div><p role="status" data-omitted>Omitidos · {result.omitted.join(', ')||'Nenhum'}</p>
 <a href={'data:application/json;charset=utf-8,'+encodeURIComponent(result.text)} download={result.name}>Salvar {result.name}</a></div>}</div>
}
