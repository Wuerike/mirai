import {hasTabAxis, type TabLayout} from '@mirai/contracts'
import {useLayoutEffect,useState} from 'react'
import {panelGap,rail} from '../SidebarResizer'

const paneWidth=438+2 // usable chat width and both borders

export function usePaneSize(layout:TabLayout|undefined,windowWidth:number) {
  const rows=hasTabAxis(layout?.split,'rows')
  const [gutter,setGutter]=useState(0)
  useLayoutEffect(()=>{
    if(!rows)return
    // Stacked conversations may need an outer scrollbar as well as the history.
    const probe=document.createElement('div')
    probe.style.cssText='position:fixed;visibility:hidden;overflow:scroll;width:100px;height:100px'
    document.body.append(probe)
    setGutter(probe.offsetWidth-probe.clientWidth)
    probe.remove()
  },[rows])
  const minimum=paneWidth+(rows?gutter:0)
  const pair=minimum*2+panelGap
  const available=windowWidth-rail-3*panelGap
  const allowSplit=available>=pair
  const required=layout?.split ? (allowSplit ? pair : available) : paneWidth
  return {minimum,required,allowSplit}
}
