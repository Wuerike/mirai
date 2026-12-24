import assert from 'node:assert/strict'
import test,{before} from 'node:test'
import {writeFile,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {buildFixtures,desktop,waitFor} from './harness.mjs'

before(buildFixtures)

for(const [name,settings,history,preset] of [
 ['new',{},null,'dark'],
 ['official',{'workbench.colorTheme':'amora-light','workbench.iconTheme':null},'dark','amora-light'],
 ['seti',{'workbench.colorTheme':'dark','workbench.iconTheme':'vs-seti'},null,'dark'],
 ['external',{'workbench.colorTheme':'Ocean','workbench.iconTheme':'Ocean Icons'},'light','light'],
 ['unknown',{'workbench.colorTheme':'Ocean'},'unsupported','dark'],
]){
 test('Theme migration '+name,async t=>{
  const page=await desktop(t)
  const path=join(page.dir,'electron','settings.json')
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  if(history)await page.eval(preset=>localStorage.setItem('mirai.lastValidThemes',JSON.stringify({preset})),history)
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
    document.querySelectorAll('select[data-preference=theme] option').length,
    !!document.querySelector('[data-preference=iconTheme],[data-missing],[data-import-theme]')]),[preset,9,false])
   if(name==='new')assert.ok(await page.eval(async()=>(await document.fonts.load('24px MiraiFileIcons')).some(face=>face.status==='loaded')))
   else{
    const disk=JSON.parse(await readFile(path,'utf8'))
    assert.equal(disk['workbench.colorTheme'],preset)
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
