import {join} from 'node:path'
import type {LocalTheme} from '@mirai/contracts'
import {discoverLocalThemes,discoverThemes} from './themeSources'
import {readProfileFile,replaceProfileFile} from './profileFiles'
const key=(t:LocalTheme)=>t.kind+'/'+t.id
export async function installThemes(dir:string,themes:LocalTheme[]){
 const path=join(dir,'themes.json'),raw=await readProfileFile(path)
 const catalog=new Map((JSON.parse(raw??'[]') as LocalTheme[]).map(t=>[key(t),t]))
 for(const theme of themes)catalog.set(key(theme),{...theme,installed:true,update:undefined})
 await replaceProfileFile(path,raw,JSON.stringify([...catalog.values()]))
}
const discover=(root?:string)=>root?discoverThemes(root):discoverLocalThemes()
export async function scanThemes(dir:string,root?:string){
 return mergeThemes(dir,await discover(root))
}
async function mergeThemes(dir:string,sources:LocalTheme[]){
 const installed=JSON.parse(await readProfileFile(join(dir,'themes.json'))??'[]') as LocalTheme[]
 const catalog=new Map(installed.map(t=>[key(t),t]))
 for(const theme of sources){
  const old=catalog.get(key(theme))
  if(old?.installed){
   if(theme.version.localeCompare(old.version,undefined,{numeric:true})>0)old.update=theme.version
  }else catalog.set(key(theme),theme)
 }
 return [...catalog.values()]
}

export function themeManager(dir:string,root?:string){
 let pending:LocalTheme[]=[]
 let detected:LocalTheme[]|undefined
 return async (action:string,id?:string,kind?:string,path?:string)=>{
  if(action==='preview'&&path){
   const {loadThemes}=await import('./themePackage')
   pending=await loadThemes(path)
   if(!pending.length)throw Error('Nenhum tema compatível')
  }
  if(!detected||action==='list')detected=await discover(root)
  if(action==='install'){
   const sources=[...pending,...detected]
   const item=sources.find(t=>t.kind===kind&&t.id===id)
   if(item)await installThemes(dir,[item])
   pending=pending.filter(t=>t!==item)
  }
  return {items:await mergeThemes(dir,detected),pending}
 }
}
