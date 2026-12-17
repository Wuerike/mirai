import { appendFileSync, existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const [history,hold,provider]=process.argv.slice(2)
while(existsSync(hold))await delay(20)
process.stdin.setRawMode(true)
await new Promise(ready=>{
  let received=''
  const input=chunk=>{
    received+=chunk
    if(!received.split('\x1b').slice(1).some(part=>/^\[\d+;\d+R/.test(part)))return
    process.stdin.off('data',input)
    ready()
  }
  process.stdin.on('data',input)
  process.stdout.write('\x1b[6n')
})
process.stdin.setRawMode(false)
const prompt=createInterface({input:process.stdin,output:process.stdout,terminal:true})
const startup={
  claude:'\x1b[?2004h❯',
  codex:'\x1b[?2004h›',
  opencode:'\x1b[?2004h\x1b[?2026htab agents\x1b[?2026l',
  copilot:'\x1b]7501;state=idle:app=copilot\x07',
}
process.stdout.write(startup[provider])
console.log('Terminal da sessão pronto')
for await(const line of prompt){
  if(line==='sair')break
  if(!line.trim())continue
  const response='Resposta nativa: '+line
  const at=Date.now()
  appendFileSync(history,JSON.stringify({id:randomUUID(),role:'user',text:line,at})+'\n'+
    JSON.stringify({id:randomUUID(),role:'assistant',text:response,at})+'\n')
  console.log(response)
}
prompt.close()
process.stdin.pause()
