import { isRecord, tabKey, type WorkspaceTab } from './protocol.ts'

const groupIds=['primary','secondary','tertiary','quaternary'] as const
export type TabGroupId = typeof groupIds[number]
export type TabGroup = {id:TabGroupId; keys:string[]; selected:string|null}
export type TabAxis = 'columns'|'rows'
export type TabSide = 'left'|'right'|'top'|'bottom'
export type TabSplit = {axis:TabAxis; first:TabGroupId|TabSplit; second:TabGroupId|TabSplit}
export type TabLayout = {groups:TabGroup[]; focus:TabGroupId; ratio:number; rowRatio?:number; split?:TabSplit}
export type TabStrip = {tabs:WorkspaceTab[]; selected:string|null; revision:number; layout?:TabLayout}
export type TabAnchor = {key:string; edge:'before'|'after'}

export function layoutFor(state:TabStrip):TabLayout {
  const layout=state.layout
  if(!layout)return {groups:[{id:'primary',keys:state.tabs.map(tabKey),selected:state.selected}],focus:'primary',ratio:.5}
  if(!layout.split && layout.groups.length===2)
    return {...layout,split:{axis:'columns',first:layout.groups[0].id,second:layout.groups[1].id}}
  return layout
}

const validRatio=(ratio:unknown)=>typeof ratio==='number' && ratio>0 && ratio<1
const isGroupId=(id:unknown):id is TabGroupId=>groupIds.some(group=>group===id)
type TabNode = TabGroupId|TabSplit

function splitGroups(node:unknown,parent?:TabAxis,depth=0):TabGroupId[]|undefined {
  if(isGroupId(node))return [node]
  if(depth===2 || !isRecord(node) || (node.axis!=='columns' && node.axis!=='rows') || node.axis===parent)return
  const first=splitGroups(node.first,node.axis,depth+1)
  const second=splitGroups(node.second,node.axis,depth+1)
  if(first && second)return [...first,...second]
}

export function validTabLayout(tabs:WorkspaceTab[],value:unknown):value is TabLayout {
  if(!isRecord(value) || !Array.isArray(value.groups) || value.groups.length<1 || value.groups.length>4 ||
    !validRatio(value.ratio) || (value.rowRatio!==undefined && !validRatio(value.rowRatio))) return false
  const keys=new Set(tabs.map(tabKey))
  const groups=new Set<TabGroupId>()
  for(const group of value.groups) {
    if(!isRecord(group) || !isGroupId(group.id) || groups.has(group.id) || !Array.isArray(group.keys)) return false
    if(group.keys.length===0 ? tabs.length!==0 || value.groups.length!==1 || group.selected!==null : !group.keys.includes(group.selected)) return false
    groups.add(group.id)
    for(const key of group.keys) if(typeof key!=='string' || !keys.delete(key)) return false
  }
  if(keys.size || !isGroupId(value.focus) || !groups.has(value.focus))return false
  if(value.split===undefined)return groups.size<=2
  const leaves=isRecord(value.split) && splitGroups(value.split)
  const ordered=[...groups]
  return !!leaves && leaves.length===groups.size && leaves.every((id,index)=>id===ordered[index])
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

export const tabAxis=(side:TabSide):TabAxis=>side==='left' || side==='right' ? 'columns' : 'rows'

export function hasTabAxis(split:TabSplit|undefined,axis:TabAxis):boolean {
  return !!split && (split.axis===axis || typeof split.first!=='string' && split.first.axis===axis ||
    typeof split.second!=='string' && split.second.axis===axis)
}

function replaceNode(node:TabNode,group:TabGroupId,replacement?:TabNode):TabNode|undefined {
  if(typeof node==='string')return node===group ? replacement : node
  const first=replaceNode(node.first,group,replacement)
  const second=replaceNode(node.second,group,replacement)
  return first && second ? {...node,first,second} : first ?? second
}

function sibling(node:TabNode,group:TabGroupId):TabGroupId|undefined {
  if(typeof node==='string')return
  if(node.first===group)return splitGroups(node.second)?.[0]
  if(node.second===group)return splitGroups(node.first)?.[0]
  return sibling(node.first,group) ?? sibling(node.second,group)
}

function collapse(layout:TabLayout):TabLayout {
  const empty=layout.groups.find(group=>!group.keys.length)
  if(!layout.split || !empty)return layout
  const root=replaceNode(layout.split,empty.id)
  const split=typeof root==='object' ? root : undefined
  const groups=layout.groups.filter(group=>group!==empty)
  const focus=layout.focus===empty.id ? sibling(layout.split,empty.id) ?? groups[0].id : layout.focus
  return {groups,focus,split,ratio:hasTabAxis(split,'columns') ? layout.ratio : .5,
    rowRatio:hasTabAxis(split,'rows') ? layout.rowRatio : undefined}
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

export function canSplitTab(layout:TabLayout,key:string,side:TabSide,destination?:TabGroupId) {
  const source=layout.groups.find(group=>group.keys.includes(key))
  if(!source)return false
  if(source.keys.length===1 && layout.groups.length!==2)return false
  const group=destination ?? source.id
  const root=layout.split
  return !root || tabAxis(side)!==root.axis && (root.first===group || root.second===group)
}

export function splitTab(state:TabStrip,key:string,side:TabSide,destination?:TabGroupId):TabStrip {
  const layout=layoutFor(state)
  if(!canSplitTab(layout,key,side,destination))return state
  const source=layout.groups.find(group=>group.keys.includes(key))!
  const before=side==='top' || side==='left'
  // Moving the only tab of a pair changes the axis instead of creating an empty group.
  if(source.keys.length===1){
    const other=layout.groups.find(group=>group!==source)!
    const groups=before ? [source,other] : [other,source]
    const split={axis:tabAxis(side),first:groups[0].id,second:groups[1].id}
    return withTabLayout(state,{...layout,groups,focus:source.id,split})
  }
  const target=destination ?? source.id
  const id=groupIds.find(id=>!layout.groups.some(group=>group.id===id))!
  const division:TabSplit={axis:tabAxis(side),first:before ? id : target,second:before ? target : id}
  const split=layout.split ? replaceNode(layout.split,target,division) as TabSplit : division
  const groups=layout.groups.map(group=>withoutKey(group,key))
  const index=groups.findIndex(group=>group.id===target)
  groups.splice(index+(before ? 0 : 1),0,{id,keys:[key],selected:key})
  return withTabLayout(state,{...layout,groups,focus:id,split})
}
