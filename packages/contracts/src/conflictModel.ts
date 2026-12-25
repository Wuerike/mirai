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
