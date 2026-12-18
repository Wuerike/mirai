import assert from 'node:assert/strict'
import test,{before} from 'node:test'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {buildFixtures,desktop,waitFor} from './harness.mjs'

before(buildFixtures)
test('Inline theme preview stays with the selected extension theme',async t=>{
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
 const base=await readFile(join(page.dir,'electron','settings.json'),'utf8')
 const toggle='[data-theme-id="Day"] [data-preview]'
 await click('[data-theme-id="Night"] [data-preview]')
 await click(toggle)
 await waitFor(page,()=>document.querySelector('[data-theme-id="Day"] [data-theme-preview]'))
 assert.equal(await page.eval(()=>document.querySelectorAll('[data-theme-preview]').length),1)
 assert.match(await page.eval(()=>document.querySelector('[data-theme-id="Day"]').textContent),/Demo Pair/)
 await click(toggle)
 await waitFor(page,()=>!document.querySelector('[data-theme-preview]'))
 assert.equal(await readFile(join(page.dir,'electron','settings.json'),'utf8'),base)
 await click(toggle)
 await click('[data-theme-id="Day"] [data-install]')
 await waitFor(page,()=>document.querySelector('[data-preference="theme"]').value==='Day')
})
