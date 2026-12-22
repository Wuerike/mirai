import type {KeyboardEvent} from 'react'

export function moveMenuFocus(event:KeyboardEvent,items:HTMLButtonElement[]){
  if(!items.length)return
  const at=items.indexOf(document.activeElement as HTMLButtonElement)
  const next=event.key==='ArrowDown' ? (at+1)%items.length : event.key==='ArrowUp' ? (at<=0?items.length-1:at-1)
    : event.key==='Home' ? 0 : event.key==='End' ? items.length-1 : -1
  if(next<0)return
  event.preventDefault()
  items[next].focus()
}
