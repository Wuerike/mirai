import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'
import { finished } from 'node:stream/promises'
import { discover, partition, count, verify } from './desktop-plan.mjs'

const [mode = 'full', value] = process.argv.slice(2)
const entries = await discover()
const shards = partition(entries)
const directory = 'dist/qa'
mkdirSync(directory, { recursive: true })
const reportPath = id => directory + '/desktop-' + id + '.json'
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const save = (id, data) => writeFileSync(reportPath(id), JSON.stringify(data, null, 2))

if (mode === 'plan') {
  console.table(shards.map(({names, ms}, index) => ({shard:index+1, tests:names.length, seconds:Math.round(ms/1000)})))
} else if (mode === 'merge') {
  const reports = shards.map((_, index) => read(reportPath(index + 1)))
  const tests = reports.flatMap(report => report.tests)
  save('full', { platform: process.platform, node: process.version, tests })
  console.log(tests.length, 'testes e subtestes,', tests.filter(test => !test.ok).length, 'falhas')
  for (const [index, report] of reports.entries()) {
    if (report.platform !== process.platform || report.node !== process.version) throw Error('Plataforma ou versão do Node divergente')
    verify(shards[index].names, report.tests)
  }
} else {
  let selected
  if (mode === 'full') selected = entries
  else if (mode === 'shard' && /^[1-9]\d*$/.test(value) && Number(value) <= count) {
    selected = entries.filter(entry => shards[Number(value)-1].names.includes(entry.name))
  } else if (mode === 'domain' && value) {
    const pattern = new RegExp(value, 'iu')
    selected = entries.filter(entry => pattern.test(entry.name))
  } else if (mode === 'failed' && value) {
    const failures = read(value).tests.filter(test => !test.ok && !test.depth)
    selected = entries.filter(entry => failures.some(test => test.name === entry.name))
    if (selected.length !== failures.length) throw Error('Há falhas sem teste correspondente nesta revisão')
  } else throw Error('Use full, shard 1..' + count + ', domain REGEX ou failed ARQUIVO')
  if (!selected.length) throw Error('Nenhum teste selecionado')
  if (selected.some(entry => entry.file === 'benchmarks')) {
    selected = entries.filter(entry => entry.file === 'benchmarks' || selected.includes(entry))
  }
  const names = selected.map(entry => entry.name)
  const files = [...new Set(selected.map(entry => 'apps/desktop/test/' + entry.file + '.mjs'))]
  const tests = []
  const stream = run({
    files, concurrency: 1,
    testNamePatterns: mode === 'full' ? undefined : [new RegExp('^(?:' + names.map(name => RegExp.escape(name)).join('|') + ')$')],
  })
  for (const event of ['test:pass','test:fail']) {
    stream.on(event, data => {
      tests.push({name:data.name, depth:data.nesting, ms:data.details.duration_ms,
        file:data.file?.replaceAll('\\','/').match(/apps\/desktop\/test\/[\w/-]+\.mjs$/)?.[0],
        line:data.line, failure:data.details.error?.failureType,
        ok:event === 'test:pass' && !data.skip && !data.todo})
    })
  }
  const output = stream.compose(spec)
  output.pipe(process.stdout, {end:false})
  await finished(output)
  save(mode === 'shard' ? value : mode, {platform:process.platform, node:process.version, tests})
  verify(names, tests)
}
