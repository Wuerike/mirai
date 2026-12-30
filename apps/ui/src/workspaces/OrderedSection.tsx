import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import {Button,Recovery,Notice} from '../ui'
import {Details} from '../tabs/TabRecoveryNotice'
import {loadOrder,orderedItems,persistOrder,reordered,type SidebarOrder} from './sidebarOrder'
import { t } from '../settings/text'

export type ReorderProps = ButtonHTMLAttributes<HTMLButtonElement> & {'data-drop'?:'before'|'after'}

const pending=new Map<string,SidebarOrder>()
export function visibleOrder(key:string){
  return pending.get(key)??loadOrder(key)
}

function OrderIssue({failure,retry}:{failure:NonNullable<SidebarOrder['failure']>;retry:()=>void}){
  const [details,show]=useState(false)
  const operation=failure==='save'||failure==='conflict'?'sidebar.order.save':'sidebar.order.read'
  const label={save:'sidebarOrderSave',read:'sidebarOrderRead',conflict:'sidebarOrderConflict',invalid:'sidebarOrderInvalid'} as const
  return <Recovery><div className="sidebar-order-issue" data-operation={operation}>
    <Notice tone="warn" actions={<>
      <Button size="sm" onClick={retry}>{t(failure==='invalid'?'sidebarOrderDefault':failure==='conflict'?'sidebarOrderUseSaved':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(label[failure])}</p>
    </Notice>
    {details&&<Details close={()=>show(false)} issue={{operation,intent:'sidebarOrder',cause:failure,
      outcome:failure==='save'?'unknown':failure==='conflict'?'changed':'unavailable',attempts:[{operation,result:'failed'}]}}/>}
  </div></Recovery>
}

export function useSidebarOrder<T>(storageKey:string, items:T[], identify:(item:T)=>string, promoted?:string) {
  const [state,setState]=useState(()=>({key:storageKey,value:visibleOrder(storageKey)}))
  const value=state.key===storageKey?state.value:visibleOrder(storageKey)
  if(state.key!==storageKey)setState({key:storageKey,value})
  function apply(next:SidebarOrder){
    if(next.failure==='save'||next.failure==='conflict')pending.set(storageKey,next)
    else pending.delete(storageKey)
    setState({key:storageKey,value:next})
  }
  function retry(){
    if(value.failure==='save'||value.failure==='invalid')apply(persistOrder(storageKey,value,value.keys))
    else apply(loadOrder(storageKey))
  }
  const issue=value.failure&&<OrderIssue failure={value.failure} retry={retry}/>
  const [dragging,setDragging] = useState<string>()
  const [dropTarget,setDropTarget] = useState<string>()
  const sorted = orderedItems(items,value.keys,identify)
  const manual = sorted.map(identify)
  const keys = promoted===undefined ? manual : manual.filter(key=>key!==promoted)
  const index = promoted===undefined ? -1 : manual.indexOf(promoted)
  if(index>0)sorted.unshift(...sorted.splice(index,1))

  function move(from:string,to:string) {
    const next=reordered(manual,from,to,promoted)
    if(next)apply(persistOrder(storageKey,value,next))
  }
  function endDrag(){
    setDragging(undefined)
    setDropTarget(undefined)
  }
  function controls(key:string):ReorderProps {
    if(key===promoted || keys.length<2 || value.failure&&value.failure!=='save')return {}
    const canDrop=dragging && dragging!==key
    return {
      draggable:true,
      'aria-keyshortcuts':'Alt+ArrowUp Alt+ArrowDown',
      'data-drop':canDrop && dropTarget===key ? (keys.indexOf(dragging)<keys.indexOf(key)?'after':'before') : undefined,
      onDragStart(event){
        event.dataTransfer.effectAllowed='move'
        event.dataTransfer.setData('application/x-mirai-sidebar',key)
        setDragging(key)
      },
      onDragEnd:endDrag,
      onDragOver(event){
        if(!canDrop)return
        event.preventDefault()
        event.dataTransfer.dropEffect='move'
        setDropTarget(key)
      },
      onDragLeave(event){
        if(!event.currentTarget.contains(event.relatedTarget as Node|null) && dropTarget===key)setDropTarget(undefined)
      },
      onDrop(event){
        if(!canDrop)return
        event.preventDefault()
        move(dragging,key)
        endDrag()
      },
      onKeyDown(event){
        if(!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !['ArrowUp','ArrowDown'].includes(event.key))return
        event.preventDefault()
        const target=keys[keys.indexOf(key)+(event.key==='ArrowUp'?-1:1)]
        if(!target)return
        const button=event.currentTarget
        move(key,target)
        requestAnimationFrame(()=>{button.focus({preventScroll:true});button.scrollIntoView({block:'nearest'})})
      }
    }
  }
  return { sorted,controls,issue }
}

export function OrderedSection<T>({scope,kind,items,identify,children}:{
  scope:string; kind:'sessions'|'terminals'; items:T[]; identify:(item:T)=>string
  children:(item:T,controls:ReorderProps)=>ReactNode
}) {
  const {sorted,controls,issue}=useSidebarOrder(`mirai.${kind}.order.v1.${scope}`,items,identify)
  if(!items.length)return null
  return <section className="nav-item-section" aria-label={kind==='terminals'?t('openTerminals'):t('sessions')}>
    <h3>{t(kind)}</h3>{issue}
    {sorted.map(item=>children(item,controls(identify(item))))}
  </section>
}
