import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {execFileSync} from 'node:child_process'
import {PROTOCOL_VERSION,tabKey} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const cases={
  invalidDiffTab:'changes',invalidSubagentTab:'navigation',invalidTabPath:'files',
  invalidTabSelection:'strip',invalidTabType:'strip',invalidTabs:'strip',
  tabBelongsToAnotherActivity:'navigation',
  tabRevisionChanged:'strip',unknownActivity:'navigation',checkoutUnavailable:'files',
  activityFolderUnavailable:'files',pathOutsideTheSelectedArea:'files',gitStatus:'changes',
  unknown:'strip',ENOSPC:'strip',EACCES:'strip',sessionUnavailable:'navigation',
}
const output=process.env.MIRAI_TAB_CAPTURES
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Tab notice destinations · ${locale}`,async t=>{
  const app=await desktop(t,'scripted',{locale})
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function wait(fn){
    for(let i=0;i<120;i++){
      if(await app.eval(fn))return
      await delay(60)
    }
    assert.fail(`${fn} ${await app.eval(()=>document.body.textContent.slice(-650))}`)
  }
  const snap=async name=>{
    if(!output)return
    await delay(180)
    await app.capture(join(output,locale,name+'.png'))
  }
  await app.resize([1360,800])
  await wait(()=>!!document.querySelector('.workspace-tab'))
  const repo=join(app.dir,'portal')
  await mkdir(repo)
  const git=(...args)=>execFileSync('git',args,{cwd:repo})
  git('init','-q','-b','main')
  await writeFile(join(repo,'menu.ts'),'export const links = []')
  git('add','menu.ts')
  git('-c','user.email=test@example.org','-c','user.name=Mirai','commit','-qm','menu')
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),
    {action,target,payload,version:PROTOCOL_VERSION,operationId:crypto.randomUUID()})
  const pt=locale==='pt-BR'
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  const project=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await call('workspace.addProjects',{selection:[{projectId:project.id,reference:'main'}]})
  let row
  for(let i=0;i<80;i++){
    row=(await call('workspace.projects')).projects[0]
    if(row?.state==='Pronta')break
    await delay(100)
  }
  assert.equal(row.state,'Pronta',row.error)
  await writeFile(join(row.path,'menu.ts'),"export const links = ['/help']")
  const state=await call('tabs.read')
  const files=['README.md','index.ts'].map(path=>({kind:'file',target:app.scope,path}))
  const note=pt?'# Portal de clientes\n\n## Navegação\n\n- Página inicial\n- Perfil do cliente\n- Central de ajuda':'# Customer portal\n\n## Navigation\n\n- Home\n- Customer profile\n- Help center'
  for(const {path} of files)await call('files.create',{path,content:path==='index.ts'?'export const ready = true':note})
  const diff={kind:'diff',name:'portal',file:'menu.ts',path:row.path,target:{...app.scope,projectId:project.id,worktreeId:row.worktreeId}}
  const task={kind:'subagent',name:pt?'Revisão':'Review',toolUseId:'demo',target:state.tabs[0].target}
  await call('tabs.save',{tabs:[...state.tabs,...files,diff,task],selected:tabKey(files[0]),revision:state.revision})
  await app.reload()
  await wait(()=>document.querySelectorAll('.workspace-tab').length===5)
  await delay(500)
  await app.eval(()=>{
    const api=window.mirai
    window.mirai={...api,command:async request=>{
      const code=window.tabFailure
      const action=code==='gitStatus'?'git.status':['activityFolderUnavailable','pathOutsideTheSelectedArea','checkoutUnavailable'].includes(code)?'files.list':'tabs.save'
      if(code==='offline' && request.action==='tabs.read' && window.saveRejected)throw Error('offline')
      if(code && request.action===action){
        if(code==='offline')window.saveRejected=true
        if(action!=='tabs.save')window.tabFailure=undefined
        if(code==='tabRevisionChanged')return api.command({...request,payload:{...request.payload,revision:-1}})
        if(code==='unknown')throw Error('table workspace_tabs has no column named layout')
        throw Object.assign(Error('private fixture'),{code})
      }
      return api.command(request)
    }}
  })
  const messages={}
  for(const [code,place] of Object.entries(cases)){
    const resource=place==='changes'?'diff':place==='files'?'index.ts':
      code==='invalidSubagentTab'?'subagent':code==='sessionUnavailable'?'session':undefined
    if(resource){
      await app.eval(resource=>Array.from(document.querySelectorAll('.workspace-tab'))
        .find(el=>el.dataset.tabKey.includes(resource)).querySelector('.tab-close').click(),resource)
      await wait(()=>document.querySelectorAll('.workspace-tab').length===4)
      await delay(100)
      await app.eval(code=>{window.tabFailure=code},code)
      await app.chord('Mod+Shift+T')
    }else await app.eval(code=>{
      window.tabFailure=code
      document.querySelector('[data-tab-key*="index.ts"] .tab-close').click()
    },code)
    await wait(()=>!!document.querySelector('.tab-issues,.tab-side-issues'))
    if(place!=='strip' && await app.eval(()=>!!document.querySelector('.tab-issues'))){
      if(code==='invalidDiffTab')await snap('reveal')
      await app.eval(()=>document.querySelector('.tab-issues button').click())
      await wait(()=>!!document.querySelector('.tab-side-issues'))
    }
    const result=await app.eval(()=>{
      const nodes=document.querySelectorAll('.tab-issues .notice,.tab-side-issues .notice')
      const notice=nodes[0]
      const view=notice.closest('.sidebar-panel')?'navigation':notice.closest('#workspace-explorer')?
        ['files','changes','checks'][Array.from(document.querySelectorAll('.explorer-tab')).findIndex(el=>el.ariaSelected==='true')]:'strip'
      const rect=notice.getBoundingClientRect()
      return {count:nodes.length,view,text:notice.querySelector('[role=status]').innerText,
        actions:Array.from(notice.querySelectorAll('button'),button=>button.textContent),
        fits:rect.x>=0 && rect.bottom<=innerHeight && rect.right<=innerWidth && notice.scrollWidth<=notice.clientWidth+1}
    })
    assert.equal(result.count,1,code)
    assert.equal(result.view,place,code)
    assert.ok(result.fits,code)
    assert.doesNotMatch(result.text,/workspace_tabs|private fixture/)
    messages[code]=result
    await snap(code)
    await app.eval(()=>{
      window.tabFailure=undefined
      document.querySelector('.tab-issues [data-recovery-action="accept"],.tab-side-issues [data-recovery-action="accept"]').click()
    })
    await wait(()=>!document.querySelector('.tab-issues,.tab-side-issues'))
    if(resource && code!=='sessionUnavailable'){
      await app.chord('Mod+Shift+T')
      await wait(()=>document.querySelectorAll('.workspace-tab').length===5)
      await app.eval(()=>document.querySelector('[data-tab-key*="README.md"] [role=tab]').click())
      await delay(160)
    }
  }
  await app.resize([500,480])
  await wait(()=>document.querySelector('#workspace-explorer').hidden)
  await app.eval(()=>{
    window.tabFailure='offline'
    document.querySelector('[data-tab-key*="index.ts"] .tab-close').click()
  })
  await wait(()=>!!document.querySelector('.tab-issues'))
  await snap('verify')
  await app.eval(()=>{
    window.tabFailure=undefined
    document.querySelector('.tab-issues button').click()
  })
  await wait(()=>!!document.querySelector('.tab-issues [data-recovery-action="accept"]'))
  await app.eval(()=>document.querySelector('.tab-issues [data-recovery-action="accept"]').click())
  await wait(()=>!document.querySelector('.tab-issues'))
  await app.eval(()=>{
    window.tabFailure='invalidTabPath'
    document.querySelector('[data-tab-key*="index.ts"] .tab-close').click()
  })
  await wait(()=>!!document.querySelector('.tab-issues'))
  await snap('compact')
  await app.eval(()=>document.querySelector('.tab-issues button').click())
  await wait(()=>!!document.querySelector('#workspace-explorer .tab-side-issues button:focus'))
  assert.equal(await app.eval(()=>document.querySelectorAll('.tab-issues,.tab-side-issues').length),1)
  await snap('drawer')
  if(output)await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
})
