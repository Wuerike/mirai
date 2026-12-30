import {rm,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {before,test} from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {buildFixtures,desktop} from '../review/harness.mjs'

before(buildFixtures)

for(const locale of ['pt-BR','en-US'])test(`Configurações em ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,freshProfile:true,startHome:true,updates:true})
  async function waitFor(selector){
    for(let i=0;i<100;i++){
      if(await app.eval(s=>!!document.querySelector(s),selector))return
      await delay(100)
    }
    assert.fail(selector)
  }
  async function click(selector){
    await waitFor(selector)
    await app.eval(s=>document.querySelector(s).click(),selector)
  }
  async function enter(selector,value){
    await app.eval((s,text)=>{
      const field=document.querySelector(s)
      field.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,text)
      field.dispatchEvent(new Event('input',{bubbles:true}))
    },selector,value)
  }
  await click('[data-guide-skip]:enabled')
  await waitFor('.home')
  await click('.rail-settings')
  for(const page of ['preferences','sessions','archive','updates','advanced','appearance','shortcuts']){
    await app.resize([1300,820])
    await click(`[data-settings-page="${page}"]`)
    await waitFor(`[data-settings-page="${page}"][aria-current=page]`)
    for(const width of [1300,500]){
      await app.resize([width,820])
      await app.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))
      assert.deepEqual(await app.eval(()=>{
        const panel=document.querySelector('.settings-detail')
        const invalid=[...panel.querySelectorAll('.settings-row:has(.field-hint) :is(input,select)')].filter(field=>
          field.labels.length!==1||!field.ariaDescribedByElements?.includes(field.closest('.settings-row').querySelector('.field-hint')))
        return [panel.scrollTop,panel.scrollWidth-panel.clientWidth,invalid.map(field=>field.id)]
      }),[0,0,[]],page)
    }
    if(page==='preferences'||page==='archive'){
      const id=page==='preferences'?'editor.fontSize':'mirai.sessions.archiveDays'
      const selector=`[id="${id}"]`
      const original=await app.eval(s=>document.querySelector(s).value,selector)
      await enter(selector,'0')
      await app.eval(s=>document.querySelector(s).dispatchEvent(new FocusEvent('focusout',{bubbles:true})),selector)
      await waitFor(selector+'[aria-invalid=true]')
      assert.equal(await app.eval(s=>document.querySelector(s).ariaDescribedByElements.some(description=>{
        const alert=description.matches('[role=alert]')?description:description.querySelector('[role=alert]')
        return !!alert?.textContent.trim()
      }),selector),true)
      await enter(selector,original)
      await waitFor(selector+'[aria-invalid=false]')
      assert.equal(await app.eval(()=>document.querySelectorAll('.settings-row-error').length),0)
    }
    if(page==='sessions')await waitFor('[data-settings-group=access] label[for="mirai.sessions.accessMode"]')
    if(page==='appearance'){
      const top=()=>app.eval(()=>document.querySelector('[data-settings-group=colors]').offsetTop)
      const beforeSave=await top()
      await app.eval(()=>{
        const select=document.querySelector('[data-preference=activityPosition]')
        select.selectedIndex=1-select.selectedIndex
        select.dispatchEvent(new Event('change',{bubbles:true}))
      })
      await waitFor('.page-header [data-save-state=saved]')
      assert.equal(await top(),beforeSave)
      assert.equal(await app.eval(()=>document.querySelectorAll('[data-settings-group=theme] h3').length),0)
    }
  }
  await app.resize([1300,820])
  await waitFor('.shortcut-row')
  for(const query of ['editor','terminal']){
    assert.ok(await app.eval(()=>{const panel=document.querySelector('.settings-detail');panel.scrollTop=1600;return panel.scrollTop})>0)
    await enter('[data-settings-search]',query)
    await waitFor('.settings-search-results')
    assert.deepEqual(await app.eval(()=>[document.querySelector('.settings-detail').scrollTop,document.activeElement.matches('[data-settings-search]')]),[0,true])
  }
})

test('Importa atalhos antigos uma vez e restaura os padrões após excluir o arquivo',async t=>{
  const app=await desktop(t,'picker')
  const file=join(app.dir,'electron','keybindings.json')
  async function ready(){
    for(let i=0;i<100;i++){
      if(await app.eval(()=>!!document.querySelector(".rail-settings")))return
      await delay(100)
    }
    assert.fail("Preferências não inicializadas")
  }
  await ready()
  await app.eval(()=>localStorage.setItem('mirai.shortcuts.v1',JSON.stringify({'app.resetLayout':'Ctrl+Alt+Shift+K'})))
  await rm(file)
  await app.restart()
  await ready()
  assert.match(await readFile(file,'utf8'),/Ctrl\+Alt\+Shift\+K/i)
  assert.equal(await app.eval(()=>localStorage.getItem('mirai.shortcuts.v1')),null)
  await rm(file)
  await app.restart()
  await ready()
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),[])
})
