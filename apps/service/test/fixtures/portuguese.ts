import { before, after } from 'node:test'

// The renderer projections in the legacy fixtures are asserted in Brazilian Portuguese.
const previous = Object.getOwnPropertyDescriptor(globalThis,'localStorage')
before(()=>Object.defineProperty(globalThis,'localStorage',{
  configurable:true,value:{getItem:(key:string)=>key==='mirai.locale.v1'?'pt-BR':null}
}))
after(()=>{
  if(previous)Object.defineProperty(globalThis,'localStorage',previous)
  else Reflect.deleteProperty(globalThis,'localStorage')
})
