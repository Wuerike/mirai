import {existsSync,watch,type FSWatcher} from 'node:fs'
import {join} from 'node:path'
import {appError,type FirstUseDisposition,type FirstUseState} from '@mirai/contracts'
import {readProfileFile,replaceProfileFile} from './profileFiles'
import {readConfig} from '../../../packages/contracts/src/jsonc'
import {mergeDocuments} from '../../../packages/contracts/src/merge'
import {invalidSetting,type Settings} from '../../../packages/contracts/src/catalog'

type Doc='settings'|'keys'
type Documents=Record<Doc,string>
function validate(doc:Doc,text:string){
 const model=readConfig(text,doc==='keys') as Settings
 if(doc==='settings'){
  const invalid=invalidSetting(model)
  if(invalid)throw Error(invalid)
 }
 return model
}
export class Preferences{
 private guideClaimed=false
 private watcher?:FSWatcher
 private timer?:NodeJS.Timeout
 private tail=Promise.resolve()
 drain(){return this.tail}
 constructor(private dir:string,private changed:()=>void,private write=replaceProfileFile){}
 private file(doc:Doc){return join(this.dir,doc==='settings'?'settings.json':'keybindings.json')}
 private queue<T>(fn:()=>Promise<T>){
  const job=this.tail.then(fn)
  this.tail=job.then(()=>{},()=>{})
  return job
 }
 firstUse(legacy=false):Promise<FirstUseState>{
  return this.queue(async()=>{
   const file=join(this.dir,'first-use.json'),raw=await readProfileFile(file)
   let status:FirstUseDisposition
   if(raw===null){
    const existing=legacy||existsSync(this.file('settings'))||existsSync(this.file('keys'))||existsSync(join(this.dir,'service','mirai.sqlite'))
    status=existing?'existing':'pending'
    await this.write(file,null,JSON.stringify({status}))
   }else{
    status=JSON.parse(raw).status
    if(!['pending','existing','skipped','completed'].includes(status))throw appError('invalidOperation')
   }
   const autoOpen=status==='pending'&&!this.guideClaimed
   if(autoOpen)this.guideClaimed=true
   return {status,autoOpen}
  })
 }
 finishFirstUse(status:'skipped'|'completed'){
  return this.queue(async()=>{
   if(status!=='skipped'&&status!=='completed')throw appError('invalidOperation')
   const file=join(this.dir,'first-use.json'),raw=await readProfileFile(file),next=JSON.stringify({status})
   if(raw!==next)await this.write(file,raw,next)
  })
 }
 open(settings:string,keys:string,initialize=true){
  return this.queue(async()=>{
   const state={settings,keys}
   for(const doc of ['settings','keys'] as const){
    const path=this.file(doc),text=await readProfileFile(path)
    if(text===null){
     if(!initialize)throw Error(`Missing profile document: ${doc}`)
     validate(doc,state[doc]);await this.write(path,null,state[doc])
    }
    else state[doc]=text
   }
   this.watcher??=watch(this.dir,(_,name)=>{
    if(name&&!['settings.json','keybindings.json'].includes(name))return
    clearTimeout(this.timer)
    this.timer=setTimeout(this.changed,80)
   })
   return state
  })
 }
 writeDefaults(settings:string,keys:string){
  return this.queue(async()=>{
   validate('settings',settings)
   validate('keys',keys)
   for(const [name,text] of [['default-settings.json',settings],['default-keybindings.json',keys]]){
    const path=join(this.dir,name)
    const previous=await readProfileFile(path)
    if(previous!==text)await this.write(path,previous,text)
   }
  })
 }
 close(){clearTimeout(this.timer);this.watcher?.close()}
 private async prepare(doc:Doc,base:string,next:string){
  const path=this.file(doc),raw=await readProfileFile(path)
  const disk=raw??(doc==='keys'?'[]':'{}')
  validate(doc,next)
  if(base===disk||next===disk)return {path,raw,text:next,conflicts:[] as string[]}
  validate(doc,base);validate(doc,disk)
  const merged=mergeDocuments(doc,base,next,disk)
  return {path,raw,text:merged.conflicts.length?disk:merged.text,conflicts:merged.conflicts.map(item=>item.id)}
 }
 save(doc:Doc,base:string,next:string){
  return this.queue(async()=>{
   if(doc!=='keys'&&doc!=='settings')throw Error('Unknown document')
   const {path,raw,text,conflicts}=await this.prepare(doc,base,next)
   if(!conflicts.length&&text!==raw){await this.write(path,raw,text);this.changed()}
   return {text,conflicts}
  })
 }
 savePair(base:Documents,next:Documents){
  return this.queue(async()=>{
   const settings=await this.prepare('settings',base.settings,next.settings)
   const keys=await this.prepare('keys',base.keys,next.keys)
   const documents={settings,keys}
   if(!settings.conflicts.length&&!keys.conflicts.length){
    if(settings.raw===null||keys.raw===null)throw Error('Missing profile document')
    const written:typeof settings[]=[]
    try{
     for(const item of [settings,keys])if(item.text!==item.raw){
      await this.write(item.path,item.raw,item.text)
      written.push(item)
     }
    }catch(error){
     for(const item of written.reverse())await this.write(item.path,item.text,item.raw as string)
     throw error
    }
    if(written.length)this.changed()
   }
   return Object.fromEntries(Object.entries(documents).map(([doc,{text,conflicts}])=>[doc,{text,conflicts}])) as Record<Doc,{text:string,conflicts:string[]}>
  })
 }
}
