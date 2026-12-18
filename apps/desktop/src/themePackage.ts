import {readFile,realpath,stat} from 'node:fs/promises'
import {join,relative,isAbsolute,posix} from 'node:path'
import {unzip,type Unzipped} from 'fflate'
import {readConfig} from '../../../packages/contracts/src/jsonc'
import type {IconAssociations,LocalTheme} from '@mirai/contracts'

const limit=64*1024*1024
function checked(path:string){
 const name=posix.normalize(path.replaceAll('\\','/'))
 if(!name||name==='..'||name.startsWith('../')||name.startsWith('/')||name.includes(':'))throw Error('Caminho inválido')
 return name
}
async function source(root:string){
 let remaining=limit
 if(root.toLowerCase().endsWith('.vsix')){
  if((await stat(root)).size>limit)throw Error('Pacote muito grande')
  const input=await readFile(root)
  const files=await new Promise<Unzipped>((resolve,reject)=>{
   unzip(input,{filter:entry=>{
    if(!entry.name.startsWith('extension/')||!/[.](json|png|svg|woff2?)$/i.test(entry.name))return false
    remaining-=entry.originalSize
    return remaining>=0
   }},(err,result)=>err?reject(err):resolve(result))
  })
  if(remaining<0)throw Error('Pacote muito grande')
  return async(path:string)=>{
   const file=files['extension/'+checked(path)]
   if(!file)throw Error('Recurso ausente')
   return Buffer.from(file)
  }
 }
 const base=await realpath(root)
 return async(path:string)=>{
  const file=await realpath(join(base,checked(path)))
  const part=relative(base,file)
  if(isAbsolute(part)||part.startsWith('..'))throw Error('Caminho inválido')
  const info=await stat(file)
  remaining-=info.size
  if(!info.isFile()||remaining<0)throw Error('Recurso inválido')
  return readFile(file)
 }
}
interface Entry{label?:string;id?:string;path:string;uiTheme?:string}
interface ThemeFile extends IconAssociations{
 include?:string;colors?:Record<string,string>;tokenColors?:unknown[]
 iconDefinitions?:Record<string,{iconPath?:string;fontCharacter?:string;fontColor?:string;fontId?:string}>
 fonts?:{id:string;size?:string;src:{path:string}[]}[]
 usesCurrentColor?:boolean;light?:IconAssociations;highContrast?:IconAssociations
}
function associations(file:IconAssociations):IconAssociations{
 const {file:defaultFile,folder,folderExpanded,fileNames,folderNames,folderNamesExpanded,fileExtensions,languageIds}=file
 return {file:defaultFile,folder,folderExpanded,fileNames,folderNames,folderNamesExpanded,fileExtensions,languageIds}
}
async function fontIcons(file:ThemeFile,path:string,read:(path:string)=>Promise<Uint8Array>){
 const font=file.fonts?.[0]
 const src=font?.src?.find(s=>/\.woff2?$/i.test(s.path))
 if(!font||!src)return {}
 const glyphs:NonNullable<LocalTheme['glyphs']>=Object.create(null)
 for(const [key,def] of Object.entries(file.iconDefinitions??{})){
  if(!def.fontCharacter||(def.fontId&&def.fontId!==font.id))continue
  const hex=/^\\{1,2}([a-f\d]{1,6})$/i.exec(def.fontCharacter)?.[1]
  if(!hex||Number.parseInt(hex,16)>0x10ffff)continue
  const color=def.fontColor&&/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(def.fontColor)?def.fontColor:undefined
  glyphs[key]={character:String.fromCodePoint(Number.parseInt(hex,16)),color}
 }
 if(!Object.keys(glyphs).length)return {}
 const bytes=await read(posix.join(posix.dirname(path),src.path))
 const format=src.path.toLowerCase().endsWith('woff2')?'woff2':'woff'
 const url='data:font/'+format+';base64,'+Buffer.from(bytes).toString('base64')
 const size=font.size&&/^\d+%$/.test(font.size)?Math.min(200,Number.parseInt(font.size,10)):100
 return {iconFont:{url,size},glyphs}
}
export async function loadThemes(root:string){
 const read=await source(root)
 const json=async(path:string)=>readConfig((await read(path)).toString('utf8'))
 const pkg=await json('package.json') as {displayName?:string;name?:string;version:string;contributes?:{themes?:Entry[];iconThemes?:Entry[]}}
 const labels:Record<string,unknown>=(typeof pkg.displayName==='string'&&pkg.displayName.startsWith('%'))||[...pkg.contributes?.themes??[],...pkg.contributes?.iconThemes??[]].some(entry=>entry.label?.startsWith('%'))
  ?await json('package.nls.json').catch(()=>({})) as Record<string,unknown>:{}
 function label(text?:string){
  if(typeof text!=='string')return
  if(!text.startsWith('%'))return text
  const value=labels[text.slice(1,-1)]
  return typeof value==='string'?value:undefined
 }
 const result:LocalTheme[]=[]
 async function load(path:string,depth=0):Promise<ThemeFile>{
  if(depth>8)throw Error('Herança circular')
  const own=await json(path) as ThemeFile
  if(!own.include)return own
  const base=await load(posix.join(posix.dirname(path),own.include),depth+1)
  return {...base,...own,colors:{...base.colors,...own.colors},tokenColors:[...(base.tokenColors??[]),...(own.tokenColors??[])]}
 }
 for(const kind of ['color','icon'] as const){
  for(const entry of (kind==='color'?pkg.contributes?.themes:pkg.contributes?.iconThemes)??[]){
   const id=kind==='color'?entry.id??label(entry.label):entry.id
   if(!id||typeof id!=='string')continue
   const file=await load(entry.path)
   const images:Record<string,string>=Object.create(null)
   const icons=Object.entries(file.iconDefinitions??{})
   for(let i=0;i<icons.length;i+=12){
    await Promise.all(icons.slice(i,i+12).map(async ([key,def])=>{
     if(!def.iconPath||!/[.](svg|png)$/i.test(def.iconPath))return
     const bytes=await read(posix.join(posix.dirname(entry.path),def.iconPath))
     const mime=def.iconPath.endsWith('.svg')?'svg+xml':'png'
     images[key]='data:image/'+mime+';base64,'+bytes.toString('base64')
    }))
   }
   const colors=Object.fromEntries(Object.entries(file.colors??{}).filter(([,v])=>typeof v==='string'&&/^#([a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(v)))
   result.push({id,kind,label:label(entry.label),extension:label(pkg.displayName)??label(pkg.name),version:String(pkg.version),light:entry.uiTheme==='vs'||entry.uiTheme==='hc-light',colors,images,
    tokenColors:Array.isArray(file.tokenColors)?file.tokenColors:[],
    ...(kind==='icon'?{
     iconFormat:1,usesCurrentColor:file.usesCurrentColor===true,...associations(file),
     lightIcons:file.light&&associations(file.light),contrastIcons:file.highContrast&&associations(file.highContrast),
     ...await fontIcons(file,entry.path,read)
    }:{})})
  }
 }
 return result
}
