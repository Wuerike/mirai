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
const historyKey='mirai.lastValidThemes'
function themeHistory():{color?:string;icon?:string|null;preset?:keyof typeof presets}{
 try{return JSON.parse(localStorage.getItem(historyKey)??'{}')}catch{return {}}
}
export function resolveCurrent(){
 const {values}=profile(),history=themeHistory()
 const previousColor=priorColor??catalog.items.find(item=>item.kind==='color'&&item.id===history.color)
 const previousIcon=priorIcon??catalog.items.find(item=>item.kind==='icon'&&item.id===(history.icon??'vs-seti'))
 const colorId=String(values['workbench.colorTheme'])
 const iconId=values['workbench.iconTheme']===null?null:String(values['workbench.iconTheme']??'vs-seti')
 const color=resolveTheme('color',colorId,catalog.items,previousColor)
 const seti=catalog.items.find(item=>item.kind==='icon'&&item.id==='vs-seti')
 const icon=resolveTheme('icon',iconId,catalog.items,history.icon===null?undefined:previousIcon??seti)
 priorColor=color.theme;priorIcon=icon.theme
 if(!color.missing){
  lastPreset=color.theme?(color.theme.light?'light':'dark'):colorId as keyof typeof presets
  history.color=colorId;history.preset=lastPreset
 }else if(history.preset&&Object.hasOwn(presets,history.preset))lastPreset=history.preset
 if(!icon.missing)history.icon=iconId
 try{localStorage.setItem(historyKey,JSON.stringify(history))}catch{/* Profile storage may be unavailable in a test renderer. */}
 return {color,icon,lastPreset}
}
export function applyCurrent(){
 const {color,icon,lastPreset}=resolveCurrent()
 setIconFont(icon.theme?.iconFont?.url)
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
export function fileIconTheme(){return priorIcon}
let currentFont:FontFace|undefined
let currentUrl:string|undefined
function setIconFont(url?:string){
 if(currentUrl===url)return
 if(currentFont)document.fonts.delete(currentFont)
 currentFont=undefined
 currentUrl=url
 if(!url||!/^data:font\/woff2?;base64,[a-zA-Z0-9+/]+=*$/.test(url))return
 currentFont=new FontFace('MiraiFileIcons','url('+url+')')
 document.fonts.add(currentFont)
}
