import assert from 'node:assert/strict'
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {join,sep} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command,tabKey} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
test('Open documents keep their models, follow the disk and only overwrite after a decision',async t=>{
  const app=await desktop(t,'picker',{visible:true})
  await app.resize([1100,720])
  async function wait(predicate,...args){
    for(let i=0;i<150;i++){
      if(await app.eval(predicate,...args))return
      await delay(60)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-500)))
  }
  const call=(action,payload={})=>app.eval(request=>window.mirai.command(request),command(action,app.scope,payload))
  const lines='.code-editor .view-line'
  const conflict='.file-issue[data-state=conflict]'
  const show=s=>wait(s=>!!document.querySelector(s),s)
  const gone=s=>wait(s=>!document.querySelector(s),s)
  const expect=text=>wait((s,text)=>document.querySelector(s)?.textContent===text,lines,text)
  async function click(selector){
    await show(selector)
    await app.eval(s=>document.querySelector(s).click(),selector)
  }
  const select=name=>click(`[data-tab-key*="${name}"] [role=tab]`)
  async function focus(){
    const point=await app.eval(s=>{
      const box=document.querySelector(s).getBoundingClientRect()
      return [box.left+8,box.top+8]
    },lines)
    await app.clickAt(...point)
    await wait(()=>document.activeElement.closest('.code-editor')!==null)
  }
  await show('.workspace-tab')
  const {path}=await call('workspace.verifyAccess')
  assert.ok((await realpath(path)).startsWith(join(await realpath(app.dir),'activities')+sep))
  const state=await call('tabs.read')
  const files=['first.txt','second.txt','notes.md'].map(path=>({kind:'file',target:app.scope,path}))
  const disk=join(path,files[0].path)
  for(const file of files)await call('files.create',{path:file.path,content:file.path})
  await call('tabs.save',{tabs:[...state.tabs,...files],selected:tabKey(files[0]),revision:state.revision})
  await app.reload()
  await expect('first.txt')
  await app.eval(()=>{
    const api=window.mirai
    window.reads=[]
    window.loading=[]
    window.surface=document.querySelector('.code-editor-surface')
    window.mirai={...api,command:async request=>{
      const result=await api.command(request)
      if(request.action==='draft.read')window.reads.push(result.saved)
      return result
    }}
    new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes){
        if(node instanceof Element&&node.matches('.file-body > p[role=status],.file-body > .loading-status'))window.loading.push(node.textContent)
      }
    }).observe(document.body,{childList:true,subtree:true})
  })
  await select('second.txt')
  await expect('second.txt')
  await writeFile(disk,'external')
  await wait(()=>window.reads.includes('external'))
  const reads=await app.eval(()=>window.reads.length)
  await select('first.txt')
  await expect('external')
  assert.equal(await app.eval(()=>window.reads.length),reads)
  assert.ok(await app.eval(()=>window.surface===document.querySelector('.code-editor-surface')))
  await focus()
  await app.selectAll()
  await app.type('local')
  await expect('local')
  await select('second.txt')
  await expect('second.txt')
  await select('first.txt')
  await expect('local')
  await focus()
  await app.chord('Mod+Z')
  await expect('external')
  await app.chord('Mod+Shift+Z')
  await expect('local')
  await writeFile(disk,'newer')
  await wait(()=>window.reads.includes('newer'))
  await expect('local')
  await gone(conflict)
  await app.chord('Mod+S')
  await show(conflict)
  assert.equal(await readFile(disk,'utf8'),'newer')
  await click(conflict+' .draft-recovery button:nth-child(2)')
  await show('.draft-comparison .monaco-diff-editor .view-line')
  await show('.draft-comparison button.danger')
  await writeFile(disk,'changed during comparison')
  await wait(()=>window.reads.includes('changed during comparison'))
  await gone('.draft-comparison button.danger')
  await app.key('Escape')
  await gone('.draft-comparison')
  await gone(conflict+' button.danger')
  assert.equal(await readFile(disk,'utf8'),'changed during comparison')
  await focus()
  await app.chord('Mod+S')
  await click(conflict+' button.danger')
  await gone(conflict)
  assert.equal(await readFile(disk,'utf8'),'local')
  await gone('[data-tab-key*="first.txt"][data-dirty=true]')
  await writeFile(disk,'final')
  await expect('final')
  assert.deepEqual(await app.eval(()=>window.loading),[])

  await select('notes.md')
  const rich=text=>wait(text=>document.querySelector('.md-document')?.textContent===text,text)
  await rich('notes.md')
  await app.eval(()=>document.querySelector('.md-document').focus())
  await app.selectAll()
  await app.type('notes')
  await rich('notes')
  await select('second.txt')
  await expect('second.txt')
  await select('notes.md')
  await rich('notes')
  await app.eval(()=>document.querySelector('.md-document').focus())
  await app.chord('Mod+Z')
  await rich('notes.md')
  await app.chord('Mod+Shift+Z')
  await rich('notes')
  const markdown=join(path,'notes.md')
  await writeFile(markdown,'external markdown')
  await wait(()=>window.reads.includes('external markdown'))
  await rich('notes')
  await gone(conflict)
  await app.chord('Mod+S')
  await show(conflict)
  await click(conflict+' .draft-recovery button:nth-child(2)')
  await show('.draft-comparison .monaco-diff-editor .view-line')
  await click('.draft-comparison button.danger')
  await gone('.draft-comparison')
  await gone(conflict)
  assert.equal((await readFile(markdown,'utf8')).trim(),'notes')
  await writeFile(markdown,'updated markdown')
  await rich('updated markdown')
})
