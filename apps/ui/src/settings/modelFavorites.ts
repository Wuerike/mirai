import {useSyncExternalStore} from 'react'
import {modelKey,type PickerModel} from '../chat/pickerRules'

const key='mirai.modelFavorites'
type StorageAccess=Pick<Storage,'getItem'|'setItem'>
const empty:ReadonlySet<string>=new Set()

export function readModelFavorites(storage:StorageAccess):ReadonlySet<string>{
  try{
    const stored:unknown=JSON.parse(storage.getItem(key)??'null')
    if(Array.isArray(stored))return new Set(stored.filter((value):value is string=>typeof value==='string'))
  }catch{/* The profile may contain a value written by an older version. */}
  return empty
}

export function initialPickerFilter(models:readonly PickerModel[],favorites:ReadonlySet<string>){
  return models.some(model=>favorites.has(modelKey(model)))?'favorites':'all'
}

export function saveModelFavorite(storage:StorageAccess,model:PickerModel){
  const next=new Set(readModelFavorites(storage)),id=modelKey(model)
  if(next.has(id))next.delete(id)
  else next.add(id)
  storage.setItem(key,JSON.stringify([...next]))
}

let stored:string|null|undefined,snapshot:ReadonlySet<string>=empty
function current(){
  const value=localStorage.getItem(key)
  if(value!==stored){stored=value;snapshot=readModelFavorites(localStorage)}
  return snapshot
}
function subscribe(listener:()=>void){
  window.addEventListener('storage',listener)
  window.addEventListener(key,listener)
  return ()=>{window.removeEventListener('storage',listener);window.removeEventListener(key,listener)}
}
export function useModelFavorites(){return useSyncExternalStore(subscribe,current,()=>empty)}
export function toggleModelFavorite(model:PickerModel){
  saveModelFavorite(localStorage,model)
  window.dispatchEvent(new CustomEvent(key))
}
