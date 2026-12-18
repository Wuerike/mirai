import type {LocalTheme} from '@mirai/contracts'
import {presets} from './appearance'
export function resolveTheme(kind:LocalTheme['kind'],id:string|null,items:LocalTheme[],previous?:LocalTheme){
 const builtin=kind==='color'?!!id&&Object.hasOwn(presets,id):id===null
 const match=items.find(item=>item.kind===kind&&item.id===id)
 return {missing:!builtin&&!match,theme:builtin?undefined:match??previous}
}

import {useSyncExternalStore} from 'react'
import {applyExternal} from './appearance'
import {profile,updateSettings} from './profile'
let catalog:{items:LocalTheme[],pending:LocalTheme[],error:string}={items:[],pending:[],error:''}
const listeners=new Set<()=>void>()
export function useThemes(){
 return useSyncExternalStore(fn=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},()=>catalog)
}
let priorColor:LocalTheme|undefined,priorIcon:LocalTheme|undefined
let lastPreset:keyof typeof presets='dark'
export function resolveCurrent(){
 const {values}=profile()
 const color=resolveTheme('color',String(values['workbench.colorTheme']),catalog.items,priorColor)
 const icon=resolveTheme('icon',values['workbench.iconTheme'] as string|null,catalog.items,priorIcon)
 priorColor=color.theme;priorIcon=icon.theme
 if(!color.missing)lastPreset=color.theme?(color.theme.light?'light':'dark'):values['workbench.colorTheme'] as keyof typeof presets
 return {color,icon,lastPreset}
}
export function applyCurrent(){
 const {color,lastPreset}=resolveCurrent()
 const {values}=profile()
 const colors={...color.theme?.colors,...values['workbench.colorCustomizations'] as Record<string,string>}
 applyExternal(lastPreset,colors,values['mirai.colors'] as Record<string,string>|undefined)
}
let retry:ReturnType<typeof setTimeout>|undefined
export function syntaxTheme(){return priorColor}
let request=0
export async function loadCatalog(action='list',theme?:LocalTheme){
 const api=window.mirai?.themes
 if(!api)return
 const seq=++request
 try{
  if(action==='startup'){
   const saved=await api('cached')
   if(seq!==request)return
   if(saved.items.length){
    catalog={...saved,error:''}
    applyCurrent()
    for(const fn of listeners)fn()
   }
   action='list'
  }
  let result=await api(action,theme?.id,theme?.kind)
  if(action==='folder'||action==='vsix'){
   const {values}=profile()
   for(const item of result.pending){
    if(item.id===values[item.kind==='color'?'workbench.colorTheme':'workbench.iconTheme']){
     result=await api('install',item.id,item.kind)
    }
   }
  }
  if(seq!==request)return
  catalog={...result,error:''}
  if(action==='install'&&theme)await updateSettings(theme.kind==='color'?{'workbench.colorTheme':theme.id,'mirai.colors':{}}:{'workbench.iconTheme':theme.id})
  applyCurrent()
  clearTimeout(retry)
  const {color,icon}=resolveCurrent()
  if(color.missing||icon.missing)retry=setTimeout(()=>void loadCatalog(),30000)
 }catch(err){catalog={...catalog,error:String(err)}}
 for(const fn of listeners)fn()
}
export function fileImage(name:string,folder=false,expanded=false){
 const theme=priorIcon
 if(!theme)return
 const key=name.toLowerCase()
 const suffix=key.split('.').slice(1).map((_,i)=>key.split('.').slice(i+1).join('.')).find(s=>theme.fileExtensions?.[s])
 const id=folder?theme.folderNames?.[key]??(expanded?theme.folderExpanded:undefined)??theme.folder:theme.fileNames?.[key]??(suffix?theme.fileExtensions?.[suffix]:undefined)??theme.file
 return id?theme.images[id]:undefined
}
