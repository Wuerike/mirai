import { fork, spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import electron from 'electron'
import { build } from 'esbuild'

export async function buildFixtures() {
  const common = { bundle: true, platform: 'node', target: 'node24', packages: 'external' }
  await build({ ...common, format: 'esm', entryPoints: ['apps/desktop/test/fixture-service.mjs'], outfile: 'dist/desktop-test-service.mjs' })
  await build({ ...common, entryPoints: ['apps/desktop/test/desktop-host.cjs'], outfile: 'dist/desktop-test-host.cjs' })
}

function ready(child) {
  const controller = new AbortController()
  const options = { signal: controller.signal }
  return Promise.race([
    once(child, 'message', options).then(([message]) => message),
    once(child, 'exit', options).then(([code]) => { throw Error(`Test process exited: ${code}`) }),
  ]).finally(() => controller.abort())
}

export async function desktop(t,agents='scripted',{locale='pt-BR'}={}) {
  const dir = await mkdtemp(join(tmpdir(), 'mirai-desktop-test-'))
  const children = []
  t.after(async () => {
    for (const child of children.reverse()) {
      if (child.exitCode !== null || child.signalCode !== null) continue
      const stopped = once(child, 'exit')
      child.kill()
      await stopped
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
  })
  const stdio = ['ignore', 'inherit', 'inherit', 'ipc']
  const service = fork('dist/desktop-test-service.mjs', [dir], { stdio, execArgv: [], env:{...process.env,MIRAI_DESKTOP_TEST_AGENTS:agents} })
  children.push(service)
  const { scope } = await ready(service)
  let host
  let next = 0
  const pending = new Map()
  async function launch() {
    host = spawn(electron, ['dist/desktop-test-host.cjs', dir], {stdio,env:{...process.env,MIRAI_FIXTURE_LOCALE:locale ?? ''}})
    children.push(host)
    await ready(host)
    host.on('message', ({ id, result, error }) => {
      const job = pending.get(id)
      if (error) job?.reject(Error(error))
      else job?.resolve(result)
      pending.delete(id)
    })
    host.once('exit', code => {
      for (const job of pending.values()) job.reject(Error(`Electron exited: ${code}`))
      pending.clear()
    })
  }
  await launch()
  const restart = async () => {
    const exited=once(host,'exit')
    host.send({ action: 'quit' })
    await exited
    await launch()
  }
  const rpc = (action, value) => new Promise((resolve, reject) => {
    const id = ++next
    pending.set(id, { resolve, reject })
    host.send({ id, action, value })
  })
  return {
    scope, dir, restart, chord:key=>rpc('chord',key), menu:()=>rpc('menu'), menuShortcuts:()=>rpc('menuShortcuts'), evaluate: source => rpc('eval', source), eval: (fn, ...args) => rpc('eval', `(${fn.toString()})(...${JSON.stringify(args)})`),
    wheel: (x,y,deltaX,deltaY) => rpc('pointer',{type:'mouseWheel',x,y,deltaX,deltaY}),
    clickAt: (x,y,count=1) => rpc('clickAt',{x,y,count}), selectAll: () => rpc('selectAll'),
    resize: size => rpc('resize',size), capture: path => rpc('capture', path), sends: options => rpc('sends', options), type: text => rpc('type', text), key: key => rpc('key', key), reload: () => rpc('reload'),
  }
}

export function waitUntil(predicate, ...args) {
  const start = performance.now()
  return new Promise((resolve, reject) => {
    function check() {
      const value = predicate(...args)
      if (value) resolve(true)
      else if (performance.now() - start > 8000) reject(Error(`Timed out waiting for ${predicate}`))
      else requestAnimationFrame(check)
    }
    check()
  })
}

export const waitFor = (page, fn, ...args) => page.evaluate(`(${waitUntil.toString()})((${fn.toString()}), ...${JSON.stringify(args)})`)

// Set up the listener before input. The clock starts in the renderer's capture phase.
export function measureFrame(selector, expected) {
  window.frameMeasurement = new Promise((resolve, reject) => {
    document.addEventListener('keydown', () => {
      const start = performance.now()
      function tick() {
        const ms = performance.now() - start
        const node = [...document.querySelectorAll(selector)].find(el => el.textContent.includes(expected) && el.getBoundingClientRect().height > 0)
        if (node) resolve(ms)
        else if (ms > 8000) reject(Error(`No rendered text: ${expected}`))
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }, { once: true, capture: true })
  })
}
