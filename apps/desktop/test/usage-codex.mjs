import {createInterface} from 'node:readline'

for await(const line of createInterface({input:process.stdin})){
  const {id,method}=JSON.parse(line)
  if(id===undefined)continue
  let result={}
  if(method==='account/read')result={account:process.argv[2]==='none'?null:{type:'chatgpt',email:'codex@example.invalid',planType:'pro'}}
  if(method==='account/rateLimits/read')result={rateLimits:{credits:{hasCredits:true,balance:'13'}}}
  process.stdout.write(JSON.stringify({id,result})+'\n')
}
