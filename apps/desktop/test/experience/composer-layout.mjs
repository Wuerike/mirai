import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'

for (const locale of ['pt-BR','en']) test(`Composer mantém uma linha de ações ao redimensionar (${locale})`,async t=>{
  const page=await desktop(t,'picker',{locale})
  await waitFor(page,()=>document.querySelector('.picker-trigger:not(:disabled)'))
  const sizes=await page.eval(()=>{
    const form=document.querySelector('.chat-composer')
    const conversation=form.closest('.conversation-body')
    const bar=form.querySelector('.composer-bar')
    const mode=bar.querySelector('.composer-mode button')
    return [800,701,700,556,555,416,415,320,280,800].map(width=>{
      conversation.style.width=width+'px'
      conversation.style.flex='none'
      conversation.style.maxWidth='none'
      return [conversation.offsetWidth,form.offsetHeight,bar.scrollWidth<=bar.clientWidth,
        mode.querySelector('span').offsetWidth>0,mode.title===mode.getAttribute('aria-label')]
    })
  })
  for(const [width,height,fits,label,named] of sizes){
    assert.equal(height,sizes[0][1])
    assert.ok(fits&&named)
    assert.equal(label,width>555)
  }
  await page.eval(()=>{
    document.querySelector('.conversation-body').style.width='320px'
    document.querySelector('.composer-mode button').focus()
  })
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.composer-mode [role=option]'))
  await page.key('Escape')
  await waitFor(page,()=>document.activeElement.matches('.composer-mode button[aria-expanded=false]'))
})
