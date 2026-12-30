import assert from 'node:assert/strict'
import test from 'node:test'
import {confirmWindowClose} from '../src/closeWindow.ts'

function fixture(results,choices=[],locale='pt-BR'){
  const prompts=[]
  let enabled=true,text='',checks=0
  const window={
    isEnabled:()=>enabled,isDestroyed:()=>false,setEnabled:value=>{enabled=value},
    webContents:{executeJavaScript:async code=>{
      assert.equal(code,'window.miraiPrepareClose()')
      assert.equal(enabled,false)
      checks++
      return results.shift()
    }}
  }
  const dialog={showMessageBox:async(parent,options)=>{
    assert.equal(parent,window)
    assert.equal(enabled,true)
    assert.equal(options.defaultId,0)
    assert.equal(options.cancelId,0)
    prompts.push(options)
    return {response:choices.shift()??0}
  },showErrorBox:()=>assert.fail('Unexpected fallback')}
  const clipboard={writeText:value=>{text=value},readText:()=>text}
  const close=(drain=async()=>{})=>confirmWindowClose(window,dialog,clipboard,locale,drain)
  return {prompts,window,dialog,clipboard,close,checks:()=>checks}
}

test('Closing requires explicit confirmation and only retries after a user gesture',async()=>{
  for(const locale of ['en','pt-BR']){
    const refusal={operation:'tabs.save',cause:'invalidTabSelection'}
    const f=fixture([refusal,refusal,null],[1,2,1,1],locale)
    assert.equal(await f.close(),true)
    assert.equal(f.checks(),3)
    assert.equal(f.prompts.length,4)
    assert.equal(f.clipboard.readText(),f.prompts[2].detail)
    const report=JSON.parse(f.clipboard.readText())
    assert.equal(report.attempts,2)
    assert.equal(report.cause,refusal.cause)
    assert.equal(report.locale,locale)
    assert.equal(f.window.isEnabled(),true)
  }
})

test('Missing responses, rejected saves and untrusted renderer details keep the window open',async()=>{
  for(const result of [undefined,{},false,{operation:'draft.put',cause:'SECRET',path:'/private'},
    {operation:'draft.read',cause:'ENOSPC',text:'SECRET'},null]){
    const f=fixture([result],[2,0])
    assert.equal(await f.close(async()=>{if(result===null)throw Error('SECRET')}),false)
    assert.equal(f.window.isEnabled(),true)
    assert.equal(f.checks(),1)
    assert.equal(f.clipboard.readText(),'')
    assert.doesNotMatch(JSON.stringify(f.prompts),/SECRET|private/)
    if(result===null)assert.equal(JSON.parse(f.prompts[1].detail).operation,'preferences.drain')
  }
})

test('Failed copy and unavailable native prompt keep the window open without exposing errors',async()=>{
  const issue={operation:'draft.put',cause:'theDraftRevisionChanged'}
  const f=fixture([issue,issue],[2,1,0])
  f.clipboard.writeText=()=>{throw Error('SECRET')}
  assert.equal(await f.close(),false)
  assert.match(f.prompts[2].detail,/confirmar a cópia/)
  f.dialog.showMessageBox=async()=>{throw Error('SECRET')}
  let fallback
  f.dialog.showErrorBox=(...args)=>{fallback=args.join(' ')}
  assert.equal(await f.close(),false)
  assert.doesNotMatch(fallback,/SECRET/)
  assert.equal(f.window.isEnabled(),true)
})

test('Late renderer responses cannot authorize exit or start overlapping saves',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const barrier=Promise.withResolvers()
  const f=fixture([barrier.promise,null])
  const result=f.close()
  t.mock.timers.tick(15000)
  assert.equal(await result,false)
  assert.equal(f.window.isEnabled(),true)
  assert.equal(await f.close(),false)
  assert.equal(f.checks(),1)
  barrier.resolve(null)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(await f.close(),true)
  assert.equal(f.checks(),2)
})
