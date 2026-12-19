import {resolveKeys,type Rule} from './bindings'
import type {Context} from './when'

export class ChordState{
 private prefix?:{keys:string,focus:unknown,time:number}
 begin(keys:string,focus:unknown,time=Date.now()){this.prefix={keys,focus,time}}
 next(combo:string,focus:unknown,time=Date.now()){
  const old=this.prefix
  this.prefix=undefined
  return old&&old.focus===focus&&time-old.time<5000?old.keys+' '+combo:combo
 }
}

/** A guided sequence retains the context that opened its menu until that menu closes. */
export class GuidedChord<Focus>{
 private prefix?:{keys:string;origin:Focus;ctx:Context;known:Set<string>;contains:(focus:Focus)=>boolean;open:()=>boolean}
 begin(keys:string,origin:Focus,ctx:Context,known:Set<string>,contains:(focus:Focus)=>boolean,open:()=>boolean){
  this.prefix={keys,origin,ctx,known,contains,open}
 }
 cancel(){this.prefix=undefined}
 resolve(base:Rule[],rules:Rule[],combo:string,focus:Focus){
  const prefix=this.prefix
  if(!prefix)return
  if(!prefix.open()||(!prefix.contains(focus)&&focus!==prefix.origin)||['esc','escape'].includes(combo.toLowerCase())){
   this.cancel();return
  }
  const keys=prefix.keys+' '+combo
  const result=resolveKeys(base,rules,keys,prefix.ctx,prefix.known)
  if(!result.rule&&!result.pending)return
  if(result.pending)prefix.keys=keys
  else this.cancel()
  return {...result,origin:prefix.origin}
 }
}
