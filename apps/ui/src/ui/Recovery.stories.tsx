import {Details} from '../tabs/TabRecoveryNotice'
import {useState} from 'react'
import {RecoveryLayer, Recovery, Dialog, DialogFooter, Input, Button, Notice} from './index'
import {t} from '../settings/text'

export default {title:'Composições'}

export function RecuperacaoEmDialogo(){
  const [open,setOpen]=useState(false)
  const [failed,fail]=useState(false)
  const [name,rename]=useState('summary.txt')
  const [details,showDetails]=useState(false)
  const [saved,setSaved]=useState('')
  const close=()=>{showDetails(false);fail(false);setOpen(false)}
  function save(){
    if(!failed){fail(true);return}
    setSaved(name)
    close()
  }
  const title=t('newFileName')
  return <>
    <Button onClick={()=>setOpen(true)}>{title}</Button>
    {saved&&<p role="status">{saved}</p>}
    {open&&<Dialog label={title} onClose={close}>
      <h2>{title}</h2>
      <Input value={name} aria-label={title} onChange={event=>{rename(event.target.value);fail(false)}}/>
      {failed&&<Recovery source={name}>
        <Notice tone="warn" actions={<>
          <Button onClick={save}>{t('tryAgain')}</Button>
          <Button variant="ghost" onClick={()=>showDetails(true)}>{t('tabDetails')}</Button>
        </>}>
          <p role="alert">{t('settingsSaveDenied')}</p>
        </Notice>
        {details&&<Details issue={{intent:'saveAs',operation:'files.create',cause:'EACCES',outcome:'unchanged',
          attempts:[{operation:'files.create',result:'failed'}]}} close={()=>showDetails(false)}/>}
      </Recovery>}
      <DialogFooter>
        <Button onClick={close}>{t('cancel')}</Button>
        <Button variant="primary" onClick={save}>{t('save')}</Button>
      </DialogFooter>
    </Dialog>}
  </>
}

export function RecuperacaoSimultanea(){
  const [tabs,showTabs]=useState(true)
  const [menu,showMenu]=useState(true)
  return <main style={{height:'min(500px, 88dvh)',position:'relative'}}>
    <RecoveryLayer>
      <div className="actions">
        <Button onClick={()=>showTabs(true)}>{t('tabIssueTitle')}</Button>
        <Button onClick={()=>showMenu(true)}>{t('windowIssues')}</Button>
      </div>
      {tabs&&<Recovery source={t('tabIssueTitle')}>
        <Notice tone="error" actions={<Button onClick={()=>showTabs(false)}>{t('tabCheck')}</Button>}>
          <p role="status">{t('tabOpenUnknown')}</p>
        </Notice>
      </Recovery>}
      {menu&&<Recovery source={t('windowIssues')}>
        <Notice tone="warn" actions={<Button onClick={()=>showMenu(false)}>{t('tryAgain')}</Button>}>
          <p role="status">{t('windowReadMenu')}</p>
        </Notice>
      </Recovery>}
    </RecoveryLayer>
  </main>
}
