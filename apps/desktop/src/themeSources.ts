import {join} from 'node:path'
import {readdir,readFile} from 'node:fs/promises'
import {loadThemes} from './themePackage'
import type {LocalTheme} from '@mirai/contracts'
export async function discoverThemes(root:string){
 const themes:LocalTheme[]=[]
 for(const entry of await readdir(root,{withFileTypes:true}).catch(()=>[])){
  if(!entry.isDirectory())continue
  const dir=join(root,entry.name)
  try{
   const manifest=await readFile(join(dir,'package.json'),'utf8')
   if(/"(?:themes|iconThemes)"\s*:/.test(manifest))themes.push(...await loadThemes(dir))
  }catch{/* Uma extensão incompleta não impede a leitura das demais. */}
 }
 return themes
}
