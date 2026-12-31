import {useState} from 'react'
import {Button, ConfirmDialog} from './index'
import {locale} from '../settings/locale'

export default {title:'Ações'}

export function Confirmacao(){
  const [open,setOpen]=useState(false)
  const [removed,setRemoved]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string>()
  const en=locale()==='en'
  const action=en?'Remove project':'Remover projeto'
  function confirm(){
    setBusy(true)
    setTimeout(()=>{
      setBusy(false)
      if(!error)setError(en?'Project in use. Try again.':'Projeto em uso. Tente novamente.')
      else {setOpen(false);setRemoved(true)}
    },800)
  }
  return <>
    <Button variant="danger" disabled={removed} onClick={()=>{setError(undefined);setOpen(true)}}>{action}</Button>
    {open&&<ConfirmDialog title={action+'?'} tone="danger" confirm={action} onClose={()=>setOpen(false)} busy={busy} error={error} onConfirm={confirm}>
      <p>{en?'The files will remain on disk.':'Os arquivos continuarão no disco.'}</p>
    </ConfirmDialog>}
    {removed&&<p role="status">{en?'Project removed':'Projeto removido'}</p>}
  </>
}
