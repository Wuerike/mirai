import type {Settings} from './catalog'
export function mergeSettings(base:Settings,local:Settings,disk:Settings){
 const value={...disk},conflicts:string[]=[]
 for(const key of new Set([...Object.keys(base),...Object.keys(local)])){
  const before=JSON.stringify(base[key]),next=JSON.stringify(local[key]),current=JSON.stringify(disk[key])
  if(before===next||next===current)continue
  if(current!==before){conflicts.push(key);continue}
  if(Object.hasOwn(local,key))Object.defineProperty(value,key,{value:local[key],enumerable:true,writable:true,configurable:true})
  else delete value[key]
 }
 return {value,conflicts}
}
