
export function readOrder(storage: Pick<Storage,'getItem'>, storageKey:string): string[] {
  try {
    const keys = JSON.parse(storage.getItem(storageKey) ?? '[]')
    return Array.isArray(keys) ? keys.filter(key => typeof key === 'string') : []
  } catch { return [] }
}

export function orderedItems<T>(items: T[], order: string[], key: (item:T)=>string) {
  const positions = new Map(order.map((id,index)=>[id,index]))
  const rank = (item:T) => positions.get(key(item)) ?? order.length
  return [...items].sort((a,b)=>rank(a)-rank(b))
}

export function reordered(keys:string[], from:string, to:string, promoted?:string) {
  // Reorder the visible neighbors without consuming the open activity's saved slot.
  const next = keys.filter(key=>key!==promoted)
  const source = next.indexOf(from), destination = next.indexOf(to)
  if(source < 0 || destination < 0 || source === destination) return
  next.splice(source,1)
  next.splice(destination,0,from)
  if(promoted!==undefined && keys.includes(promoted))next.splice(keys.indexOf(promoted),0,promoted)
  return next
}

export function moveItem(storage: Pick<Storage,'setItem'>, storageKey:string, keys:string[], from:string, to:string, promoted?:string) {
  const next=reordered(keys,from,to,promoted)
  if(next)storage.setItem(storageKey,JSON.stringify(next))
  return next
}

type StorageSource=()=>Pick<Storage,'getItem'|'setItem'>
export type SidebarOrder={keys:string[];saved:string|null;failure?:'read'|'invalid'|'save'|'conflict'}
export function loadOrder(key:string,source:StorageSource=()=>localStorage):SidebarOrder{
  let saved:string|null
  try{saved=source().getItem(key)}
  catch{return {keys:[],saved:null,failure:'read'}}
  try{
    const keys=JSON.parse(saved??'[]')
    if(Array.isArray(keys)&&keys.every(item=>typeof item==='string')&&new Set(keys).size===keys.length)
      return {keys,saved}
  }catch{/* Preserve malformed data until the user chooses to reset it. */}
  return {keys:[],saved,failure:'invalid'}
}

export function persistOrder(key:string,previous:SidebarOrder,keys:string[],source:StorageSource=()=>localStorage):SidebarOrder{
  const saved=JSON.stringify(keys)
  try{
    const storage=source()
    const current=storage.getItem(key)
    if(current===saved)return {keys,saved}
    if(current!==previous.saved)return {keys,saved:previous.saved,failure:'conflict'}
    storage.setItem(key,saved)
    if(storage.getItem(key)===saved)return {keys,saved}
  }catch{/* Keep the pending order in this window. */}
  return {keys,saved:previous.saved,failure:'save'}
}
