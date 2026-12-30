import {appError,command,isRecord,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../../projects/projectDetails'
import type {ActionReport} from '../../tabs/tabRecovery'
import type {ToolDiff} from '../diff'
import {toolPath,type ToolItem} from '../labels'

type Operation='chat.output'|'tool.diff'|'chat.item'
export function toolFailure(operation:Operation,cause:string,previous?:ActionReport):ActionReport{
  return {intent:'toolDetail',operation,cause,outcome:'unavailable',
    attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
}

export async function readToolOutput(send:(request:Command)=>Promise<Data>,target:Target,item:{itemId:string;output?:string}){
  const {itemId,output,conversationId,cut}=await detailCall(send,command('chat.output',target,{itemId:item.itemId,inspectOutput:true}))
  if(!target.conversationId||conversationId!==target.conversationId||itemId!==item.itemId||
    typeof cut!=='boolean'||typeof output!=='string'||!output.startsWith(item.output??'')||
    output.length<=(item.output?.length??0)||output.length>1048576)throw appError('invalidResponse')
  return {output,cut}
}

function count(v:unknown){return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0}
function line(raw:unknown){
  if(!isRecord(raw)||typeof raw.text!=='string'||![' ','+','-'].some(kind=>kind===raw.kind)||
    raw.noNewline!==undefined&&typeof raw.noNewline!=='boolean')return false
  const {words}=raw
  return words===undefined||Array.isArray(words)&&words.every(part=>isRecord(part)&&typeof part.text==='string'&&
    typeof part.changed==='boolean')&&words.map(part=>part.text).join('')===raw.text
}

export function checkedToolDiff(value:unknown,item:Pick<ToolItem,'name'|'input'>){
  if(!isRecord(value)||value.path!==(toolPath(item)??'')||!Array.isArray(value.blocks)||
    !count(value.added)||!count(value.removed)||value.replaced!==undefined&&typeof value.replaced!=='boolean')
    throw appError('invalidResponse')
  let added=0,removed=0
  for(const block of value.blocks){
    if(!isRecord(block))throw appError('invalidResponse')
    if((block.kind==='meta'||block.kind==='gap')&&typeof block.text==='string')continue
    if(block.kind!=='hunk'||!Array.isArray(block.lines)||!block.lines.every(line)||
      block.oldStart!==undefined&&!count(block.oldStart)||block.newStart!==undefined&&!count(block.newStart))
      throw appError('invalidResponse')
    for(const row of block.lines){
      if(row.kind==='+')added++
      if(row.kind==='-')removed++
    }
  }
  if(added!==value.added||removed!==value.removed)throw appError('invalidResponse')
  return value as unknown as ToolDiff
}
