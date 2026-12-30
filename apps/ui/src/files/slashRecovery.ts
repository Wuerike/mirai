import type {ChainedCommands,Editor} from '@tiptap/core'

const fold=(text:string)=>text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase()
export const slashQuery=(before:string)=>/(?:^|\s)\/([\p{L}\p{M}\d]*)$/u.exec(before)?.[1]
export function slashMatches(query:string,keys:string[],label:string){
 const term=fold(query)
 return [...keys,...label.split(/\s+/)].some(word=>fold(word).startsWith(term))
}

type Range={from:number;to:number}
export function applyBlock(editor:Editor,range:Range,build:(chain:ChainedCommands)=>ChainedCommands){
 // Tiptap dispatches even when a command returns false. Keep the deletion and
 // the transformation in one isolated chain until both commands succeed.
 return editor.commands.command(({chain,tr})=>{
  tr.setMeta('miraiBlock',true)
  const accepted=build(chain().deleteRange({from:range.from,to:range.to})).run()
  if(!accepted||!tr.docChanged){
   tr.setMeta('preventDispatch',true)
   return false
  }
  return true
 })
}

export function runSlash(snapshot:()=>Range&{doc:unknown;token:string},open:Range&{doc:unknown;query:string},apply:()=>boolean){
 try{
  const before=snapshot()
  if(before.doc!==open.doc||before.from!==open.to||before.to!==open.to||before.token!=='/'+open.query)return 'changed'
 }catch{return 'changed'}
 try{
  const ok=apply()
  if(snapshot().doc!==open.doc)return ok?'applied':'uncertain'
 }catch{
  try{if(snapshot().doc!==open.doc)return 'uncertain'}catch{return 'uncertain'}
 }
 return 'failed'
}
