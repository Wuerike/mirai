import assert from 'node:assert/strict'
import { unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { command } from '@mirai/contracts'
import { buildFixtures, desktop } from '../review/harness.mjs'

before(buildFixtures)

test('Shift+Enter mantém a posição de leitura no meio de um rascunho longo',async t=>{
  const app=await desktop(t,'picker-composer',{visible:true})
  await app.resize([1100,720])
  const field='.composer-field textarea'
  for(let i=0;i<100&&!await app.eval(s=>!!document.querySelector(s),field);i++)await delay(50)
  for(const marker of ['','- ']){
    const draft=Array.from({length:60},(_,i)=>`${marker}Linha ${i}`).join('\n')
    const at=draft.indexOf(`\n${marker}Linha 31`)
    await app.eval(s=>document.querySelector(s).select(),field)
    await app.type(draft)
    const top=await app.eval((s,at)=>{
      const el=document.querySelector(s)
      el.setSelectionRange(at,at)
      el.scrollTop=(el.scrollHeight-el.clientHeight)/2
      return el.scrollTop
    },field,at)
    assert.ok(top>0)
    await app.chord('Shift+Enter')
    const result=await app.eval(s=>{
      const el=document.querySelector(s)
      return {text:el.value,caret:el.selectionStart,top:el.scrollTop,marks:document.querySelector('.composer-marks').scrollTop}
    },field)
    const inserted=`\n${marker}`
    assert.deepEqual(result,{text:draft.slice(0,at)+inserted+draft.slice(at),caret:at+inserted.length,top,marks:top})
  }
})

test('Painéis de sessão filtram e inserem comandos nativos sem enviar',async t=>{
  const app=await desktop(t,'native-commands')
  async function until(check,arg){
    for(let i=0;i<100;i++){
      if(await app.eval(check,arg))return
      await delay(80)
    }
    assert.fail(String(check))
  }
  async function open(name){
    await app.eval(()=>document.querySelector('.composer-field textarea').focus())
    await until(()=>!document.querySelector('dialog.agent-panel')&&document.activeElement===document.querySelector('.composer-field textarea'))
    await app.type('/'+name)
    await until(text=>document.querySelector('.composer-field textarea').value===text,'/'+name)
    await app.key('Enter')
    await until(()=>!!document.querySelector('dialog.agent-panel'))
  }
  await until(()=>!!document.querySelector('.nav-session'))
  for(const provider of ['claude','copilot','opencode','antigravity','codex']){
    await writeFile(join(app.dir,'native-commands-'+provider),JSON.stringify(
      ['review','new','rename','status',...provider==='claude'?['usage-report']:[]].map(name=>({name,description:provider,argumentHint:''}))))
    const count=await app.eval(()=>document.querySelectorAll('.nav-session').length)
    const created=await app.eval(c=>window.mirai.command(c),command('session.create',app.scope,{accessMode:'full-access',provider}))
    for(let i=0;i<100&&await app.eval(()=>document.querySelectorAll('.nav-session').length)===count;i++)await delay(80)
    await app.eval(()=>Array.from(document.querySelectorAll('.nav-session')).at(-1).click())
    await until(id=>document.querySelector('.composer-field textarea:enabled')?.id.includes(id),created.target.sessionId)
    // Reopen immediately, even if Chromium coalesces the close and open events.
    for(let attempt=0;attempt<3;attempt++){
      await app.eval(()=>document.querySelector('.composer-field textarea').focus())
      await app.type('/model')
      await app.key('Enter')
      await until(()=>document.querySelector('.model-catalog-menu:popover-open')?.contains(document.activeElement))
      await app.key('Escape')
      await until(()=>!document.querySelector('.model-catalog-menu:popover-open'))
    }
    if(provider==='codex'){
      await open('mcp')
      await until(()=>document.querySelectorAll('.agent-list [role=option]').length===3)
      await until(()=>document.querySelectorAll('.agent-tabs button').length===3)
      await app.eval(()=>document.querySelectorAll('.agent-tabs button')[2].click())
      await until(()=>!!document.querySelector('.agent-detail .agent-facts'))
      await app.eval(()=>document.querySelectorAll('.agent-list [role=option]')[1].click())
      await until(()=>document.querySelector('.agent-detail h3')?.textContent==='fixture-search' &&
        !document.querySelector('.agent-detail .agent-facts'))
      await app.eval(()=>document.querySelector('.agent-detail .agent-actions button').click())
      await until(()=>!!document.querySelector('.agent-detail a[href]'))
      await app.eval(c=>window.mirai.command(c),command('chat.reconnect',created.target,{provider}))
      await until(()=>document.querySelector('.agent-detail h3')?.textContent==='fixture-docs')
      await app.eval(()=>document.querySelectorAll('.agent-list [role=option]')[1].click())
      await until(()=>document.querySelector('.agent-detail h3')?.textContent==='fixture-search')
      assert.equal(await app.eval(()=>!!document.querySelector('.agent-detail a[href]')),false)
      await app.key('Escape')
      await until(()=>document.activeElement===document.querySelector('.composer-field textarea'))
      continue
    }
    if(provider==='claude'){
      await app.type('/usage')
      await until(()=>Array.from(document.querySelectorAll('.composer-menu strong')).some(item=>item.textContent==='/usage-report'))
      await app.key('Enter')
      await until(()=>!!document.querySelector('.agent-status-grid'))
      await app.key('Escape')
      await until(()=>document.activeElement===document.querySelector('.composer-field textarea'))
      await app.type('/usage')
      await until(()=>document.querySelectorAll('.composer-menu [role=option]').length===2)
      await app.chord('ArrowDown')
      await app.key('Enter')
      await until(()=>document.querySelector('.composer-field textarea').value==='/usage-report ')
      await app.eval(()=>document.activeElement.select())
      await open('usage')
      await until(()=>!!document.querySelector('.agent-status-grid'))
      await app.key('Escape')
    }
    await open('status')
    await until(()=>!!document.querySelector('.agent-status-grid'))
    await app.eval(()=>document.querySelector('.agent-panel footer button').focus())
    await app.key('Enter')
    await until(()=>document.querySelector('.agent-panel footer button')?.getAttribute('aria-busy')==='false')
    assert.equal(await app.eval(()=>document.activeElement===document.querySelector('.agent-panel footer button')),true)
    await app.key('Escape')
    await open('mcp')
    await until(()=>document.querySelector('dialog')?.textContent.includes('fixture-docs'))
    if(provider==='copilot'){
      assert.equal(await app.eval(()=>document.querySelectorAll('.agent-detail button').length),0)
      assert.equal(await app.eval(()=>document.querySelectorAll('.agent-panel footer button').length),1)
      await writeFile(join(app.dir,'native-commands-copilot'),JSON.stringify(
        ['review','mcp'].map(name=>({name,description:provider,argumentHint:''}))))
      await app.eval(()=>document.querySelector('.agent-panel footer button').click())
      await until(()=>!!document.querySelector('.agent-detail button'))
      await app.eval(()=>document.querySelector('.agent-detail button').click())
      await until(()=>document.activeElement===document.querySelector('.composer-field textarea'))
      assert.equal(await app.eval(()=>document.activeElement.value),'/mcp show fixture-docs ')
      await app.eval(()=>document.activeElement.select())
    }else await app.key('Escape')
    await open('skills')
    await until(()=>!!document.querySelector('.agent-list button'))
    assert.deepEqual(await app.eval(()=>Array.from(document.querySelectorAll('.agent-list button'),e=>e.textContent)),provider==='claude'?['/review','/usage-report']:['/review'])
    await app.eval(()=>document.querySelector('.agent-list button').click())
    await until(()=>!!document.querySelector('.agent-detail button'))
    assert.equal(await app.eval(()=>document.querySelector('.agent-detail p').textContent),provider)
    for(const size of [[1900,900],[500,480]]){
      await app.resize(size)
      await until(()=>{
        const dialog=document.querySelector('dialog').getBoundingClientRect()
        const form=document.querySelector('.chat-composer').getBoundingClientRect()
        return dialog.width===form.width&&dialog.x===form.x&&dialog.top>=0
      })
    }
    await app.eval(()=>document.querySelector('.agent-detail button').click())
    await until(()=>document.activeElement===document.querySelector('.composer-field textarea'))
    assert.equal(await app.eval(()=>document.activeElement.value),'/review ')
  }
})

test('Reconexão atualiza o erro sem perder o rascunho e remove o aviso após sucesso',async t=>{
  const app=await desktop(t,'native-commands')
  async function until(check,arg){
    for(let i=0;i<100;i++){
      if(await app.eval(check,arg))return
      await delay(80)
    }
    assert.fail(String(check))
  }
  await until(()=>!!document.querySelector('.nav-session'))
  const flag=join(app.dir,'acpx-open-unavailable')
  const result=await app.eval(c=>window.mirai.command(c),command('session.create',app.scope,{accessMode:'full-access',provider:'codex'}))
  await until(()=>document.querySelectorAll('.nav-session').length===2)
  await writeFile(flag,'history')
  await app.eval(()=>document.querySelectorAll('.nav-session')[1].click())
  await until(()=>!!document.querySelector('.connection-error'))
  await app.resize([500,480])
  await app.eval(()=>document.querySelector('.composer-field textarea').focus())
  await app.type('rascunho preservado')
  await until(()=>document.querySelector('.composer-field textarea').value==='rascunho preservado')
  await until(()=>!!document.querySelector('.connection-recovery[data-cause=codexHistoryUnavailable] [data-connection-new]'))
  await writeFile(flag,'auth')
  await app.eval(()=>document.querySelector('[data-reconnect]').click())
  await until(()=>!!document.querySelector('.connection-recovery[data-cause=codexRequiresSignInRunCodexLoginIn] [data-connection-login]'))
  assert.equal(await app.eval(()=>!!document.querySelector('.tab-diagnostics')),false)
  await unlink(flag)
  await app.eval(()=>document.querySelector('[data-reconnect]').click())
  await until(()=>!document.querySelector('.connection-error'))
  assert.equal(await app.eval(()=>document.querySelector('.composer-field textarea').value),'rascunho preservado')
  assert.ok(result.target.sessionId)
})
