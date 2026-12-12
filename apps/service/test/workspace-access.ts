import assert from 'node:assert/strict'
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
  if(process.platform!=='win32' && process.getuid?.()!==0){
    chmodSync(path,0o500)
    assert.throws(()=>verifyDirectoryWrite(path),(e:Error)=>e.message.includes(path) && /criar.*EACCES/i.test(e.message))
    assert.deepEqual(readdirSync(path),['existente'])
  }
})
