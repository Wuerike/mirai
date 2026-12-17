import { isRecord,type Data } from '@mirai/contracts'
import type { ChildProcess } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import { Transform } from 'node:stream'

export function mapAcpLines(map:(message:unknown)=>unknown){
  const decoder=new StringDecoder('utf8')
  let buffered=''
  return new Transform({
    transform(chunk:Buffer,_encoding,callback){
      buffered+=decoder.write(chunk)
      const lines=buffered.split('\n')
      buffered=lines.pop()??''
      try {
        for(const line of lines){
          if(!line.trim())continue
          const message=map(JSON.parse(line))
          if(message!==undefined)this.push(`${JSON.stringify(message)}\n`)
        }
        callback()
      } catch(error) {callback(error instanceof Error?error:Error(String(error)))}
    },
  })
}

export function mapAcpInput(child:ChildProcess,map:(message:Data)=>void){
  if(!child.stdin)return child
  const input=child.stdin
  const protocol=mapAcpLines(message=>{
    if(isRecord(message))map(message)
    return message
  })
  input.on('error',error=>protocol.destroy(error))
  protocol.pipe(input)
  child.stdin=protocol
  return child
}
