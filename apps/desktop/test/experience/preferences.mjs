import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { settingsPage } from './shared.mjs'

test('FINDING-042 A preferência inválida é identificada antes de gravar o JSONC',async t=>{
 const page=await settingsPage(t)
 const original='{"editor.fontSize":800}'
 await writeFile(page.settings,original)
 await waitFor(page,()=>document.querySelector('.settings-detail [role=alert]')?.textContent.includes('editor.fontSize'))
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 await page.eval(()=>document.querySelector('[data-json=settings]').click())
 await waitFor(page,()=>document.querySelector('.settings-code .view-line')?.textContent.includes('800'))
 await page.eval(()=>document.querySelector('.settings-file .primary').click())
 await waitFor(page,()=>document.querySelector('.json-save-error [role=alert]')?.textContent.includes('editor.fontSize'))
 assert.match(await page.eval(()=>document.querySelector('.json-save-error').textContent),/8.*64/)
 assert.equal(await readFile(page.settings,'utf8'),original)
 await page.eval(()=>document.querySelector('[data-close-json]').click())
 await waitFor(page,()=>!document.querySelector('.json-save-error'))
})
test('FINDING-029 O menu de contexto do editor acompanha o idioma sem recarregar',async t=>{
 const page=await settingsPage(t)
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 await page.eval(()=>document.querySelector('[data-json=settings]').click())
 await waitFor(page,()=>document.querySelector('.settings-code .view-line'))
 for(const [language,expected] of [['pt-BR',/Alterar todas as ocorrências.*Recortar.*Copiar.*Colar.*Paleta de comandos/],['en',/Change All Occurrences.*Cut.*Copy.*Paste.*Command Palette/]]){
  await page.eval(language=>{
   localStorage.setItem('mirai.locale.v1',language)
   window.dispatchEvent(new Event('mirai-locale'))
   const line=document.querySelector('.settings-code .view-line')
   const box=line.getBoundingClientRect()
   line.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,button:2,clientX:box.left+8,clientY:box.top+6}))
  },language)
  await waitFor(page,()=>document.activeElement.shadowRoot?.querySelector('.monaco-menu'))
  assert.match(await page.eval(()=>document.activeElement.shadowRoot.querySelector('.monaco-menu').textContent),expected)
  await page.chord('Escape')
  await waitFor(page,()=>!document.activeElement.shadowRoot?.querySelector('.monaco-menu'))
 }
})
