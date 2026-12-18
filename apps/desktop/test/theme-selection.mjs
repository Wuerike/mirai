import assert from 'node:assert/strict'
import test,{before} from 'node:test'
import {mkdir,writeFile,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {buildFixtures,desktop,waitFor} from './harness.mjs'

before(buildFixtures)
test('Unified themes apply directly and retain external selection during customization',async t=>{
 const page=await desktop(t)
 const dir=join(page.dir,'extensions','pair')
 await mkdir(dir,{recursive:true})
 const themes=['Night','Day'].map(label=>({label,path:label+'.json'}))
 await writeFile(join(dir,'package.json'),JSON.stringify({displayName:'Demo Pair',version:'1.0.0',contributes:{themes}}))
 for(const theme of themes)await writeFile(join(dir,theme.path),'{"colors":{"editor.background":"#193153"}}')
 async function click(selector){
  await waitFor(page,s=>!!document.querySelector(s),selector)
  await page.eval(s=>document.querySelector(s).click(),selector)
 }
 await click('.rail-settings')
 await click('[data-settings-page=appearance]')
 await click('[data-rescan]')
 const settings=async()=>JSON.parse(await readFile(join(page.dir,'electron','settings.json'),'utf8'))
 await waitFor(page,()=>document.querySelector('[data-theme-id="Day"]'))
 assert.match(await page.eval(()=>document.querySelector('[data-theme-id="Day"]').textContent),/Demo Pair/)
 assert.equal(await page.eval(()=>document.querySelectorAll('[data-preview]').length),0)
 async function choose(id){
  await page.eval(id=>{
   const select=document.querySelector('[data-preference=theme]')
   select.value=id
   select.dispatchEvent(new Event('change',{bubbles:true}))
  },id)
  await waitFor(page,id=>document.querySelector('[data-preference=theme]:enabled')?.value===id,id)
 }
 await choose('Day')
 assert.equal((await settings())['workbench.colorTheme'],'Day')
 await page.eval(()=>{
  const input=document.querySelector('[data-color=background]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'#112233')
  input.dispatchEvent(new Event('input',{bubbles:true}))
 })
 await waitFor(page,()=>document.documentElement.style.getPropertyValue('--canvas')==='#112233')
 assert.equal((await settings())['workbench.colorTheme'],'Day')
 await choose('light')
 await waitFor(page,()=>document.documentElement.dataset.theme==='light')
 await choose('Day')
 await waitFor(page,()=>document.documentElement.style.getPropertyValue('--canvas')==='#193153')
 assert.equal((await settings())['workbench.colorTheme'],'Day')
})

test('Background theme copy survives restart without the VS Code extension',async t=>{
 const page=await desktop(t)
 const dir=join(page.dir,'extensions','offline')
 await mkdir(dir,{recursive:true})
 await writeFile(join(dir,'package.json'),JSON.stringify({version:'1.0.0',contributes:{
  themes:[{label:'Offline',path:'colors.json'}],iconThemes:[{id:'offline-icons',path:'icons.json'}]
 }}))
 await writeFile(join(dir,'colors.json'),'{"colors":{"editor.background":"#193153"}}')
 await writeFile(join(dir,'icons.json'),'{"file":"dot","iconDefinitions":{"dot":{"iconPath":"dot.svg"}}}')
 await writeFile(join(dir,'dot.svg'),'<svg/>')
 async function open(){
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await waitFor(page,()=>document.querySelector('[data-settings-page=appearance]'))
  await page.eval(()=>document.querySelector('[data-settings-page=appearance]').click())
  await waitFor(page,()=>document.querySelector('[data-theme-id="offline-icons"]'))
 }
 await page.restart()
 await open()
 assert.deepEqual(await page.eval(()=>Array.from(document.querySelectorAll('[data-preference=iconTheme] optgroup'),
  group=>[group.label,...Array.from(group.children,option=>option.value)])),[['Mirai','vs-seti'],['VS Code','offline-icons']])
 assert.notEqual(await page.eval(()=>document.querySelector('[data-preference=theme]').value),'Offline')
 await rm(dir,{recursive:true})
 await page.restart()
 await open()
 for(const id of ['Offline','offline-icons']){
  await page.eval(id=>{
   const select=document.querySelector('[data-theme-id="'+id+'"]').closest('select')
   select.value=id
   select.dispatchEvent(new Event('change',{bubbles:true}))
  },id)
  await waitFor(page,id=>document.querySelector('[data-theme-id="'+id+'"]').closest('select').value===id,id)
 }
 await waitFor(page,()=>document.documentElement.style.getPropertyValue('--canvas')==='#193153')
 if(process.env.MIRAI_EVIDENCE)await page.capture(join(process.env.MIRAI_EVIDENCE,'offline-themes.png'))
})

test('Bundled Seti is the only native option and replaces legacy classic icons',async t=>{
 const page=await desktop(t)
 async function open(){
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await waitFor(page,()=>document.querySelector('[data-settings-page=appearance]'))
  await page.eval(()=>document.querySelector('[data-settings-page=appearance]').click())
  await waitFor(page,()=>document.querySelector('[data-preference=iconTheme]'))
 }
 await open()
 await waitFor(page,()=>document.querySelector('[data-preference=iconTheme]').value==='vs-seti')
 assert.equal(await page.eval(()=>document.querySelectorAll('[data-theme-id="vs-seti"]').length),1)
 assert.equal(await page.eval(async()=>{
  const faces=await document.fonts.load('24px MiraiFileIcons','\ue099')
  return faces.some(face=>face.status==='loaded')
 }),true)
 const options=()=>page.eval(()=>Array.from(document.querySelectorAll('[data-preference=iconTheme] option'),o=>o.textContent))
 assert.deepEqual(await options(),['Mirai Seti'])
 await writeFile(join(page.dir,'electron','settings.json'),'{"workbench.iconTheme":null}')
 await page.restart()
 await open()
 await waitFor(page,()=>Array.from(document.fonts).some(face=>face.family==='MiraiFileIcons'))
 assert.deepEqual(await options(),['Mirai Seti'])
 assert.equal(await page.eval(()=>document.querySelector('[data-preference=iconTheme]').value),'vs-seti')
})
