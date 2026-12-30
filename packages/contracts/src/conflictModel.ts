import {appError} from './messages.ts'
import {isRecord} from './protocol.ts'
export function chunks(text:string){
 const result=[]
 const markers=/^<{7,}[^\n]*\n([\s\S]*?)(?:^\|{7,}[^\n]*\n([\s\S]*?))?^={7,}\r?\n([\s\S]*?)^>{7,}[^\n]*(?:\n|$)/gm
 for(const match of text.matchAll(markers)){
  result.push({start:match.index,end:match.index+match[0].length,mine:match[1],ancestor:match[2],incoming:match[3]})
 }
 return result
}
export function nextChunk(current:number,step:number,count:number){
 return count?(current+step+count)%count:0
}
export function chooseChunk(text:string,index:number,choice:'mine'|'incoming'|'both'){
 const block=chunks(text)[index]
 if(!block)return text
 return text.slice(0,block.start)+(choice==='both'?block.mine+block.incoming:block[choice])+text.slice(block.end)
}

export type Proposal={index:number;mine:string;incoming:string;reason:string;result:string}
export type Advice={message:string;proposals:Proposal[]}

export function validateAdvice(parsed:unknown,count:number):Advice{
 const explanation=(item:unknown):item is string=>typeof item==='string'&&!!item.trim()&&!item.includes('\0')
 const seen=new Set<number>()
 if(!isRecord(parsed)||!explanation(parsed.message)||!Array.isArray(parsed.proposals))throw appError('invalidOperation')
 const proposals=parsed.proposals.map(item=>{
  if(!isRecord(item))throw appError('invalidOperation')
  const {index,mine,incoming,reason,result}=item
  if(typeof index!=='number'||!Number.isInteger(index)||index<0||index>=count||seen.has(index)||
    !explanation(mine)||!explanation(incoming)||!explanation(reason)||typeof result!=='string'||
    result.includes('\0')||/^(?:<{7,}|>{7,}|\|{7,}|={7,}\r?$)/m.test(result))throw appError('invalidOperation')
  seen.add(index)
  return {index,mine,incoming,reason,result}
 })
 return {message:parsed.message,proposals}
}
