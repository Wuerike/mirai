import { isRecord,type Data } from '@mirai/contracts'
import type { ChildProcess } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import { Transform } from 'node:stream'

export const acpOutputLimit=Number(process.env.ACPX_MAX_ACP_MESSAGE_BYTES?.trim()||64*1024*1024)

export function mapAcpLines(map:(message:unknown)=>unknown,limit?:number){
  const decoder=new StringDecoder('utf8')
  let buffered=''
  let bytes=0
  function checkSize(chunk:Buffer){
    if(!limit)return
    let start=0
    for(let end=chunk.indexOf(10);end!==-1;end=chunk.indexOf(10,start)){
      if(bytes+end-start>limit)throw Error('ACP message exceeded ACPX_MAX_ACP_MESSAGE_BYTES')
      bytes=0
      start=end+1
    }
    bytes+=chunk.length-start
    if(bytes>limit)throw Error('ACP message exceeded ACPX_MAX_ACP_MESSAGE_BYTES')
  }
  function mapLine(line:string){
    if(!line.trim())return
    let parsed:unknown
    try{parsed=JSON.parse(line)}catch{return line+'\n'}
    const message=map(parsed)
    if(message!==undefined)return `${JSON.stringify(message)}\n`
  }
  return new Transform({
    transform(chunk:Buffer,_encoding,callback){
      try {
        checkSize(chunk)
        buffered+=decoder.write(chunk)
        const lines=buffered.split('\n')
        buffered=lines.pop()??''
        for(const line of lines){
          const output=mapLine(line)
          if(output!==undefined)this.push(output)
        }
        callback()
      } catch(error) {callback(error instanceof Error?error:Error(String(error)))}
    },
    flush(callback){
      try{callback(null,mapLine(buffered+decoder.end()))}
      catch(error){callback(error instanceof Error?error:Error(String(error)))}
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

export function filterAcpOutput(child:ChildProcess,discard:(message:Data)=>boolean){
  if(!child.stdout)return
  const stream=child.stdout
  const protocol=mapAcpLines(message=>isRecord(message)&&discard(message)?undefined:message,acpOutputLimit)
  stream.on('error',error=>protocol.destroy(error))
  stream.pipe(protocol)
  child.stdout=protocol
}
