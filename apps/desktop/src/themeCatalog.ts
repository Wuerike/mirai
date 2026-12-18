import {join} from 'node:path'
import type {LocalTheme} from '@mirai/contracts'
import {discoverLocalThemes,discoverThemes} from './themeSources'
import {readProfileFile,replaceProfileFile} from './profileFiles'
const key=(t:LocalTheme)=>t.kind+'/'+t.id
const discover=(root?:string)=>root?discoverThemes(root):discoverLocalThemes()

// Persist only the normalized theme data. Update notices belong to this scan.
async function mergeThemes(dir:string,sources:LocalTheme[],replace=false){
 const path=join(dir,'themes.json')
 const raw=await readProfileFile(path)
 const installed=JSON.parse(raw??'[]') as LocalTheme[]
 const catalog=new Map(installed.map(t=>[key(t),t]))
 const updates=new Map<string,string>()
 let changed=false
 for(const theme of sources){
  const id=key(theme)
  const old=catalog.get(id)
  // Refresh legacy copies once to retain language rules and light variants.
  const upgrade=theme.kind==='icon'&&old?.version===theme.version&&!old.iconFormat&&theme.iconFormat
  if(old?.installed&&!replace&&!upgrade){
   if(theme.version.localeCompare(old.version,undefined,{numeric:true})>0)updates.set(id,theme.version)
   continue
  }
  catalog.set(id,{...theme,installed:true,update:undefined})
  changed=true
 }
 const items=[...catalog.values()]
 if(changed)await replaceProfileFile(path,raw,JSON.stringify(items))
 for(const item of items)item.update=updates.get(key(item))
 return items
}

export async function installThemes(dir:string,themes:LocalTheme[]){
 await mergeThemes(dir,themes,true)
}
export async function scanThemes(dir:string,root?:string){
 return mergeThemes(dir,await discover(root))
}

export function themeManager(dir:string,root?:string,builtinDir?:string){
 let bundled:LocalTheme[]|undefined
 async function snapshot(sources:LocalTheme[]){
  if(!bundled&&builtinDir){
   const {loadThemes}=await import('./themePackage')
   bundled=(await loadThemes(builtinDir)).map(theme=>({...theme,installed:true}))
  }
  const external=(item:LocalTheme)=>!bundled?.some(theme=>key(theme)===key(item))
  const saved=await mergeThemes(dir,sources.filter(external))
  return {items:[...bundled??[],...saved.filter(external)],pending}
 }
 let pending:LocalTheme[]=[]
 let detected:LocalTheme[]|undefined
 async function run(action:string,id?:string,kind?:string,path?:string){
  if(action==='cached')return snapshot([])
  if(action==='preview'&&path){
   const {loadThemes}=await import('./themePackage')
   pending=await loadThemes(path)
   if(!pending.length)throw Error('Nenhum tema compatível')
  }
  if(action==='list')detected=await discover(root)
  if(action==='install'){
   detected??=await discover(root)
   const sources=[...pending,...detected]
   const item=sources.find(t=>t.kind===kind&&t.id===id)
   if(item)await installThemes(dir,[item])
   pending=pending.filter(t=>t!==item)
  }
  return snapshot(detected??[])
 }
 // Windows share a profile. Serialize scans and imports to avoid lost writes.
 let queue=Promise.resolve()
 return (...args:Parameters<typeof run>)=>{
  const result=queue.then(()=>run(...args))
  queue=result.then(()=>{},()=>{})
  return result
 }
}
