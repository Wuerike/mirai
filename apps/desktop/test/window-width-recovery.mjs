import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
for(const locale of ['pt-BR','en-US'])test('Saving panel widths · '+locale,async t=>{
  const app=await desktop(t,'scripted',{locale,visible:true})
  async function wait(check){
    for(let i=0;i<100;i++){
      if(await app.eval(check))return
      await delay(80)
    }
    assert.fail(String(check))
  }
  await app.resize([1440,820])
  await wait(()=>!!document.querySelector('.workspace-tab'))
  await app.eval(()=>{
    const save=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if(key===window.blockWidth)throw Error('SECRET /private/')
      return save.call(this,key,value)
    }
    if(!document.querySelector('.explorer-resizer'))document.querySelector('[data-explorer-toggle]').click()
  })
  await wait(()=>!!document.querySelector('.explorer-resizer')&&!!document.querySelector('.sidebar-resizer'))
  for(const [side,code,arrow] of [['sidebar','navigationWidth','ArrowLeft'],['explorer','explorerWidth','ArrowRight']]){
    const key='mirai.'+side+'.width'
    const initial=await app.eval((key,side)=>{
      window.blockWidth=key
      const handle=document.querySelector('.'+side+'-resizer')
      handle.focus()
      return Number(handle.getAttribute('aria-valuenow'))
    },key,side)
    await app.chord(arrow)
    await wait(()=>!!document.querySelector('.window-issues button:enabled'))
    await app.chord(arrow)
    await delay(320)
    const result=await app.eval(side=>{
      const popup=document.querySelector('.window-issues')
      const box=popup.getBoundingClientRect()
      const handle=document.querySelector('.'+side+'-resizer')
      return {text:popup.innerText,width:Number(handle.getAttribute('aria-valuenow')),focused:document.activeElement===handle,
        count:popup.querySelectorAll('[role=status],[role=alert]').length,visible:box.left>=0&&box.right<=innerWidth&&box.bottom<=innerHeight}
    },side)
    assert.ok(result.visible&&result.focused)
    assert.equal(result.width,initial-32)
    assert.doesNotMatch(result.text,/SECRET|private/)
    const output=process.env.MIRAI_TAB_CAPTURES
    if(output){
      const dir=join(output,locale)
      await mkdir(dir,{recursive:true})
      await app.capture(join(dir,code+'.png'))
      await writeFile(join(dir,code+'.txt'),result.text)
    }
    await app.eval(()=>{window.blockWidth=null;document.querySelector('.window-issues button').click()})
    await wait(()=>!document.querySelector('.window-issues'))
    assert.equal(await app.eval(key=>Number(localStorage.getItem(key)),key),result.width)
  }
  await app.reload()
  await wait(()=>!!document.querySelector('.sidebar-resizer'))
  assert.equal(await app.eval(()=>document.querySelector('.sidebar-resizer').getAttribute('aria-valuenow')), '368')
})
