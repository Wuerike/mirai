import {join,delimiter,dirname,basename,isAbsolute} from 'node:path'
import {homedir} from 'node:os'
import {readdir,readFile} from 'node:fs/promises'
import {loadThemes} from './themePackage'
import type {LocalTheme} from '@mirai/contracts'

export function themeLocations(){
 const home=homedir()
 const users=new Set([join(home,'.vscode','extensions')])
 const installs=new Set<string>()
 if(process.platform==='win32'){
  installs.add(join(process.env.LOCALAPPDATA||join(home,'AppData','Local'),'Programs','Microsoft VS Code'))
  if(process.env.ProgramFiles)installs.add(join(process.env.ProgramFiles,'Microsoft VS Code'))
 }else if(process.platform==='darwin'){
  installs.add('/Applications/Visual Studio Code.app/Contents/Resources')
 }else{
  installs.add('/usr/share/code')
  installs.add('/snap/code/current/usr/share/code')
  if(process.env.WSL_DISTRO_NAME)users.add(join(home,'.vscode-server','extensions'))
 }
 for(const bin of (process.env.PATH??'').split(delimiter)){
  if(!isAbsolute(bin)||basename(bin).toLowerCase()!=='bin')continue
  const root=dirname(bin)
  if(basename(root).toLowerCase()!=='microsoft vs code')continue
  installs.add(root)
  // The Windows Code launcher is normally exposed on the WSL PATH.
  if(process.env.WSL_DISTRO_NAME&&/\/AppData\/Local\/Programs\/Microsoft VS Code$/i.test(root)){
   users.add(join(root,'../../../..','.vscode','extensions'))
  }
 }
 return {users:[...users],installs:[...installs]}
}

async function bundledRoot(install:string){
 const entries=await readdir(install,{withFileTypes:true}).catch(()=>[])
 const versions=entries.filter(e=>e.isDirectory()&&/^[a-f0-9]{10,40}$/i.test(e.name)).map(e=>e.name)
 for(const version of ['',...versions]){
  const path=basename(install)==='Resources'?join(install,'app','extensions'):join(install,version,'resources','app','extensions')
  const names:string[]=await readdir(path).catch(()=>[])
  if(names.includes('theme-defaults'))return path
 }
}

export async function discoverThemes(root:string,bundled=false){
 const entries=await readdir(root,{withFileTypes:true}).catch(()=>[])
 const dirs=entries.filter(e=>e.isDirectory()&&(!bundled||e.name.startsWith('theme-')))
 const themes:LocalTheme[]=[]
 for(let i=0;i<dirs.length;i+=8){
  const batch=await Promise.all(dirs.slice(i,i+8).map(async entry=>{
   const dir=join(root,entry.name)
   try{
    const manifest=await readFile(join(dir,'package.json'),'utf8')
    if(/"(?:themes|iconThemes)"\s*:/.test(manifest)){
     const items=await loadThemes(dir)
     if(bundled)for(const item of items)item.extension='VS Code'
     return items
    }
   }catch{/* Uma extensão incompleta não impede a leitura das demais. */}
   return []
  }))
  themes.push(...batch.flat())
 }
 return themes
}

export async function discoverLocalThemes({users,installs}=themeLocations()){
 const roots=await Promise.all(installs.map(bundledRoot))
 const lists=await Promise.all([
  ...users.map(root=>discoverThemes(root)),
  ...roots.flatMap(root=>root?[discoverThemes(root,true)]:[])
 ])
 const unique=new Map<string,LocalTheme>()
 for(const theme of lists.flat()){
  if(theme.kind==='icon'&&!theme.iconFont&&!Object.keys(theme.images).length)continue
  const key=theme.kind+'/'+theme.id
  const prior=unique.get(key)
  if(!prior||theme.version.localeCompare(prior.version,undefined,{numeric:true})>0)unique.set(key,theme)
 }
 return [...unique.values()]
}
