import assert from 'node:assert/strict'
import test from 'node:test'
import {linuxFolders} from '../src/linuxFolders.ts'

const refuse=code=>async()=>{throw Object.assign(Error('SECRET /private'),{code})}
test('Folder picker · portal confirmation and cancellation never open a second dialog',async()=>{
  let attempts=0
  for(const paths of [[],['/one','/two']]){
    assert.deepEqual(await linuxFolders('Title',async()=>paths,async()=>{attempts++;return ''}),paths)
  }
  assert.equal(attempts,0)
})

test('Folder picker · one fallback with multiple paths or cancellation',async()=>{
  const result=await linuxFolders('Title',refuse(2),async title=>{
    assert.equal(title,'Title')
    return '/A folder\n/Outra pasta\n'
  })
  assert.deepEqual(result,['/A folder','/Outra pasta'])
  assert.deepEqual(await linuxFolders('Title',refuse(2),refuse(1)),[])
})

test('Folder picker · missing Zenity and other failures carry only a stable message',async()=>{
  for(const [code,expected] of [['ENOENT','installZenityToSelectFolders'],[2,'invalidFolders']]){
    await assert.rejects(linuxFolders('Title',refuse(2),refuse(code)),error=>{
      assert.deepEqual(error.issue,{code:expected,args:[]})
      assert.doesNotMatch(error.message,/SECRET/)
      return true
    })
  }
})
