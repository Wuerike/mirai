import {useState} from 'react'
import {Checks} from './Checks'
import {Button, ConfirmDialog} from '../ui'
import {t} from '../settings/text'
import {locale} from '../settings/locale'

export default {title:'Ações'}

export function Comentarios(){
  const en=locale()==='en'
  return <Checks project={()=>{}} refresh={()=>{}} info={{
    pr:{number:12,draft:false,state:'OPEN',title:en?'Update documentation':'Atualizar documentação',url:'https://example.org/pull/12'},
    comments:[
      {kind:'comment',author:'Ana',bot:false,body:en?'Looks good':'Aprovado',url:null},
      {kind:'comment',author:'CI',bot:true,body:en?'Tests passed':'Testes aprovados',url:null},
    ],
  }}/>
}

export function AbortarMerge(){
  const [open,show]=useState(false)
  const [aborted,finish]=useState(false)
  return <section data-density="compact">
    <p>{aborted?t('baseCurrent'):t('baseRemaining',1)}</p>
    <Button onClick={()=>{finish(false);show(true)}}>{t('baseAbort')}</Button>
    {open&&<ConfirmDialog title={t('baseAbort')} confirm={t('baseAbort')} tone="danger"
      onClose={()=>show(false)} onConfirm={()=>{show(false);finish(true)}}>
      {t('baseAbortWarning')}
    </ConfirmDialog>}
  </section>
}
