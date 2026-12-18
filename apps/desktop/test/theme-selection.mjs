import assert from 'node:assert/strict'
import test,{before} from 'node:test'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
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
