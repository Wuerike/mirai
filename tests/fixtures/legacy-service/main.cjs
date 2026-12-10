// Earliest daemon protocol: authenticated discovery and system.info, without an API revision.
const {createServer} = require('node:net')
const {createInterface} = require('node:readline')
const {mkdirSync,writeFileSync,renameSync} = require('node:fs')
const {join} = require('node:path')
const {tmpdir} = require('node:os')
const {randomUUID} = require('node:crypto')
const [, , , environmentId, profile] = process.argv
const token=randomUUID(), name='mirai-test-'+randomUUID()
const path=process.platform==='win32' ? '\\\\.\\pipe\\'+name : join(tmpdir(),name+'.sock')
mkdirSync(profile,{recursive:true})
const server=createServer(socket=>{
  let authenticated=false
  socket.on('error',()=>socket.destroy())
  createInterface({input:socket}).on('line',line=>{
    const req=JSON.parse(line)
    if (!authenticated) {
      authenticated=req.token===token && req.version===1
      if (!authenticated) socket.destroy()
      return
    }
    const {target,operationId,version}=req
    const result={pid:process.pid,environmentId}
    const reply=req.action==='system.info' ? {ok:true,result} : {ok:false,error:'Comando desconhecido'}
    socket.write(JSON.stringify({target,operationId,version,...reply})+'\n')
  })
})
server.listen(path,()=>{
  const temp=join(profile,'temp.json')
  writeFileSync(temp,JSON.stringify({path,token,version:1}))
  renameSync(temp,join(profile,'endpoint.json'))
})
