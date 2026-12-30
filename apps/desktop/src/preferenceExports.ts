import {createHash} from 'node:crypto'
import {dirname,extname,isAbsolute,relative,sep} from 'node:path'
import {lstat,realpath} from 'node:fs/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {isRecord,type PreferenceExportResult} from '@mirai/contracts'
import {readProfileFile,replaceProfileFile} from './profileFiles'

type Result=PreferenceExportResult
type Receipt={doc:string;digest:string;result:Result;path?:string}
const hash=(text:string)=>createHash('sha256').update(text).digest('hex')
function failure(error:unknown):Result{
 const code=isRecord(error)?error.code:undefined
 return {status:'failed',cause:code==='ENOSPC'?'ENOSPC':code==='EPERM'||code==='EACCES'?'EACCES':'invalidContent'}
}

// A renderer can query only receipts belonging to its own window, never choose a path.
export class PreferenceExports{
 private records=new Map<string,Receipt>()
 constructor(private profile:string,private choose:(filename:string)=>Promise<string|undefined>){}
 async status(id:string):Promise<Result>{
  const record=this.records.get(id)
  if(!record)return {status:'unknown'}
  if(!record.path)return record.result
  try{
   const current=await readProfileFile(record.path)
   return {status:current!==null&&hash(current)===record.digest?'saved':'changed'}
  }catch{return {status:'unknown'}}
 }
 async save(doc:'settings'|'keys',text:string,id:string):Promise<Result>{
  if(typeof id!=='string'||!id||id.length>128||typeof text!=='string'||doc!=='keys'&&doc!=='settings')return failure(null)
  const digest=hash(text)
  const old=this.records.get(id)
  if(old)return old.digest===digest&&old.doc===doc?this.status(id):{status:'changed'}
  const record:Receipt={doc,digest,result:{status:'unknown'}}
  this.records.set(id,record)
  if(this.records.size>64)this.records.delete(this.records.keys().next().value!)
  try{
   readConfig(text,doc==='keys')
   const path=await this.choose(doc==='keys'?'keybindings.json':'settings.json')
   if(!path)record.result={status:'cancelled'}
   else{
    const parent=relative(await realpath(this.profile),await realpath(dirname(path)))
    if(!isAbsolute(parent)&&parent!=='..'&&!parent.startsWith('..'+sep)||!['.json','.jsonc'].includes(extname(path).toLowerCase()))
     throw Object.assign(Error('Invalid destination'),{code:'EACCES'})
    const stat=await lstat(path).catch(error=>{if(error.code!=='ENOENT')throw error})
    if(stat&&!stat.isFile())throw Object.assign(Error('Invalid destination'),{code:'EACCES'})
    const before=await readProfileFile(path)
    if(before!==text)await replaceProfileFile(path,before,text)
    record.path=path
    record.result=await this.status(id)
   }
  }catch(error){record.result=failure(error)}
  return record.result
 }
}
