import type {LocalTheme} from '@mirai/contracts'
import {presets} from './appearance'
export function resolveTheme(kind:LocalTheme['kind'],id:string|null,items:LocalTheme[],previous?:LocalTheme){
 const builtin=kind==='color'?!!id&&Object.hasOwn(presets,id):id===null
 const match=items.find(item=>item.kind===kind&&item.id===id)
 return {missing:!builtin&&!match,theme:builtin?undefined:match??previous}
}
