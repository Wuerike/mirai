#!/usr/bin/env node
// Transparent App Server transport for the live proof. Only result-turn acknowledgements are faulted.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const child = spawn('codex', process.argv.slice(2), {stdio:['pipe','pipe','inherit']})
const marker = join(process.cwd(), '.mirai-proof')
let lose
const reply = id => process.stdout.write(JSON.stringify({ id, error:{ code:-32000, message:'Confirmação interrompida no transporte de ensaio' } }) + '\n')
createInterface({ input: process.stdin }).on('line', line => {
  const req = JSON.parse(line)
  if (existsSync(marker) && req.method === 'turn/start' && req.params.input[0]?.text?.startsWith('[Mirai · resultado')) {
    const state = readFileSync(marker, 'utf8')
    if (state === 'before') { writeFileSync(marker,'after'); reply(req.id); return }
    if (state === 'after') { writeFileSync(marker,'forwarded'); lose = req.id }
  }
  child.stdin.write(line + '\n')
}).once('close', () => child.stdin.end())
createInterface({ input: child.stdout }).on('line', line => {
  const msg = JSON.parse(line)
  if (!msg.method && lose !== undefined && lose === msg.id) { lose = undefined; reply(msg.id) }
  else process.stdout.write(line + '\n')
})
child.on('close', code => process.exit(code ?? 1))
child.on('error', () => process.exit(1))
process.once('SIGTERM', () => child.kill())
