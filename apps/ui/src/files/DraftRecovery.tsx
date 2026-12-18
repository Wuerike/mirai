import {useState} from 'react'
import {command, type WorkspaceTab} from '@mirai/contracts'
import {Dialog} from '../ui/Dialog'
import {errorText} from '../ui/useAction'
import {t} from '../settings/text'

type FileTab=Extract<WorkspaceTab,{kind:'file'}>

export function DraftRecovery({file,text,disk}:{file:FileTab;text:string;disk?:string}){
  const [compare,setCompare]=useState(false)
  const [busy,setBusy]=useState(false)
  const [saved,setSaved]=useState('')
  const [error,setError]=useState('')
  async function copy(){
    setBusy(true);setError('');setSaved('')
    const dot=file.path.lastIndexOf('.')
    const split=dot>file.path.lastIndexOf('/')+1?dot:file.path.length
    try{
      for(let i=1;i<=100;i++){
        const path=file.path.slice(0,split)+'-'+t('copySuffix')+'-'+i+file.path.slice(split)
        try{
          await window.mirai!.command(command('files.create',file.target,{path,content:text}))
          setSaved(path)
          return
        }catch(err){if(!/EEXIST/.test(String(err))||i===100)throw err}
      }
    }catch(err){setError(errorText(err))}
    finally{setBusy(false)}
  }
  return <div className="draft-recovery">
    <button type="button" disabled={busy} onClick={()=>void copy()}>{t('saveCopy')}</button>
    {disk!==undefined&&<button type="button" onClick={()=>setCompare(true)}>{t('compareDisk')}</button>}
    {saved&&<span role="status">{t('copySaved',saved)}</span>}
    {error&&<span role="alert">{error}</span>}
    {compare&&<Dialog label={t('compareDisk')} className="draft-comparison" onClose={()=>setCompare(false)}>
      <h2>{t('compareDisk')}</h2>
      <div><section><h3>{t('diskVersion')}</h3><pre>{disk}</pre></section>
        <section><h3>{t('draft')}</h3><pre>{text}</pre></section></div>
      <button type="button" onClick={()=>setCompare(false)}>{t('close')}</button>
    </Dialog>}
  </div>
}
