import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {desktop,waitFor} from './harness.mjs'
import {git,seedConflict,seedProjects} from './git-explorer.mjs'

async function appearance(page) {
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await page.eval(()=>document.querySelector('[data-settings-page="appearance"]').click())
}
const choose=(page,value)=>page.eval(value=>{
  const select=document.querySelector('[data-preference=theme]')
  select.value=value
  select.dispatchEvent(new Event('change',{bubbles:true}))
},value)
const color=(page,key,value)=>page.eval((key,value)=>{
  const input=document.querySelector('[data-color="'+key+'"]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value)
  input.dispatchEvent(new Event('input',{bubbles:true}))
  input.dispatchEvent(new Event('change',{bubbles:true}))
},key,value)

test('THEME-01 aparência oferece os três temas especificados',async t=>{
  const page=await desktop(t,'scripted',{locale:null})
  await appearance(page)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('[data-preference=theme] option')].map(o=>o.textContent)),['Dark','Light','High contrast'])
  const backgrounds=[]
  for(const preset of ['dark','light','contrast']){
    await choose(page,preset)
    backgrounds.push(await page.eval(()=>getComputedStyle(document.documentElement).backgroundColor))
  }
  assert.equal(new Set(backgrounds).size,3)
})

test('THEME-02 tema e ajustes persistem na interface editor diff e terminal',async t=>{
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{'nota.txt':'linha original\n','velho.txt':'arquivo para renomear\n','conflito.txt':'base\n'})
  seedConflict(path,'conflito.txt')
  writeFileSync(join(path,'nota.txt'),'linha modificada\n')
  git(path,'mv','velho.txt','renomeado.txt')
  writeFileSync(join(path,'novo.txt'),'novo\n')
  await appearance(page)
  await choose(page,'light')
  for(const [slot,value] of Object.entries({background:'#182c43',text:'#f1f4ff',accent:'#fedcba',modified:'#de43a9',added:'#23c456',deleted:'#dc2345',renamed:'#d3bdec',untracked:'#93dae2',conflict:'#efb474'}))
    await color(page,slot,value)
  await page.restart()
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  assert.deepEqual(await page.eval(()=>[document.documentElement.dataset.theme,getComputedStyle(document.documentElement).backgroundColor,
    getComputedStyle(document.documentElement).color]),['light','rgb(24, 44, 67)','rgb(241, 244, 255)'])
  await page.eval(()=>document.querySelector('[aria-label="Mostrar explorador"]')?.click())
  const decorations={
    'nota.txt':['M','rgb(222, 67, 169)'],'renomeado.txt':['R','rgb(211, 189, 236)'],
    'novo.txt':['U','rgb(147, 218, 226)'],'conflito.txt':['C','rgb(239, 180, 116)'],
  }
  async function checkDecorations(row,marker){
    await waitFor(page,(row,marker)=>document.querySelectorAll(row+' '+marker).length>=4,row,marker)
    const entries=await page.eval((row,marker)=>Object.fromEntries([...document.querySelectorAll(row)].filter(el=>el.querySelector(marker)).map(el=>{
      const name=el.querySelector('.tree-name'),badge=el.querySelector(marker)
      return [name.textContent,[badge.textContent,getComputedStyle(name).color,getComputedStyle(badge).color]]
    })),row,marker)
    for(const [name,[letter,color]] of Object.entries(decorations))assert.deepEqual(entries[name],[letter,color,color],row+' '+name)
  }
  await checkDecorations('.tree-row','.tree-git')
  await page.eval(()=>document.querySelector('.tree-row.git-M .tree-name').click())
  await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor .margin'))
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.code-editor .monaco-editor .margin')).backgroundColor),'rgb(24, 44, 67)')
  await page.eval(()=>document.querySelector('[role=tab][title="Alterações"]').click())
  await checkDecorations('.change-row','.change-letter')
  await page.eval(()=>document.querySelector('.changes-commit :is(input,textarea)').focus())
  await page.type('Verificar destaque')
  await waitFor(page,()=>document.querySelector('.changes-commit button.primary:not(:disabled)')?.getClientRects().length)
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.changes-commit button.primary')).backgroundColor),'rgb(254, 220, 186)')
  await page.eval(()=>document.querySelector('.change-file[title="nota.txt"]').click())
  await waitFor(page,()=>document.querySelector('.monaco-diff-editor .line-insert'))
  const inks=await page.eval(()=>['.line-insert','.line-delete'].map(selector=>getComputedStyle(document.querySelector('.monaco-diff-editor '+selector)).backgroundColor))
  assert.match(inks[0],/35, 196, 86/)
  assert.match(inks[1],/220, 35, 69/)
  await page.eval(()=>document.querySelector('[aria-label="Nova aba"]').click())
  await page.eval(()=>[...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el=>el.textContent==='Novo terminal').click())
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.trim())
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.xterm-scrollable-element')).backgroundColor),'rgb(24, 44, 67)')
})
