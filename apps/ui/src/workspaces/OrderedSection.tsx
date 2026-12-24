import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { moveItem, orderedItems, readOrder } from './sidebarOrder'
import { t } from '../settings/text'

export type ReorderProps = ButtonHTMLAttributes<HTMLButtonElement> & {'data-drop'?:'before'|'after'}

export function useSidebarOrder<T>(storageKey:string, items:T[], identify:(item:T)=>string, promoted?:string) {
  const [order,setOrder] = useState(()=>readOrder(localStorage,storageKey))
  const [dragging,setDragging] = useState<string>()
  const [dropTarget,setDropTarget] = useState<string>()
  const sorted = orderedItems(items,order,identify)
  const manual = sorted.map(identify)
  const keys = promoted===undefined ? manual : manual.filter(key=>key!==promoted)
  const index = promoted===undefined ? -1 : manual.indexOf(promoted)
  if(index>0)sorted.unshift(...sorted.splice(index,1))

  function move(from:string,to:string) {
    const next=moveItem(localStorage,storageKey,manual,from,to,promoted)
    if(next)setOrder(next)
  }
  function endDrag(){
    setDragging(undefined)
    setDropTarget(undefined)
  }
  function controls(key:string):ReorderProps {
    if(key===promoted || keys.length<2)return {}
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
  return { sorted,controls }
}

export function OrderedSection<T>({scope,kind,items,identify,children}:{
  scope:string; kind:'sessions'|'terminals'; items:T[]; identify:(item:T)=>string
  children:(item:T,controls:ReorderProps)=>ReactNode
}) {
  const {sorted,controls}=useSidebarOrder(`mirai.${kind}.order.v1.${scope}`,items,identify)
  if(!items.length)return null
  return <section className="nav-item-section" aria-label={kind==='terminals'?t('openTerminals'):t('sessions')}>
    <h3>{t(kind)}</h3>
    {sorted.map(item=>children(item,controls(identify(item))))}
  </section>
}
