import { isRecord, tabKey, type WorkspaceTab } from './protocol.ts'

export type TabGroupId = 'primary' | 'secondary'
export type TabGroup = {id:TabGroupId; keys:string[]; selected:string|null}
export type TabLayout = {groups:TabGroup[]; focus:TabGroupId; ratio:number}
export type TabStrip = {tabs:WorkspaceTab[]; selected:string|null; revision:number; layout?:TabLayout}
export type TabAnchor = {key:string; edge:'before'|'after'}

export function layoutFor(state:TabStrip):TabLayout {
  return state.layout ?? {groups:[{id:'primary',keys:state.tabs.map(tabKey),selected:state.selected}],focus:'primary',ratio:.5}
}

export function validTabLayout(tabs:WorkspaceTab[],value:unknown):value is TabLayout {
  if(!isRecord(value) || !Array.isArray(value.groups) || value.groups.length<1 || value.groups.length>2 ||
    typeof value.ratio!=='number' || !(value.ratio>0 && value.ratio<1)) return false
  const keys=new Set(tabs.map(tabKey))
  const groups=new Set<TabGroupId>()
  for(const group of value.groups) {
    if(!isRecord(group) || (group.id!=='primary' && group.id!=='secondary') || groups.has(group.id) || !Array.isArray(group.keys)) return false
    if(group.keys.length===0 ? tabs.length!==0 || value.groups.length!==1 || group.selected!==null : !group.keys.includes(group.selected)) return false
    groups.add(group.id)
    for(const key of group.keys) if(typeof key!=='string' || !keys.delete(key)) return false
  }
  return keys.size===0 && (value.focus==='primary' || value.focus==='secondary') && groups.has(value.focus)
}

/** Keep the original flat list and selection as a projection for callers that predate groups. */
export function withTabLayout(state:TabStrip,layout:TabLayout):TabStrip {
  const tabs=new Map(state.tabs.map(tab=>[tabKey(tab),tab]))
  return {
    ...state,layout,
    tabs:layout.groups.flatMap(group=>group.keys.map(key=>tabs.get(key)!)),
    selected:layout.groups.find(group=>group.id===layout.focus)!.selected,
  }
}

function withoutKey(group:TabGroup,key:string):TabGroup {
  const index=group.keys.indexOf(key)
  if(index<0)return group
  const keys=group.keys.filter(id=>id!==key)
  return {...group,keys,selected:group.selected===key ? keys[index] ?? keys[index-1] ?? null : group.selected}
}

function collapse(layout:TabLayout):TabLayout {
  if(layout.groups.length!==2 || layout.groups.every(group=>group.keys.length)) return layout
  const group=layout.groups.find(group=>group.keys.length)!
  return {groups:[group],focus:group.id,ratio:.5}
}

export function removeTab(state:TabStrip,key:string):TabStrip {
  const layout=layoutFor(state)
  if(!layout.groups.some(group=>group.keys.includes(key))) return state
  const groups=layout.groups.map(group=>withoutKey(group,key))
  return withTabLayout(state,collapse({...layout,groups}))
}

export function moveTab(state:TabStrip,key:string,destination:TabGroupId,anchor?:TabAnchor):TabStrip {
  const layout=layoutFor(state)
  const source=layout.groups.find(group=>group.keys.includes(key))
  const group=layout.groups.find(group=>group.id===destination)
  if(!source || !group || anchor?.key===key || (anchor && !group.keys.includes(anchor.key)))return state
  const sameGroup=source===group
  const keys=group.keys.filter(id=>id!==key)
  const index=anchor ? keys.indexOf(anchor.key)+(anchor.edge==='after'?1:0) : keys.length
  keys.splice(index,0,key)
  if(sameGroup && keys.every((id,i)=>id===group.keys[i]))return state
  const groups=layout.groups.map(item=>item===group ? {...group,keys,selected:sameGroup ? group.selected : key} : withoutKey(item,key))
  return withTabLayout(state,collapse({...layout,groups,focus:sameGroup ? layout.focus : destination}))
}

export function splitTab(state:TabStrip,key:string,side:'left'|'right'):TabStrip {
  const layout=layoutFor(state)
  const [group]=layout.groups
  if(layout.groups.length!==1 || group.keys.length<2 || !group.keys.includes(key))return state
  const source=withoutKey(group,key)
  const id=group.id==='primary' ? 'secondary' : 'primary'
  const destination={id,keys:[key],selected:key} satisfies TabGroup
  return withTabLayout(state,{groups:side==='left' ? [destination,source] : [source,destination],focus:id,ratio:.5})
}
