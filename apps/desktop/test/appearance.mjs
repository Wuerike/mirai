import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {desktop,newTab,waitFor} from './harness.mjs'
import {git,seedConflict,seedProjects} from './git-explorer.mjs'

export async function appearance(page) {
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

const portugueseThemes=['Escuro','Claro','Alto contraste','Amora clara','Amora escura','Pétala clara','Pétala escura','Pitaya clara','Pitaya escura']
const englishThemes=['Dark','Light','High contrast','Amora Light','Amora Dark','Pétala Light','Pétala Dark','Pitaya Light','Pitaya Dark']
export const themeIds=['dark','light','contrast','amora-light','amora-dark','petala-light','petala-dark','pitaya-light','pitaya-dark']
const themeOptions=page=>page.eval(()=>[...document.querySelectorAll('[data-preference=theme] option')].map(o=>o.textContent))

export async function selectTheme(page,id){
  await waitFor(page,()=>document.querySelector('[data-preference=theme]'))
  await page.eval(()=>document.querySelector('[data-preference=theme]').focus())
  await page.chord('Home')
  for(let index=0;index<themeIds.indexOf(id);index++)await page.chord('ArrowDown')
  await waitFor(page,value=>document.documentElement.dataset.theme===value,id)
}

export async function switchTheme(page,id){
  await appearance(page)
  await selectTheme(page,id)
  await page.eval(()=>document.querySelector('.activity-rail button:is([title^="Atividades"], [title^="Activities"])').click())
}

const roseAccents={
  'amora-light':'ab1761','amora-dark':'ff86c8',
  'petala-light':'b54c70','petala-dark':'f39eba',
  'pitaya-light':'d80066','pitaya-dark':'ff4f99',
}
const rgb=hex=>hex.match(/../g).map(x=>parseInt(x,16))
const luminance=ink=>{
  const [r,g,b]=ink.map(channel=>{
    const n=channel/255
    return n<=.04045?n/12.92:((n+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b
}
export const contrastRatio=(ink,paper)=>{
  const a=luminance(ink),b=luminance(paper)
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
}
async function sampleColors(page,properties){
  return page.eval(properties=>{
    const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
    return Object.fromEntries(Object.entries(properties).map(([key,[selector,property]])=>{
      ctx.clearRect(0,0,1,1)
      ctx.fillStyle=getComputedStyle(document.querySelector(selector)).getPropertyValue(property)
      ctx.fillRect(0,0,1,1)
      return [key,[...ctx.getImageData(0,0,1,1).data].slice(0,3)]
    }))
  },properties)
}

test('PACK-101 As seis paletas diferem em luminosidade e acentos',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('#chat-message'))
  await page.eval(()=>document.querySelector('#chat-message').focus())
  await page.type('Confira as notas da revisão.')
  const surfaces=new Set()
  for(const [id,hex] of Object.entries(roseAccents)){
    await switchTheme(page,id)
    await waitFor(page,()=>document.querySelector('.composer-send:not(:disabled)'))
    const colors=await sampleColors(page,{
      canvas:['html','background-color'],ink:['html','color'],
      active:['.session-row:has([aria-current=page]) .nav-session .icon','color'],
      selected:['.session-row:has([aria-current=page])','background-color'],
      selectedInk:['.session-row [aria-current=page]','color'],
      side:['.sidebar','background-color'],
      button:['.composer-send','background-color'],buttonInk:['.composer-send','color'],
    })
    const indicator=await page.eval(()=>getComputedStyle(document.querySelector('.activity-rail button[aria-current=page]')).boxShadow)
    assert.ok(indicator.includes('rgb('+rgb(hex).join(', ')+')'),id+' active indicator')
    assert.deepEqual(colors.active,rgb(hex),id+' sidebar icon')
    assert.deepEqual(colors.button,rgb(hex),id+' send button')
    assert.ok(colors.selected[0]>colors.selected[1],id+' rose selection')
    assert.notDeepEqual(colors.selected,colors.side,id+' selected row')
    assert.equal(luminance(colors.canvas)>.5,id.endsWith('-light'),id+' surface')
    assert.equal(await page.eval(()=>getComputedStyle(document.documentElement).colorScheme),id.endsWith('-light')?'light':'dark')
    assert.ok(contrastRatio(colors.ink,colors.canvas)>=4.5,id+' text')
    assert.ok(contrastRatio(colors.selectedInk,colors.selected)>=4.5,id+' selected row text')
    assert.ok(contrastRatio(colors.buttonInk,colors.button)>=4.5,id+' send arrow')
    surfaces.add(colors.canvas.join(','))
  }
  assert.equal(surfaces.size,6)
})

test('PACK Editor, diff e terminal mantêm a luminosidade e o contraste nos nove temas',async t=>{
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{'nota.js':'export const valor = 1;\n'})
  writeFileSync(join(path,'nota.js'),'export const valor = 2;\n')
  for(const id of themeIds){
    await switchTheme(page,id)
    await waitFor(page,()=>document.querySelector('.explorer-toggle, .explorer:not([hidden])'))
    await page.eval(()=>document.querySelector('.explorer-toggle')?.click())
    await page.eval(()=>document.querySelector('[role=tab][title="Arquivos"]').click())
    await waitFor(page,()=>document.querySelector('.tree-row.git-M .tree-name'))
    await page.eval(()=>document.querySelector('.tree-row.git-M .tree-name').click())
    const editor='.code-editor .monaco-editor'
    const keyword=editor+' .view-line span[class^=mtk]'
    await waitFor(page,s=>document.querySelector(s)?.textContent.includes('export'),keyword)
      .catch(error=>{throw Error(id+' editor did not paint the JavaScript source',{cause:error})})
    const colors=await sampleColors(page,{
      canvas:['html','background-color'],editor:[editor+' .margin','background-color'],code:[keyword,'color'],
    })
    assert.deepEqual(colors.editor,colors.canvas,id+' editor surface')
    assert.ok(contrastRatio(colors.code,colors.editor)>=4.5,id+' editor syntax')
    await page.eval(()=>document.querySelector('[role=tab][title="Alterações"]').click())
    await waitFor(page,()=>document.querySelector('.change-file[title="nota.js"]'))
    await page.eval(()=>document.querySelector('.change-file[title="nota.js"]').click())
    await waitFor(page,()=>document.querySelector('.monaco-diff-editor .line-insert'))
    const diff=await page.eval(()=>['.line-insert','.line-delete'].map(selector=>
      getComputedStyle(document.querySelector('.monaco-diff-editor '+selector)).backgroundColor))
    assert.notEqual(diff[0],diff[1],id+' diff marks')
    assert.ok(diff.every(ink=>ink!=='rgba(0, 0, 0, 0)'),id+' visible diff marks')
    const title='Terminal · 1'
    if(id==='dark')await newTab(page,'Novo terminal')
    else await page.eval(title=>document.querySelector('.workspace-tab [title="'+title+'"]').click(),title)
    await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.trim())
    const terminal=await sampleColors(page,{
      bg:['.xterm-scrollable-element','background-color'],fg:['.xterm-rows','color'],
    })
    assert.equal(luminance(terminal.bg)>.5,id==='light'||id.endsWith('-light'),id+' terminal surface')
    assert.ok(contrastRatio(terminal.fg,terminal.bg)>=4.5,id+' terminal text')
  }
})

test('PACK-084 Aparência lista exatamente os nove temas',async t=>{
  const page=await desktop(t)
  await appearance(page)
  assert.deepEqual(await themeOptions(page),portugueseThemes)
  await page.eval(()=>document.querySelector('[data-preference=locale]').focus())
  await page.chord('Home')
  await waitFor(page,()=>document.documentElement.lang==='en')
  assert.deepEqual(await themeOptions(page),englishThemes)
})

test('PACK-085 Seis novas escolhas persistem no reinício',async t=>{
  const page=await desktop(t)
  for(const id of themeIds.slice(3)){
    await appearance(page)
    await selectTheme(page,id)
    await page.restart()
    await waitFor(page,value=>document.documentElement.dataset.theme===value,id)
    await appearance(page)
    assert.equal(await page.eval(()=>document.querySelector('[data-preference=theme]').selectedOptions[0].textContent),portugueseThemes[themeIds.indexOf(id)])
    await page.eval(()=>document.querySelector('.rail-settings').click())
  }
})

test('THEME-01 aparência oferece os nove temas especificados',async t=>{
  const page=await desktop(t,'scripted',{locale:null})
  await appearance(page)
  assert.deepEqual(await themeOptions(page),englishThemes)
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
