import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {lstat,open} from 'node:fs/promises'
import {basename} from 'node:path'

export async function packageRecord(path:string) {
  const info=await lstat(path)
  assert.ok(info.isFile() && info.size>0,path)
  const digest=createHash('sha256')
  for await (const chunk of createReadStream(path)) digest.update(chunk)
  return {file:basename(path),size:info.size,sha256:digest.digest('hex')}
}

export async function verifyBinary(path:string,platform:string,arch:string) {
  const file=await open(path)
  try {
    const header=Buffer.alloc(64)
    await file.read(header)
    if(platform==='win32') {
      assert.equal(header.toString('ascii',0,2),'MZ',path)
      const coff=Buffer.alloc(6)
      await file.read(coff,0,6,header.readUInt32LE(60))
      assert.equal(coff.readUInt32LE(),0x4550,path)
      assert.equal(coff.readUInt16LE(4),arch==='arm64'?0xaa64:0x8664,path)
    } else if(platform==='linux') {
      assert.equal(header.subarray(0,4).toString('hex'),'7f454c46',path)
      assert.equal(header.readUInt16LE(18),arch==='arm64'?183:62,path)
    } else {
      const cpu=arch==='arm64'?0x0100000c:0x01000007
      if(header.readUInt32BE()===0xcffaedfe) assert.equal(header.readUInt32LE(4),cpu,path)
      else {
        const magic=header.readUInt32BE(),count=header.readUInt32BE(4)
        assert.ok([0xcafebabe,0xcafebabf].includes(magic) && count>0 && count<=32,path)
        const stride=magic===0xcafebabe?20:32,table=Buffer.alloc(count*stride)
        await file.read(table,0,table.length,8)
        assert.ok(Array.from({length:count},(_,i)=>table.readUInt32BE(i*stride)).includes(cpu),path)
      }
    }
  } finally {await file.close()}
}
