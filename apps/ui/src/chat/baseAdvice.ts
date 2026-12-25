import {chunks,type Advice} from '../../../../packages/contracts/src/conflictModel'
export function review(text:string,advice:Advice){
 const blocks=chunks(text)
 return advice.proposals.map(p=>{
  const block=blocks[p.index]
  const source=text.slice(block.start,block.end)
  const duplicate=blocks.some(other=>other!==block&&text.slice(other.start,other.end)===source)
  return {...p,source,...duplicate?{ambiguous:true}:{}}
 })
}
export function approve(text:string,proposals:ReturnType<typeof review>){
 const blocks=chunks(text)
 let stale=0
 const changes=proposals.flatMap(p=>{
  const matches=blocks.filter(b=>text.slice(b.start,b.end)===p.source)
  if(p.ambiguous||matches.length!==1){stale++;return []}
  return [{...matches[0],result:p.result}]
 })
 for(const change of changes.sort((a,b)=>b.start-a.start)){
  text=text.slice(0,change.start)+change.result+text.slice(change.end)
 }
 return {text,stale}
}
