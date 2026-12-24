import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { platform, tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { before } from 'node:test'
import { buildFixtures, desktop, newTab, waitFor } from './harness.mjs'

before(buildFixtures)

async function measureMessage(page, text) {
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.type(text)
  return page.paintKey({selector:'.user-bubble',text,key:'Enter'})
}

function summarize(frames) {
  const samples=frames.map(frame=>frame.ms)
  assert.equal(samples.length, 30)
  assert.ok(samples.every(n => Number.isFinite(n) && n >= 0))
  return { samples, frames, p95: [...samples].sort((a, b) => a - b)[28] }
}

let latency

test('instrumento mede o primeiro quadro do texto e do eco em três lotes de trinta', { timeout: 150000 }, async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await page.eval(async () => { await document.fonts.ready })
  await page.sends({ delay: 180 })
  const cold = [], warm = [], terminal = []
  for (let i = 0; i < 30; i++) {
    if (i) {
      await newTab(page, 'Nova sessão')
      await waitFor(page, n => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === `Sessão ${n}`, i + 1)
    }
    cold.push(await measureMessage(page, `primeiro-${i}`))
    await waitFor(page, () => !document.querySelector('.user-message[data-pending]'))
    warm.push(await measureMessage(page, `seguinte-${i}`))
  }
  await newTab(page, 'Novo terminal')
  await waitFor(page, () => document.querySelector('.xterm-rows')?.textContent.trim())
  let line = 'MIRAI> '
  for (let i = 0; i < 30; i++) {
    const key = String.fromCharCode(97 + i % 26)
    line += key
    await page.eval(() => document.querySelector('.xterm-helper-textarea').focus())
    terminal.push(await page.paintKey({selector:'.xterm-rows',text:line,key,echo:true}))
  }
  const report = { platform: platform(), node: process.version, mirai: JSON.parse(await readFile('package.json','utf8')).version, versions:await page.versions(), instrument:'Electron offscreen paint · glyph pixels', cold: summarize(cold), warm: summarize(warm), terminal: summarize(terminal) }
  latency = report
  const path = join(tmpdir(), `mirai-latency-${Date.now()}.json`)
  await writeFile(path, JSON.stringify(report))
  t.diagnostic(`p95 ms: cold=${report.cold.p95} warm=${report.warm.p95} terminal=${report.terminal.p95} samples=${path}`)
})


test('a pintura ignora mensagem coberta, fora da janela ou invisível e eco oculto',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.sends({delay:600})
  const hide=async css=>page.eval(css=>{
    const style=document.createElement('style')
    style.id='frame-negative';style.textContent=css;document.head.append(style)
  },css)
  const reveal=()=>page.eval(()=>document.getElementById('frame-negative').remove())
  const cases=[
    ['coberta','body::after { content:""; position:fixed; inset:0; background:#303030; z-index:2147483647; pointer-events:none }'],
    ['fora','.user-bubble { position:fixed; top:150vh; left:150vw }'],
    ['invisível','.user-bubble { visibility:hidden }'],
    ['transparente','.user-bubble { color:transparent }'],
  ]
  for(const [index,[mode,css]] of cases.entries()){
    // Keep prior confirmations and scroll adjustments out of this occlusion control.
    if(index){
      await newTab(page,'Nova sessão')
      await waitFor(page,n=>document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent==='Sessão '+n,index+1)
    }
    const text='mensagem '+mode
    await hide(css)
    await page.eval(()=>document.querySelector('.composer-field textarea').focus())
    await page.type(text)
    await assert.rejects(page.paintKey({selector:'.user-bubble',text,key:'Enter',timeout:3000}),/No painted glyphs.*located=true/)
    await waitFor(page,text=>[...document.querySelectorAll('.user-bubble')].some(el=>el.textContent===text&&el.getBoundingClientRect().height>0),text)
    await reveal()
  }
  await newTab(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  await hide('.xterm-rows { opacity:0 }')
  await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
  await assert.rejects(page.paintKey({selector:'.xterm-rows',text:'MIRAI> x',key:'x',echo:true,timeout:3000}),/No painted glyphs.*located=true/)
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI> x'))
  await reveal()
  assert.ok((await page.paintKey({selector:'.xterm-rows',text:'MIRAI> xy',key:'y',echo:true})).pixels[0]>0)
})

test('CHAT-01 envio frio e quente aparecem no p95 de até 100 ms', () => {
  assert.ok(latency, "Medição de pintura ausente. Consulte a falha do instrumento.")
  assert.ok(latency.cold.p95 <= 100, String(latency.cold.p95))
  assert.ok(latency.warm.p95 <= 100, String(latency.warm.p95))
})

test('TERM-01 eco real do PTY aparece no p95 de até 50 ms', () => {
  assert.ok(latency, "Medição de pintura ausente. Consulte a falha do instrumento.")
  assert.ok(latency.terminal.p95 <= 50, String(latency.terminal.p95))
})

test('VSC SQL compares TextMate engines in Electron', async t => {
  const { build } = await import('esbuild')
  const sql = await readFile('apps/service/test/fixtures/schema-v2.sql', 'utf8')
  const reference=JSON.parse(await readFile('apps/service/test/fixtures/sql-textmate-reference.json','utf8'))
  const lines=sql.trimEnd().split(/\r?\n/)
  const sha=value=>createHash('sha256').update(value).digest('hex')
  assert.equal(sha(lines.join('\n')),reference.inputSha256)
  const page = await desktop(t)
  const results = []
  for (const [engine, factory] of [
    ['javascript', "import {createJavaScriptRegexEngine} from 'shiki/engine/javascript'; const engine=()=>createJavaScriptRegexEngine({forgiving:true})"],
    ['oniguruma', "import {createOnigurumaEngine} from 'shiki/engine/oniguruma'; const engine=()=>createOnigurumaEngine(import('shiki/wasm'))"],
  ]) {
    const { outputFiles: [bundle] } = await build({
      bundle: true, write: false, minify: true, platform: 'browser',
      stdin: { resolveDir: process.cwd(), contents: `
        import { createHighlighterCore } from 'shiki/core'
        import sql from '@shikijs/langs/sql'
        import dark from '@shikijs/themes/dark-plus'
        ${factory}
        globalThis.sqlProbe = async lines => {
          const start = performance.now()
          const core = await createHighlighterCore({ langs:[sql], themes:[dark], engine:engine() })
          const grammar = core.getLanguage('sql')
          const ready = performance.now()
          let state = null, tokens = 0, scopes=[]
          for (const line of lines) {
            const result = grammar.tokenizeLine(line, state, 500)
            if (result.stoppedEarly) throw Error('SQL timeout')
            state = result.ruleStack
            tokens += result.tokens.length
            scopes.push(JSON.stringify(result.tokens.map(token=>[token.startIndex,token.endIndex,token.scopes])))
          }
          const end = performance.now()
          core.dispose()
          return { openMs: ready-start, tokenizeMs: end-ready, tokens, lines: lines.length, scopes }
        }` },
    })
    const sample = await page.probe(bundle.text + '\n globalThis.sqlProbe(' + JSON.stringify(sql.trimEnd().split(/\r?\n/)) + ')')
    assert.ok(sample.tokens > sample.lines)
    const {scopes,...metrics}=sample
    assert.equal(scopes.length,reference.lines.length)
    const differences=scopes.flatMap((line,index)=>sha(line)===reference.lines[index]?[]:[index+1])
    assert.ok(Number.isFinite(metrics.openMs)&&metrics.openMs>=0&&Number.isFinite(metrics.tokenizeMs)&&metrics.tokenizeMs>=0)
    results.push({ engine, bytes: bundle.contents.length, ...metrics,differences })
  }
  assert.equal(results.length,2)
  for (const result of results) assert.deepEqual(result.differences,[],result.engine + ' · linhas SQL divergentes')
  t.diagnostic(JSON.stringify({reference:reference.revision,results,sizeDifference:results[1].bytes-results[0].bytes}))
  if (process.env.MIRAI_EVIDENCE) await writeFile(join(process.env.MIRAI_EVIDENCE, 'sql.json'), JSON.stringify(results, null, 2))
})
