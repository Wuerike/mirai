import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {ApplicationError} from '@mirai/contracts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { verifyDirectoryWrite } from '../src/workspaces/folder'

test('prova efetiva preserva arquivos existentes e identifica negação do sistema',t=>{
  const path=mkdtempSync(join(tmpdir(),'mirai-write-'))
  t.after(()=>{chmodSync(path,0o700);rmSync(path,{recursive:true,force:true})})
  writeFileSync(join(path,'existente'),'original')
  verifyDirectoryWrite(path)
  assert.deepEqual(readdirSync(path),['existente'])
  if(process.platform==='win32'){
    const user=execFileSync('whoami.exe',['/user','/fo','csv','/nh'],{encoding:'utf8'})
    const sid=user.match(/S-1-(?:\d+-)+\d+/i)?.[0]
    assert.ok(sid)
    // WD on a directory is the right to create files. Change only this temporary directory's ACL.
    execFileSync('icacls.exe',[path,'/deny',`*${sid}:(WD)`])
    try {
      assert.throws(()=>verifyDirectoryWrite(path),(e:Error)=>e.message.includes(path) && /criar.*(?:EPERM|EACCES)/i.test(e.message))
    } finally {execFileSync('icacls.exe',[path,'/remove:d',`*${sid}`])}
    verifyDirectoryWrite(path)
    assert.deepEqual(readdirSync(path),['existente'])
  }else if(process.getuid?.()!==0){
    chmodSync(path,0o500)
    assert.throws(()=>verifyDirectoryWrite(path),(e:Error)=>e.message.includes(path) && /criar.*EACCES/i.test(e.message))
    assert.deepEqual(readdirSync(path),['existente'])
  }
})

for(const changed of [false,true])test(`Verificação de escrita · falha ao limpar e ${changed?'arquivo substituído':'retomada segura'}`,t=>{
  const directory=mkdtempSync(join(tmpdir(),'mirai-probe-'))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  const cleanup=(error:unknown)=>error instanceof ApplicationError&&error.issue.code==='removeProbeFailed'
  const blocked=t.mock.method(fs,'unlinkSync',()=>{throw Object.assign(Error('denied'),{code:'EACCES'})})
  syncBuiltinESMExports()
  try{
    assert.throws(()=>verifyDirectoryWrite(directory),cleanup)
    assert.throws(()=>verifyDirectoryWrite(directory),cleanup)
    assert.equal(readdirSync(directory).length,1)
  }finally{blocked.mock.restore();syncBuiltinESMExports()}
  if(changed){
    const path=join(directory,readdirSync(directory)[0])
    writeFileSync(path,'preservar')
    assert.throws(()=>verifyDirectoryWrite(directory),cleanup)
    assert.equal(fs.readFileSync(path,'utf8'),'preservar')
    rmSync(path)
  }
  verifyDirectoryWrite(directory)
  assert.deepEqual(readdirSync(directory),[])
})
