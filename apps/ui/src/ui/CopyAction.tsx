import {useState} from 'react'
import {Button} from './Button'
import {t} from '../settings/text'

/** Copying is independent of dismissing a conflict or applying the edit. */
export function CopyAction({text,label}:{text:string;label:string}){
  const [result,setResult]=useState<{text:string;ok:boolean}>()
  async function copy(){
    try{await navigator.clipboard.writeText(text);setResult({text,ok:true})}
    catch{setResult({text,ok:false})}
  }
  return <>
    <Button size="sm" data-copy-edit onClick={()=>void copy()}>{label}</Button>
    {result?.text===text&&<span role="status">{t(result.ok?'copied':'editCopyFailed')}</span>}
  </>
}
