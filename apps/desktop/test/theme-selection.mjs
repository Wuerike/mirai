import assert from 'node:assert/strict'
import test,{before} from 'node:test'
import {writeFile,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {buildFixtures,desktop,waitFor} from './harness.mjs'

before(buildFixtures)

for(const [name,settings,preset] of [
 ['new',{},'dark'],
 ['official',{'workbench.colorTheme':'sumire-light','workbench.iconTheme':null},'sumire-light'],
 ['seti',{'workbench.colorTheme':'dark','workbench.iconTheme':'vs-seti'},'dark'],
 ['external',{'workbench.colorTheme':'Ocean','workbench.iconTheme':'Ocean Icons'},'dark'],
 ['unknown',{'workbench.colorTheme':'retired-light'},'dark'],
 ['missing',{},'dark'],
]){
 test('Theme migration '+name,async t=>{
  const page=await desktop(t)
  const path=join(page.dir,'electron','settings.json')
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  if(name!=='new')await writeFile(path,JSON.stringify({...settings,
   'mirai.colors':{accent:'#112233'},'workbench.colorCustomizations':{'editor.background':'#324354'},
   'extension.custom':true}))
  const original=join(page.dir,'electron','themes.json')
  if(name==='external')await writeFile(original,'legacy cache must remain untouched')

  for(let pass=0;pass<2;pass++){
   if(pass||name!=='new')await page.restart()
   await waitFor(page,()=>document.querySelector('.rail-settings'))
   await page.eval(()=>document.querySelector('.rail-settings').click())
   await page.eval(()=>document.querySelector('[data-settings-page=appearance]').click())
   await waitFor(page,()=>document.querySelector('[data-preference=theme]'))
   assert.deepEqual(await page.eval(()=>[document.documentElement.dataset.theme,
    document.querySelector('select[data-preference=theme]').value,
    document.querySelectorAll('select[data-preference=theme] option').length,
    !!document.querySelector('[data-preference=iconTheme],[data-missing],[data-import-theme]')]),[preset,preset,6,false])
   if(name==='new')assert.ok(await page.eval(async()=>(await document.fonts.load('24px MiraiFileIcons')).some(face=>face.status==='loaded')))
   else{
    const disk=JSON.parse(await readFile(path,'utf8'))
    assert.equal(disk['workbench.colorTheme'],settings['workbench.colorTheme'])
    assert.equal(disk['mirai.colors'].accent,'#112233')
    assert.equal(disk['workbench.colorCustomizations']['editor.background'],'#324354')
    assert.equal(disk['extension.custom'],true)
    assert.equal(await page.eval(()=>document.documentElement.style.getPropertyValue('--accent')),'#112233')
    if(name==='external')assert.equal(await readFile(original,'utf8'),'legacy cache must remain untouched')
    assert.ok(!Object.hasOwn(disk,'workbench.iconTheme'))
   }
  }
 })
}

test('Theme migration uses the default on live reload and keeps the file editable',async t=>{
 const page=await desktop(t)
 const path=join(page.dir,'electron','settings.json')
 await waitFor(page,()=>document.querySelector('.rail-settings'))
 await writeFile(path,JSON.stringify({'workbench.colorTheme':'sakura-light'}))
 await waitFor(page,()=>document.documentElement.dataset.theme==='sakura-light')
 const text='// Preserve this comment\n{"workbench.colorTheme":"retired-light","mirai.colors":{"navigation":"#aabbcc"}}'
 await writeFile(path,text)
 await waitFor(page,()=>document.documentElement.dataset.theme==='dark'&&document.documentElement.style.getPropertyValue('--navigation')==='#aabbcc')
 await page.eval(()=>document.querySelector('.rail-settings').click())
 await page.eval(()=>document.querySelector('[data-settings-page=appearance]').click())
 await waitFor(page,()=>document.querySelector('[data-restore="mirai.colors.navigation"]'))
 assert.equal(await readFile(path,'utf8'),text)
 await page.eval(()=>document.querySelector('[data-restore="mirai.colors.navigation"]').click())
 await waitFor(page,()=>!document.documentElement.style.getPropertyValue('--navigation'))
 const saved=await readFile(path,'utf8')
 assert.match(saved,/Preserve this comment/)
 assert.match(saved,/retired-light/)
})
