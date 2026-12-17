export class ChordState{
 private prefix?:{keys:string,focus:unknown,time:number}
 begin(keys:string,focus:unknown,time=Date.now()){this.prefix={keys,focus,time}}
 next(combo:string,focus:unknown,time=Date.now()){
  const old=this.prefix
  this.prefix=undefined
  return old&&old.focus===focus&&time-old.time<5000?old.keys+' '+combo:combo
 }
}
