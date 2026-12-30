// Interactive fixture only. No credentials are accepted, saved or sent.
const {appendFileSync,writeFileSync}=require('node:fs')
const [status,trace,locale,action]=process.argv.slice(2)
if(action!=='login'||!process.stdin.isTTY)process.exit(2)
const pt=locale==='pt-BR'
process.stdin.setRawMode(true)
process.stdin.setEncoding('utf8')
appendFileSync(trace,'started\n')
console.log(pt?'Mirai · Autenticação de teste':'Mirai · Test sign-in')
console.log(pt?'Pressione Y para confirmar.':'Press Y to confirm.')
process.stdin.on('data',data=>{
  for(const key of data){
    if(key==='h'){
      appendFileSync(trace,'input\n')
      console.log(pt?'Entrada recebida.':'Input received.')
    }
    if(key==='f')process.exit(1)
    if(key==='y'){
      writeFileSync(status,'ready')
      console.log(pt?'Confirmação recebida.':'Confirmation received.')
      process.exit(0)
    }
  }
})
