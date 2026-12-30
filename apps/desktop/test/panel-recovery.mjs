import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {PROTOCOL_VERSION,tabKey} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
const output=process.env.MIRAI_TAB_CAPTURES
for(const locale of ['pt-BR','en-US'])test(`Panel move recovery · ${locale}`,async t=>{
  const app=await desktop(t,'scripted',{locale,visible:true})
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  const call=(action,payload={})=>app.eval(request=>window.mirai.command(request),
    {action,target:app.scope,payload,version:PROTOCOL_VERSION,operationId:crypto.randomUUID()})
  async function wait(predicate){
    for(let i=0;i<140;i++){
      if(await app.eval(predicate))return
      await delay(70)
    }
    assert.fail(predicate+'\n'+await app.eval(()=>document.body.innerText.slice(-500)))
  }
  async function snap(code,issue=true){
    await wait(()=>document.querySelector('.workspace-pane-content .view-lines')!==null&&
      Array.from(document.querySelectorAll('.workspace-pane-content .view-lines')).some(lines=>lines.textContent.includes('menu')))
    await delay(250)
    if(issue){
      const result=await app.eval(()=>{
        const notices=document.querySelectorAll('.tab-issues .notice')
        const el=notices[0],box=el.getBoundingClientRect()
        const visible=[box.left+12,box.right-12].every(x=>el.contains(document.elementFromPoint(x,box.top+box.height/2)))
        return {count:notices.length,text:el.innerText,visible,
          fits:box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1}
      })
      assert.equal(result.count,1)
      assert.ok(result.fits)
      assert.ok(result.visible,'Panel recovery is obscured by the editor')
      assert.doesNotMatch(result.text,/SECRET|private-folder/)
      messages[code]=result.text
    }
    if(output)await app.capture(join(output,locale,code+'.png'))
  }
  async function move(){
    const [source,destination]=await app.eval(()=>[
      '[data-tab-key*="menu.ts"] [role=tab]','.workspace-pane-content[data-pane=secondary]',
    ].map(selector=>{
      const {x,y,width,height}=document.querySelector(selector).getBoundingClientRect()
      return {x:x+width/2,y:y+height/2}
    }))
    await app.drag(source,destination)
  }
  await app.resize([1360,800])
  await wait(()=>!!document.querySelector('.workspace-tab'))
  await call('workspace.rename',{title:locale==='pt-BR'?'Portal de clientes':'Customer portal'})
  const initial=await call('tabs.read')
  const files=['menu.ts','links.ts'].map(path=>({kind:'file',target:app.scope,path}))
  const [menu,links]=files.map(tabKey)
  for(const file of files)await call('files.create',{path:file.path,content:file.path==='menu.ts'?
    "import {links} from './links'\n\nexport const menu = links.map(link => link.title)":
    "export const links = [\n  { title: 'Home', path: '/' },\n  { title: 'FAQ', path: '/faq' },\n]"})
  const split={axis:'columns',first:'primary',second:'secondary'}
  const layout={focus:'primary',ratio:.5,split,groups:[
    {id:'primary',keys:[initial.selected,menu],selected:menu},
    {id:'secondary',keys:[links],selected:links},
  ]}
  await call('tabs.save',{tabs:[...initial.tabs,...files],layout,selected:menu,revision:initial.revision})
  await app.reload()
  await wait(()=>document.querySelectorAll('.workspace-tabs').length===2)
  const original=(await call('tabs.read')).layout
  const bars=()=>app.eval(()=>Array.from(document.querySelectorAll('.workspace-tabs'),el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    return [x,y,width,height]
  }))
  const before=await bars()
  await snap('before',false)
  await app.eval(menu=>{
    const api=window.mirai
    window.panelTest={mode:'invalidTabSelection',writes:0,offline:false}
    window.mirai={...api,command:async request=>{
      const test=window.panelTest
      if(request.action==='tabs.read'&&test.offline)throw Error('SECRET')
      if(request.action==='tabs.save'&&request.payload.layout?.groups.some(group=>group.id==='secondary'&&group.keys.includes(menu))){
        test.writes++
        if(test.mode==='invalidTabSelection')throw Object.assign(Error('SECRET /private-folder/'),{code:test.mode})
        if(test.mode==='tabRevisionChanged')return api.command({...request,payload:{...request.payload,revision:-1}})
        if(test.mode==='unknown'){
          await api.command(request)
          test.offline=true
          throw Error('SECRET')
        }
      }
      return api.command(request)
    }}
  },menu)
  await move()
  await wait(()=>!!document.querySelector('.tab-issues'))
  await snap('invalidTabSelection')
  await app.eval(()=>document.querySelector('.tab-issues [data-recovery-action="details"]').click())
  await wait(()=>!!document.querySelector('.tab-diagnostics'))
  const preview=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
  assert.doesNotMatch(preview,/SECRET|private-folder|menu\.ts|links\.ts/)
  assert.equal(JSON.parse(preview).intent,'moveTab')
  await app.eval(()=>document.querySelector('dialog .primary').click())
  await wait(()=>!!document.querySelector('dialog [role=status]'))
  assert.equal(await app.clipboardText(),preview)
  await app.key('Escape')
  await wait(()=>!document.querySelector('dialog'))
  assert.deepEqual(await bars(),before)
  assert.deepEqual((await call('tabs.read')).layout,original)
  assert.ok(await app.eval(()=>!!document.querySelector('.workspace-tabs[data-pane=primary][data-focused=true] [data-tab-key*="menu.ts"][data-selected=true]')))
  await app.eval(()=>{window.panelTest.mode='tabRevisionChanged'})
  await move()
  await wait(()=>window.panelTest.writes===3&&!!document.querySelector('.tab-issues button:enabled'))
  await snap('tabRevisionChanged')
  assert.notEqual(messages.invalidTabSelection,messages.tabRevisionChanged)
  assert.deepEqual((await call('tabs.read')).layout,original)
  await app.eval(()=>{
    window.panelTest.mode='unknown'
    document.querySelector('.tab-issues button').click()
  })
  await wait(()=>window.panelTest.offline&&!!document.querySelector('.tab-issues button:enabled'))
  await snap('unknown')
  assert.equal(await app.eval(()=>window.panelTest.writes),4)
  await app.eval(()=>{
    window.panelTest.offline=false
    document.querySelector('.tab-issues button').click()
  })
  await wait(()=>!document.querySelector('.tab-issues'))
  assert.equal(await app.eval(()=>window.panelTest.writes),4)
  const saved=await call('tabs.read')
  assert.equal(saved.layout.focus,'secondary')
  assert.deepEqual(saved.layout.split,split)
  assert.deepEqual(saved.layout.groups.map(group=>group.keys),[[initial.selected],[links,menu]])
  assert.equal(saved.selected,menu)
  await app.restartService()
  await app.resize([1360,800])
  await wait(()=>!!document.querySelector('.workspace-tabs[data-pane=secondary][data-focused=true] [data-tab-key*="menu.ts"][data-selected=true]'))
  assert.equal(await app.eval(()=>document.querySelectorAll('.workspace-tab').length),3)
  assert.deepEqual((await call('tabs.read')).layout,saved.layout)
  assert.ok(await app.eval(()=>!document.querySelector('.tab-issues')))
  await snap('restored',false)
  if(output)await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
})
