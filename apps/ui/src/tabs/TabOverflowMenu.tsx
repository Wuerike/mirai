import { useLayoutEffect, useRef, type ComponentProps, type KeyboardEvent, type RefObject } from 'react'
import type { WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { t } from '../settings/text'
import { MenuButton, MenuItem } from '../ui'

type Item={
  tab:WorkspaceTab;id:string;title:string;icon:ComponentProps<typeof Icon>['name']
  detail?:string;modified:boolean;closeLabel:string;closeTitle:string
}
type Props={
  items:Item[];hidden:{left:number;right:number};list:RefObject<HTMLDivElement|null>
  open:(item:Item)=>void;close:(id:string)=>void
}

// Moving down the list must never turn an open action into a close action.
function navigate(event:KeyboardEvent<HTMLFieldSetElement>){
  const menu=event.currentTarget.closest('[role=menu]')
  const button=event.target
  if(!menu||!(button instanceof HTMLButtonElement))return
  const rows=Array.from(menu.querySelectorAll('.tab-menu-row'))
  const index=rows.findIndex(row=>row.contains(button))
  if(index<0)return
  let row=index,column=button.matches(':last-child')?1:0
  switch(event.key){
    case 'ArrowDown':row=(index+1)%rows.length;break
    case 'ArrowUp':row=(index+rows.length-1)%rows.length;break
    case 'Home':row=0;break
    case 'End':row=rows.length-1;break
    case 'ArrowLeft':column=0;break
    case 'ArrowRight':column=1;break
    default:return
  }
  event.preventDefault()
  rows[row].querySelectorAll('button')[column]?.focus()
}

export function TabOverflowMenu({items,hidden,list,open,close}:Props){
  const popup=useRef<HTMLDivElement|null>(null)
  const pending=useRef<{id:string;index:number}>(undefined)
  // Closing a tab is asynchronous. Keep keyboard focus on the next X after the strip reflows.
  useLayoutEffect(()=>{
    const intent=pending.current
    if(!intent||items.some(item=>item.id===intent.id))return
    const frame=requestAnimationFrame(()=>{
      pending.current=undefined
      if(document.activeElement!==document.body)return
      const buttons=popup.current?.querySelectorAll<HTMLButtonElement>('.tab-menu-row > button:last-child')
      const next=buttons?.[Math.min(intent.index,buttons.length-1)]
      if(next)next.focus()
      else list.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus({preventScroll:true})
    })
    return ()=>cancelAnimationFrame(frame)
  },[items,list])

  const {left,right}=hidden
  if(!left&&!right)return null
  const groups=[
    {side:'left',label:t('tabsOnLeft',left),items:items.slice(0,left),offset:0},
    {side:'right',label:t('tabsOnRight',right),items:items.slice(items.length-right),offset:left},
  ]
  return <MenuButton label={t('hiddenTabs')} title={t('hiddenTabs')} buttonLabel={t('hiddenTabs')}
    role="menu" className="icon-button" button={<Icon name="chevron"/>} menuClassName="hidden-tabs"
    popupRef={element=>{popup.current=element}} onClose={()=>{pending.current=undefined}}>
    {dismiss=>groups.map(group=>group.items.length>0&&<fieldset key={group.side} data-side={group.side} onKeyDown={navigate}>
      <legend className="menu-note">{group.label}</legend>
      {group.items.map((item,index)=><div key={item.id} className="tab-menu-row menu-group">
        <MenuItem title={item.detail??item.title} onClick={()=>{dismiss();open(item)}}>
          <Icon name={item.icon}/>
          <span><strong>{item.title}{item.modified&&t('unsavedTabSuffix')}</strong>
            {item.detail&&item.detail!==item.title&&<small>{item.detail}</small>}
          </span>
        </MenuItem>
        <MenuItem aria-label={item.closeLabel} title={item.closeTitle} onClick={()=>{
          if(item.modified||item.tab.kind==='untitled')dismiss()
          else pending.current={id:item.id,index:group.offset+index}
          close(item.id)
        }}><Icon name="close"/></MenuItem>
      </div>)}
    </fieldset>)}
  </MenuButton>
}
