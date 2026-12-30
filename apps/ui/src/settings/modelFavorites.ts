import {useSyncExternalStore} from 'react'
import {modelKey,type PickerModel} from '../chat/pickerRules'

const key='mirai.modelFavorites'
type StorageAccess=Pick<Storage,'getItem'|'setItem'>
const empty:ReadonlySet<string>=new Set()
type Failure='invalidResponse'|'ENOSPC'|'EACCES'|'deliveryStateChanged'
type Snapshot={items:ReadonlySet<string>;cause?:Failure;raw?:string|null}
const initial:Snapshot={items:empty}
const failure=(error:unknown):Failure=>error instanceof Error&&error.name==='QuotaExceededError'?'ENOSPC':'EACCES'

function valid(value:unknown){
  if(typeof value!=='string')return false
  const pair:unknown=JSON.parse(value)
  return Array.isArray(pair)&&pair.length===2&&pair.every(v=>typeof v==='string'&&v.trim())
}
function decode(raw:string|null):Snapshot{
  if(raw===null)return {raw,items:empty}
  try{
    const data:unknown=JSON.parse(raw)
    if(Array.isArray(data)&&data.every(valid))return {raw,items:new Set<string>(data)}
  }catch{/* Keep the original until the person chooses to start a new list. */}
  return {raw,items:empty,cause:'invalidResponse'}
}
export function readModelFavorites(storage:StorageAccess):ReadonlySet<string>{
  try{return decode(storage.getItem(key)).items}catch{return empty}
}

export function initialPickerFilter(models:readonly PickerModel[],favorites:ReadonlySet<string>){
  return models.some(model=>favorites.has(modelKey(model)))?'favorites':'all'
}

export function saveModelFavorite(storage:StorageAccess,model:PickerModel,expected?:string|null):Failure|undefined{
  try{
    const raw=storage.getItem(key)
    if(expected!==undefined&&raw!==expected)return 'deliveryStateChanged'
    const {items,cause}=decode(raw)
    if(cause)return cause
    const next=new Set(items),id=modelKey(model)
    if(next.has(id))next.delete(id)
    else next.add(id)
    const text=JSON.stringify([...next])
    storage.setItem(key,text)
    if(storage.getItem(key)!==text)return 'deliveryStateChanged'
  }catch(error){return failure(error)}
}

export function resetFavorites(storage:StorageAccess,expected:string):Failure|undefined{
  try{
    if(storage.getItem(key)!==expected||!decode(expected).cause)return 'deliveryStateChanged'
    const backup=key+'.backup.'+crypto.randomUUID()
    storage.setItem(backup,expected)
    if(storage.getItem(backup)!==expected||storage.getItem(key)!==expected)return 'deliveryStateChanged'
    storage.setItem(key,'[]')
    if(storage.getItem(key)!=='[]')return 'deliveryStateChanged'
  }catch(error){return failure(error)}
}

let snapshot=initial,problem:Failure|undefined
function current(){
  try{
    const raw=localStorage.getItem(key)
    if(snapshot.raw!==raw||snapshot.cause!==problem&&snapshot.cause!=='invalidResponse'){
      const next=decode(raw)
      snapshot=problem?{...next,cause:problem}:next
    }
  }catch{
    if(snapshot.raw!==undefined||!snapshot.cause)snapshot={items:empty,cause:'EACCES'}
  }
  return snapshot
}
function subscribe(listener:()=>void){
  window.addEventListener('storage',listener)
  window.addEventListener(key,listener)
  return ()=>{window.removeEventListener('storage',listener);window.removeEventListener(key,listener)}
}
export function useFavoriteState(){return useSyncExternalStore(subscribe,current,()=>initial)}
export function useModelFavorites(){return useFavoriteState().items}
function refresh(change?:()=>Failure|undefined){
  try{problem=change?.()}catch(error){problem=failure(error)}
  snapshot=initial
  window.dispatchEvent(new CustomEvent(key))
}
export function reloadFavorites(){refresh()}
export function restartFavorites(raw:string){refresh(()=>resetFavorites(localStorage,raw))}
export function toggleModelFavorite(model:PickerModel){
  const expected=snapshot.raw
  refresh(()=>saveModelFavorite(localStorage,model,expected))
}
