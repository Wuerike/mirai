import {watch,type FSWatcher} from 'node:fs'
import {join} from 'node:path'
import {readProfileFile,replaceProfileFile} from './profileFiles'
import {readConfig} from '../../../packages/contracts/src/jsonc'
import {mergeDocuments} from '../../../packages/contracts/src/merge'
import {invalidSetting,type Settings} from '../../../packages/contracts/src/catalog'

type Doc='settings'|'keys'
function validate(doc:Doc,text:string){
 const model=readConfig(text,doc==='keys') as Settings
 if(doc==='settings'){
  const invalid=invalidSetting(model)
  if(invalid)throw Error(invalid)
 }
 return model
}
export class Preferences{
 private watcher?:FSWatcher
 private timer?:NodeJS.Timeout
 private tail=Promise.resolve()
 drain(){return this.tail}
 constructor(private dir:string,private changed:()=>void){}
 private file(doc:Doc){return join(this.dir,doc==='settings'?'settings.json':'keybindings.json')}
 private queue<T>(fn:()=>Promise<T>){
  const job=this.tail.then(fn)
  this.tail=job.then(()=>{},()=>{})
  return job
 }
 open(settings:string,keys:string,initialize=true){
  return this.queue(async()=>{
   const state={settings,keys}
   for(const doc of ['settings','keys'] as const){
    const path=this.file(doc),text=await readProfileFile(path)
    if(text===null){
     if(!initialize)throw Error(`Missing profile document: ${doc}`)
     validate(doc,state[doc]);await replaceProfileFile(path,null,state[doc])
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
    if(previous!==text)await replaceProfileFile(path,previous,text)
   }
  })
 }
 close(){clearTimeout(this.timer);this.watcher?.close()}
 save(doc:Doc,base:string,next:string){
  return this.queue(async()=>{
   if(doc!=='keys'&&doc!=='settings')throw Error('Unknown document')
   const path=this.file(doc),raw=await readProfileFile(path)
   const disk=raw??(doc==='keys'?'[]':'{}')
   validate(doc,next)
   let text=next
   if(base!==disk&&next!==disk){
    validate(doc,base);validate(doc,disk)
    const merged=mergeDocuments(doc,base,next,disk)
    if(merged.conflicts.length)return {text:disk,conflicts:merged.conflicts.map(item=>item.id)}
    text=merged.text
   }
   if(text!==raw){await replaceProfileFile(path,raw,text);this.changed()}
   return {text,conflicts:[] as string[]}
  })
 }
}
