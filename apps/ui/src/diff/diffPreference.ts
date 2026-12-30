import type {DiffMode} from '../chat/diff'
import type {ActionReport} from '../tabs/tabRecovery'

const key='mirai.diff.mode'

export function diffPreference(storage:()=>Pick<Storage,'getItem'|'setItem'>){
  let mode:DiffMode='unified',issue:ActionReport|undefined,started=false
  const listeners=new Set<()=>void>()
  const notify=()=>{for(const listener of listeners)listener()}
  function failure(operation:'diff.mode.read'|'diff.mode.save'){
    issue={intent:'diff',operation,cause:'unknown',outcome:operation==='diff.mode.save'?'unknown':'unavailable',
      attempts:[{operation,result:'failed'}]}
  }
  function read(){
    // A pending local selection remains visible until saved or explicitly replaced.
    if(issue?.operation==='diff.mode.save')return
    started=true
    try{
      const value=storage().getItem(key)
      if(value!==null&&value!=='unified'&&value!=='split')throw Error()
      mode=value??'unified'
      issue=undefined
    }catch{failure('diff.mode.read')}
  }
  function select(value:DiffMode){
    mode=value
    started=true
    try{
      const store=storage()
      if(store.getItem(key)!==value)store.setItem(key,value)
      if(store.getItem(key)!==value)throw Error()
      issue=undefined
    }catch{failure('diff.mode.save')}
    notify()
  }
  function sync(event:StorageEvent){
    if(event.key===key||event.key===null){read();notify()}
  }
  return {
    subscribe(listener:()=>void){
      if(!listeners.size){
        window.addEventListener('storage',sync)
        if(!issue)read()
      }
      listeners.add(listener)
      return ()=>{
        listeners.delete(listener)
        if(!listeners.size)window.removeEventListener('storage',sync)
      }
    },
    select,
    mode(){if(!started)read();return mode},
    issue(){if(!started)read();return issue},
    recover(){
      if(issue?.operation==='diff.mode.save')select(mode)
      else{read();notify()}
    },
  }
}
