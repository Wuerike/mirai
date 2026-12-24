import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

const history = JSON.parse(readFileSync(new URL('../docs/qa/tempos-windows.json', import.meta.url)))
export const count = 4

// Load the actual parameter tables without starting Electron or executing hooks.
// Only intercept direct test registrations in this directory during discovery.
export async function discover() {
  const root = new URL('../apps/desktop/test/', import.meta.url)
  const entries = []
  const collector = 'data:text/javascript,export const names=[];export default name=>names.push(name);export function before(){}'
  const { names } = await import(collector)
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'node:test' && context.parentURL?.startsWith(root.href)) {
        return { shortCircuit: true, url: collector }
      }
      return next(specifier, context)
    }
  })
  try {
    for (const file of ['benchmarks', 'experience', 'theme-selection']) {
      await import(new URL(file + '.mjs', root))
      for (const name of names.splice(0)) entries.push({ name, file, ms: history[name] ?? 2000 })
    }
  } finally {
    hooks.deregister()
  }
  return entries
}

export function partition(entries) {
  const shards = Array.from({ length: count }, () => ({ ms: 0, names: [] }))
  const seen = new Set()
  for (const {name, file, ms} of entries.toSorted((a,b) => b.ms - a.ms)) {
    if (!name || seen.has(name)) throw Error('Teste ausente ou duplicado: ' + name)
    seen.add(name)
    // CHAT-01 and TERM-01 consume samples collected by the first benchmark.
    const target = file === 'benchmarks' ? shards[0] : shards.reduce((a,b) => a.ms <= b.ms ? a : b)
    target.names.push(name)
    target.ms += ms
  }
  if (shards.some(s => !s.names.length)) throw Error('Shard vazio')
  return shards
}

export function verify(names, tests) {
  const actual = tests.filter(test => !test.depth).map(test => test.name)
  if (actual.length !== names.length || names.some(name => !actual.includes(name))) {
    throw Error('Divergência entre descoberta e execução: ' + names.filter(name => !actual.includes(name)).join(', '))
  }
  if (tests.some(test => !test.ok)) throw Error('Falha ou cenário não executado')
}
