import { themeLabels as presets, defaultTheme, resolveTheme } from '../../../../packages/contracts/src/catalog'
import {updateSettings} from "./profile"
import { useSyncExternalStore } from 'react'

export {presets,defaultTheme}
export const slots={
  background:['background','--canvas'],text:['text','--text'],accent:['accent','--accent'],
  navigation:['navigationAccent','--navigation'],
  modified:['modified','--git-modified'],added:['added','--added'],deleted:['deleted','--removed'],
  renamed:['renamed','--git-renamed'],untracked:['untracked','--git-untracked'],conflict:['conflict','--git-conflict'],
} as const
export type Preset=keyof typeof presets
export type Slot=keyof typeof slots
type Appearance={preset:Preset;colors:Partial<Record<Slot,string>>}
const storage='mirai.appearance'
let current:Appearance={preset:defaultTheme,colors:{}}
const listeners=new Set<()=>void>()
export function onAppearance(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}}
export function appearance(){return current}
export function useAppearance(){return useSyncExternalStore(onAppearance,appearance)}
export function colorOf(token:string){
  const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})!
  ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue(token)
  ctx.fillRect(0,0,1,1)
  const [r,g,b,a]=ctx.getImageData(0,0,1,1).data
  return '#'+[r,g,b,...(a<255?[a]:[])].map(v=>v.toString(16).padStart(2,'0')).join('')
}
let themeFrame=0
function apply(value:Appearance){
  current=value
  const root=document.documentElement
  if(root.dataset.theme!==value.preset){
    // Keep ink, borders and surfaces on the same palette during a switch.
    root.dataset.switchingTheme=''
    cancelAnimationFrame(themeFrame)
    themeFrame=requestAnimationFrame(()=>{
      themeFrame=requestAnimationFrame(()=>{delete root.dataset.switchingTheme})
    })
    root.dataset.theme=value.preset
  }
  for(const [id,[,token]] of Object.entries(slots)){
    const color=value.colors[id as Slot]
    if(color)root.style.setProperty(token,color)
    else root.style.removeProperty(token)
  }
  for(const [id,tokens] of Object.entries({background:['--code','--terminal-bg'],text:['--text-soft','--terminal-fg'],accent:['--terminal-cursor']})){
    for(const token of tokens){
      const color=value.colors[id as Slot]
      if(color)root.style.setProperty(token,color)
      else root.style.removeProperty(token)
    }
  }
  if((value.colors.navigation || value.colors.background) && CSS.supports('color','contrast-color(red)')){
    root.style.setProperty('--on-navigation','contrast-color(var(--navigation))')
  }else root.style.removeProperty('--on-navigation')
  if(value.colors.background){
    for(const [surface,amount] of [['rail',2],['side',3],['field',6],['raised',10],['hover',16],['line',22],['field-line',32],['line-strong',42]] as const)
      root.style.setProperty('--'+surface,'color-mix(in srgb,var(--canvas),var(--text) '+amount+'%)')
  }else for(const surface of ['rail','side','field','raised','hover','line','field-line','line-strong'])root.style.removeProperty('--'+surface)
  for(const listener of listeners)listener()
}
export function saveAppearance(value:Appearance){localStorage.setItem(storage,JSON.stringify(value));apply(value);void updateSettings({"workbench.colorTheme":value.preset,"mirai.colors":value.colors})}
function read(){
  try{
    const value=JSON.parse(localStorage.getItem(storage)??'null')
    const colors=Object.fromEntries(Object.entries(value?.colors??{}).filter(([id,v])=>Object.hasOwn(slots,id)&&typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)))
    return apply({preset:resolveTheme(value?.preset),colors})
  }catch{/* An old or invalid value falls back to the original palette. */}
  apply({preset:defaultTheme,colors:{}})
}
export function bootAppearance(){read();window.addEventListener('storage',event=>{if(event.key===storage||event.key===null)read()})}

export function applyColors(preset:Preset,source:Record<string,string>,custom?:Record<string,string>){
 const colors:Appearance['colors']={}
 for(const [slot,key] of Object.entries({background:'editor.background',text:'editor.foreground',accent:'focusBorder',added:'gitDecoration.addedResourceForeground',deleted:'gitDecoration.deletedResourceForeground',modified:'gitDecoration.modifiedResourceForeground'})){
  const v=source[key]
  if(typeof v==='string'&&/^#([a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(v))colors[slot as Slot]=v
 }
 for(const slot of Object.keys(slots) as Slot[]){
  const v=custom?.[slot]
  if(typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v))colors[slot]=v
 }
 apply({preset,colors})
}
