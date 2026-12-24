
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

export function moveItem(storage: Pick<Storage,'setItem'>, storageKey:string, keys:string[], from:string, to:string, promoted?:string) {
  // Reorder the visible neighbors without consuming the open activity's saved slot.
  const next = keys.filter(key=>key!==promoted)
  const source = next.indexOf(from), destination = next.indexOf(to)
  if(source < 0 || destination < 0 || source === destination) return
  next.splice(source,1)
  next.splice(destination,0,from)
  if(promoted!==undefined && keys.includes(promoted))next.splice(keys.indexOf(promoted),0,promoted)
  storage.setItem(storageKey,JSON.stringify(next))
  return next
}
