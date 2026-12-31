import {useState} from 'react'
import {MenuOption, MenuItem, Check, Button, MenuButton, ContextMenu} from './index'
import {t} from '../settings/text'
import {locale} from '../settings/locale'

export default {title:'Ações'}

export function Menus(){
  const [point,setPoint]=useState<{x:number;y:number}>()
  const [blocked,setBlocked]=useState(false)
  const [limit,setLimit]=useState(10)
  const label=t('moreActions')
  const items=(close:()=>void)=><>
    <MenuItem disabled={blocked} onClick={close}>{t('refresh')}<kbd>F5</kbd></MenuItem>
    <MenuItem disabled>{t('collapseFolders')}</MenuItem>
    <MenuItem disabled={blocked} onClick={close}>{t('searchFiles')}<kbd>Ctrl F</kbd></MenuItem>
  </>
  return <div className="actions">
    <MenuButton role="menu" label={label} button={label}>{items}</MenuButton>
    <Button onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();setPoint({x:rect.left,y:rect.bottom})}}>
      {locale()==='en'?'Context menu':'Menu de contexto'}
    </Button>
    <MenuButton label={locale()==='en'?'Limit':'Limite'} button={String(limit)}>
      {close=>[10,20].map(value=><MenuOption key={value} selected={limit===value} onClick={()=>{setLimit(value);close()}}>{value}</MenuOption>)}
    </MenuButton>
    <label><Check checked={blocked} onChange={event=>setBlocked(event.target.checked)}/>
      {locale()==='en'?'Disable all actions':'Desabilitar todas as ações'}
    </label>
    {point&&<ContextMenu {...point} label={label} onClose={()=>setPoint(undefined)}>{items(()=>setPoint(undefined))}</ContextMenu>}
  </div>
}
