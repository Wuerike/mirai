import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {createServer,type Socket} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {isRecord,type Data} from '@mirai/contracts'

// The child only relays bytes. Mirai executes the tool in the owning conversation.
const relay="const s=require('node:net').connect(process.argv[1]);process.stdin.pipe(s).pipe(process.stdout);s.on('error',()=>process.exit(1));s.on('close',()=>process.exit())"
export async function sessionMcp(tools:Data[],call:(name:string,args:Data,meta:Data)=>Promise<{text:string;success:boolean}>,fromWindows:boolean){
  const dir=process.platform==='win32'?undefined:mkdtempSync(join(tmpdir(),'mirai-mcp-'))
  const path=dir?join(dir,'rpc'):'\\\\.\\pipe\\mirai-'+randomUUID()
  const sockets=new Set<Socket>()
  const server=createServer(socket=>{
    sockets.add(socket)
    socket.on('close',()=>sockets.delete(socket))
    socket.on('error',()=>socket.destroy())
    const lines=createInterface({input:socket})
    lines.on('error',()=>socket.destroy())
    lines.on('line',line=>{void answer(line).catch(()=>socket.destroy())})
    async function answer(line:string){
      const req=JSON.parse(line)
      if(!isRecord(req)||req.id===undefined)return
      const params=isRecord(req.params)?req.params:{}
      let result:Data
      if(req.method==='initialize')result={protocolVersion:'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'mirai',version:'1'}}
      else if(req.method==='tools/list')result={tools:tools.map(({name,description,inputSchema})=>({name,description,inputSchema}))}
      else if(req.method==='tools/call'&&tools.some(t=>t.name===params.name)&&isRecord(params.arguments)){
        const {text,success}=await call(String(params.name),params.arguments,isRecord(params._meta)?params._meta:{})
        result={isError:!success,content:[{type:'text',text}]}
      }else if(req.method==='ping')result={}
      else{socket.write(JSON.stringify({jsonrpc:'2.0',id:req.id,error:{code:-32601,message:'Método MCP desconhecido'}})+'\n');return}
      socket.write(JSON.stringify({jsonrpc:'2.0',id:req.id,result})+'\n')
    }
  })
  const close=()=>{for(const s of sockets)s.destroy();server.close();if(dir)rmSync(dir,{recursive:true,force:true})}
  try{await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(path,resolve)})}catch(error){close();throw error}
  const args=['-e',relay,path]
  return {definition:{name:'mirai',command:fromWindows?'wsl.exe':process.execPath,
    args:fromWindows?['--distribution',String(process.env.WSL_DISTRO_NAME),'--exec',process.execPath,...args]:args,env:[]},close}
}
